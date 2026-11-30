// Descarga de velas DIARIAS para el laboratorio.
// Fuente principal: Yahoo Finance (gratis, sin cuenta, hasta 5 años).
// Respaldos: Stooq (acciones, ETF y forex) y Kraken (cripto, ~2 años).
const DAY = 86400;
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; onyx-lab/1.0)' };

async function get(url, as = 'json') {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(url, { headers: UA, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return as === 'json' ? await res.json() : await res.text();
  } finally {
    clearTimeout(timer);
  }
}

const dayStart = (t) => Math.floor(t / DAY) * DAY;

// Limpia y ordena: una vela por día, sin huecos raros ni precios a cero.
export function clean(candles, nowSec) {
  const byDay = new Map();
  for (const k of candles) {
    if (![k.o, k.h, k.l, k.c].every((x) => Number.isFinite(x) && x > 0)) continue;
    const t = dayStart(k.t);
    byDay.set(t, { t, o: k.o, h: Math.max(k.h, k.o, k.c), l: Math.min(k.l, k.o, k.c), c: k.c, v: Number.isFinite(k.v) ? k.v : 0 });
  }
  // Solo días ya cerrados
  return [...byDay.values()].filter((k) => k.t + DAY <= nowSec).sort((a, b) => a.t - b.t);
}

async function fromYahoo(symbol, nowSec) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5y&interval=1d&events=split`;
  const json = await get(url);
  const r = json?.chart?.result?.[0];
  if (!r || !r.timestamp) throw new Error(json?.chart?.error?.description || 'sin datos');
  const q = r.indicators.quote[0];
  const out = r.timestamp.map((t, i) => ({ t, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i], v: q.volume?.[i] ?? 0 }));
  return { candles: clean(out, nowSec), currency: r.meta?.currency || null };
}

async function fromStooq(symbol, nowSec) {
  const csv = await get(`https://stooq.com/q/d/l/?s=${encodeURIComponent(symbol)}&i=d`, 'text');
  const lines = csv.trim().split('\n');
  if (!/^Date,Open,High,Low,Close/i.test(lines[0] || '')) throw new Error('respuesta no válida');
  const min = nowSec - 5 * 366 * DAY;
  const out = lines.slice(1).map((line) => {
    const [d, o, h, l, c, v] = line.split(',');
    return { t: Date.parse(`${d}T00:00:00Z`) / 1000, o: +o, h: +h, l: +l, c: +c, v: +v || 0 };
  }).filter((k) => k.t >= min);
  return { candles: clean(out, nowSec), currency: null };
}

async function fromKraken(pair, nowSec) {
  const json = await get(`https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=1440`);
  if (json.error && json.error.length) throw new Error(json.error.join(','));
  const key = Object.keys(json.result).find((k) => k !== 'last');
  const out = json.result[key].map((r) => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[6] }));
  return { candles: clean(out, nowSec), currency: 'EUR' };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Prueba las fuentes en orden; dentro de cada una, 2 intentos.
async function fetchAsset(asset, nowSec) {
  const tries = [];
  if (asset.yahoo) tries.push(['yahoo', () => fromYahoo(asset.yahoo, nowSec)]);
  if (asset.stooq) tries.push(['stooq', () => fromStooq(asset.stooq, nowSec)]);
  if (asset.kraken) tries.push(['kraken', () => fromKraken(asset.kraken, nowSec)]);
  const errors = [];
  for (const [name, fn] of tries) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fn();
        if (res.candles.length >= 250) return { ...res, source: name };
        throw new Error(`solo ${res.candles.length} velas`);
      } catch (e) {
        errors.push(`${name}: ${e.message}`);
        await sleep(800 * (attempt + 1));
      }
    }
  }
  throw new Error(errors.join(' · '));
}

// Descarga todos los activos con poca concurrencia para no saturar las fuentes.
export async function fetchDaily(assets, nowSec = Math.floor(Date.now() / 1000), concurrency = 4) {
  const data = {}, sources = {}, errors = {};
  let next = 0;
  async function worker() {
    while (next < assets.length) {
      const a = assets[next++];
      try {
        const res = await fetchAsset(a, nowSec);
        data[a.sym] = res.candles;
        sources[a.sym] = { source: res.source, currency: res.currency, from: res.candles[0].t, to: res.candles[res.candles.length - 1].t, n: res.candles.length };
      } catch (e) {
        errors[a.sym] = e.message;
        console.warn(`[lab] sin datos de ${a.sym}: ${e.message}`);
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return { data, sources, errors };
}
