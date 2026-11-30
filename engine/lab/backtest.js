// Motor de pruebas del laboratorio: hace pasar a cada bot por años de velas diarias
// y mide cómo le habría ido, siempre comparado con "comprar y mantener" lo mismo.
import { RISK } from '../config.js';
import { computeIndicators, sma, rsi, rollingMax, rollingMin } from '../indicators.js';
import { createBot, stepBot } from '../sim.js';
import { makePaperExchange } from '../exchanges/paper.js';
import { COSTS, RULES } from './markets.js';

export const DAY = 86400;
export const CAPITAL = 1000; // € con los que empieza cada bot del laboratorio
export const WARMUP = 200; // días de historia que necesita antes de operar (media de 200)
const INVEST = 0.98; // parte del dinero que invierte cada vez (el resto cubre comisiones)

export function buildMarket(data) {
  const market = {};
  for (const [sym, candles] of Object.entries(data)) {
    const index = new Map(candles.map((k, i) => [k.t, i]));
    market[sym] = { candles, index, ind: computeIndicators(candles) };
  }
  return market;
}

const r4 = (x) => Math.round(x * 1e4) / 1e4;
const sig6 = (x) => (x == null ? null : +(+x).toPrecision(6));

function slimTrade(t, sym) {
  return {
    coin: t.coin || sym,
    entryTime: t.entryTime,
    exitTime: t.exitTime,
    entryPrice: sig6(t.entryPrice),
    exitPrice: sig6(t.exitPrice),
    pnl: +t.pnl.toFixed(2),
    pnlPct: +t.pnlPct.toFixed(2),
    reasonIn: t.reasonIn,
    reasonOut: t.reasonOut,
  };
}

// ---------- Referencia: comprar y mantener ----------
// Reparte el capital a partes iguales entre los activos y no los toca.
export function benchmarkCurve(market, syms, start, cls) {
  const ex = makePaperExchange(COSTS[cls]);
  const legs = [];
  for (const s of syms) {
    const c = market[s].candles;
    const i = c.findIndex((k) => k.t >= start);
    if (i < 0) continue;
    legs.push({ s, c, i });
  }
  if (!legs.length) return [];
  const share = CAPITAL / legs.length;
  for (const l of legs) {
    l.qty = ex.buy({ eur: share * INVEST, price: l.c[l.i].c }).qty;
    l.cash = share * (1 - INVEST);
  }
  const times = [...new Set(legs.flatMap((l) => l.c.slice(l.i).map((k) => k.t)))].sort((a, b) => a - b);
  const ptr = legs.map((l) => l.i);
  const curve = [];
  for (const t of times) {
    let eq = 0;
    legs.forEach((l, j) => {
      while (ptr[j] + 1 < l.c.length && l.c[ptr[j] + 1].t <= t) ptr[j]++;
      const px = l.c[ptr[j]].c;
      eq += l.cash + l.qty * px * (1 - (COSTS[cls].pct || 0)) - (COSTS[cls].fixed || 0);
    });
    curve.push([t, eq]);
  }
  return curve;
}

// ---------- Bots de señales (los mismos que en directo, con aprendizaje) ----------
export function runSignalBot({ id, name, strategy, risk, syms, cls, market, start }) {
  const sub = Object.fromEntries(syms.map((s) => [s, market[s]]));
  const times = [...new Set(syms.flatMap((s) => market[s].candles.filter((k) => k.t >= start).map((k) => k.t)))].sort((a, b) => a - b);
  const maxPos = Math.min(RISK[risk].maxPositions, syms.length);
  const cfg = {
    id, name, strategy, risk, capital: CAPITAL, coins: syms,
    tf: DAY, posPct: INVEST / maxPos, costs: COSTS[cls], volNorm: true,
  };
  const bot = createBot(cfg, times[0], sub);
  const events = [];
  for (const t of times) if (t > bot.createdAt) stepBot(bot, sub, t, events);
  const sells = events.filter((e) => e.type === 'venta').map((e) => ({ t: e.t, pnl: e.pnl, pnlPct: e.pnlPct }));
  return {
    curve: bot.equityHistory.map((p) => [p[0], p[1]]),
    sells,
    trades: bot.trades.slice(-5).reverse().map((t) => slimTrade(t)),
    weights: Object.fromEntries(Object.entries(bot.weights).map(([k, v]) => [k, r4(v)])),
    coinTrust: Object.fromEntries(Object.entries(bot.coinTrust).map(([k, v]) => [k, r4(v)])),
    threshold: r4(bot.threshold),
    baseThreshold: r4(bot.baseThreshold),
    open: bot.positions.map((p) => ({ coin: p.coin, entry: sig6(p.entry), entryTime: p.entryTime })),
    fees: +bot.totalFees.toFixed(2),
  };
}

// ---------- Bots de reglas clásicas (un solo activo) ----------
export function runRuleBot({ rule, sym, cls, candles, start }) {
  const C = candles.map((k) => k.c);
  const sma5 = sma(C, 5), sma50 = sma(C, 50), sma200 = sma(C, 200);
  const rsi2 = rsi(C, 2);
  const hi20 = rollingMax(candles.map((k) => k.h), 20);
  const lo10 = rollingMin(candles.map((k) => k.l), 10);
  const ex = makePaperExchange(COSTS[cls]);
  const s0 = Math.max(candles.findIndex((k) => k.t >= start), 200);
  let cash = CAPITAL, pos = null, fees = 0;
  const curve = [], sells = [], trades = [];
  const pct = (a, b) => ((b / a - 1) * 100).toFixed(1).replace('.', ',');

  for (let i = s0; i < candles.length; i++) {
    const k = candles[i];
    const rebalance = (i - s0) % 21 === 0;
    const mom = C[i] / C[i - 126] - 1;
    if (pos) {
      const held = i - pos.i;
      let why = null;
      if (rule === 'cruce' && sma50[i] < sma200[i]) why = 'La media de 50 días cruzó por debajo de la de 200';
      else if (rule === 'rsi2' && (C[i] > sma5[i] || held >= 10)) why = C[i] > sma5[i] ? 'Rebotó por encima de su media de 5 días' : '10 días sin rebotar: sale';
      else if (rule === 'donchian' && C[i] < lo10[i]) why = 'Cerró por debajo del mínimo de 10 días';
      else if (rule === 'momentum' && rebalance && mom < 0) why = `Revisión mensual: en 6 meses va ${pct(C[i - 126], C[i])} %`;
      if (why) {
        const fill = ex.sell({ qty: pos.qty, price: k.c });
        cash += fill.eur; fees += fill.fee;
        const pnl = fill.eur - pos.cost;
        const tr = { coin: sym, entryTime: pos.t, exitTime: k.t, entryPrice: pos.price, exitPrice: fill.price, pnl, pnlPct: (pnl / pos.cost) * 100, reasonIn: pos.why, reasonOut: why };
        trades.push(tr);
        sells.push({ t: k.t, pnl, pnlPct: tr.pnlPct });
        pos = null;
      }
    } else {
      let why = null;
      if (rule === 'cruce' && sma50[i] > sma200[i]) why = 'Media de 50 días por encima de la de 200: tendencia alcista';
      else if (rule === 'rsi2' && C[i] > sma200[i] && rsi2[i] < 10) why = `Caída fuerte (RSI 2 = ${rsi2[i].toFixed(0)}) dentro de una tendencia alcista`;
      else if (rule === 'donchian' && C[i] > hi20[i]) why = 'Cerró por encima del máximo de 20 días';
      else if (rule === 'momentum' && rebalance && mom > 0) why = `Revisión mensual: en 6 meses sube ${pct(C[i - 126], C[i])} %`;
      if (why) {
        const eur = cash * INVEST;
        const fill = ex.buy({ eur, price: k.c });
        if (fill.qty > 0) {
          cash -= eur; fees += fill.fee;
          pos = { qty: fill.qty, price: fill.price, cost: eur, t: k.t, i, why };
        }
      }
    }
    const eq = cash + (pos ? pos.qty * k.c * (1 - (COSTS[cls].pct || 0)) - (COSTS[cls].fixed || 0) : 0);
    curve.push([k.t, eq]);
  }
  return {
    curve, sells,
    trades: trades.slice(-5).reverse().map((t) => slimTrade(t, sym)),
    open: pos ? [{ coin: sym, entry: sig6(pos.price), entryTime: pos.t }] : [],
    fees: +fees.toFixed(2),
  };
}

// ---------- Bots al azar (grupo de control) ----------
// Compran y venden sin ningún motivo. Sirven para medir cuánto se puede ganar por pura suerte.
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
export function runRandomBot({ sym, cls, candles, start, seed }) {
  const rand = rng(seed);
  const ex = makePaperExchange(COSTS[cls]);
  const s0 = Math.max(candles.findIndex((k) => k.t >= start), 0);
  let cash = CAPITAL, pos = null;
  const curve = [];
  for (let i = s0; i < candles.length; i++) {
    const k = candles[i];
    if (pos && i >= pos.until) {
      cash += ex.sell({ qty: pos.qty, price: k.c }).eur;
      pos = null;
    } else if (!pos && rand() < 0.06) {
      const eur = cash * INVEST;
      const fill = ex.buy({ eur, price: k.c });
      cash -= eur;
      pos = { qty: fill.qty, until: i + 3 + Math.floor(rand() * 25) };
    }
    curve.push([k.t, cash + (pos ? pos.qty * k.c * (1 - (COSTS[cls].pct || 0)) - (COSTS[cls].fixed || 0) : 0)]);
  }
  return { curve };
}

// ---------- Métricas por periodo ----------
function valueAt(curve, t) {
  let lo = 0, hi = curve.length - 1, ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (curve[mid][0] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return curve[ans][1];
}
function maxDrawdown(curve, a, b) {
  let peak = -Infinity, dd = 0;
  for (const [t, v] of curve) {
    if (t < a || t > b) continue;
    peak = Math.max(peak, v);
    dd = Math.max(dd, (peak - v) / peak);
  }
  return dd;
}

// Periodo [a, b]. Devuelve null si hay menos de 30 días de datos.
export function periodStats(curve, bench, sells, a, b) {
  if (!curve.length || !bench.length) return null;
  const from = Math.max(a, curve[0][0], bench[0][0]);
  const to = Math.min(b, curve[curve.length - 1][0], bench[bench.length - 1][0]);
  if (to - from < 30 * DAY) return null;
  const ret = valueAt(curve, to) / valueAt(curve, from) - 1;
  const bret = valueAt(bench, to) / valueAt(bench, from) - 1;
  const inP = sells.filter((s) => s.t > from && s.t <= to);
  const wins = inP.filter((s) => s.pnl > 0).length;
  return {
    from, to,
    days: Math.round((to - from) / DAY),
    ret: r4(ret * 100) ,
    bench: r4(bret * 100),
    excess: r4((ret - bret) * 100),
    dd: r4(maxDrawdown(curve, from, to) * 100),
    benchDd: r4(maxDrawdown(bench, from, to) * 100),
    trades: inP.length,
    winRate: inP.length ? Math.round((wins / inP.length) * 100) : null,
  };
}

// Reduce una curva a n puntos repartidos por igual en el tiempo: { t0, dt, v: [valores] }.
export function compactCurve(curve, n = 80) {
  if (!curve.length) return { t0: 0, dt: 0, v: [] };
  const t0 = curve[0][0], t1 = curve[curve.length - 1][0];
  const dt = Math.max(1, Math.round((t1 - t0) / (n - 1)));
  const v = [];
  for (let i = 0; i < n; i++) v.push(+valueAt(curve, Math.min(t1, t0 + i * dt)).toPrecision(5));
  return { t0, dt, v };
}

export function percentile(values, q) {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const pos = (v.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return v[lo] + (v[hi] - v[lo]) * (pos - lo);
}

export { RULES };
