// Laboratorio de ONYX. GitHub Actions lo ejecuta una vez al día.
//   node engine/lab/run.js
// 1) Descarga hasta 5 años de velas diarias de cripto, acciones, índices, oro, plata y forex.
// 2) Hace pasar por ellas a cientos de bots (estrategia × riesgo × mercado).
// 3) Mide cada bot en 3 periodos y lo compara con comprar y mantener lo mismo:
//      - Entrenamiento: el pasado lejano.
//      - Prueba: los 2 años antes de que arrancara el laboratorio.
//      - Directo: desde que arrancó el laboratorio (datos que ningún bot pudo "ver" al diseñarse).
// 4) Compara con bots que operan al azar para saber qué resultados son simple suerte.
// 5) Guarda todo en data/lab.json y añade un resumen a data/lab-history.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RISK } from '../config.js';
import { ASSETS, CLASSES, COSTS, RULES, SIGNAL_STRATS, RISK_LABELS } from './markets.js';
import { fetchDaily } from './data.js';
import {
  DAY, CAPITAL, WARMUP, buildMarket, benchmarkCurve, runSignalBot, runRuleBot, runRandomBot,
  periodStats, compactCurve, percentile,
} from './backtest.js';

// Si cambia la lógica de las estrategias, sube la versión: el periodo "en directo" vuelve a empezar.
export const LAB_VERSION = 'lab-1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TEST_DAYS = 730;
const RANDOM_RUNS = 40;
const MIN_TRADES = 3;
const HISTORY_MAX = 400;

const readJSON = (p, fallback) => {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
};
const median = (a) => percentile(a, 0.5);

function verdictOf(p, luck) {
  const { train, test, live } = p;
  if (!test) return 'sin-datos';
  const beatsTest = test.excess > 0 && test.trades >= MIN_TRADES;
  const beatsTrain = !train || train.excess > 0;
  const beatsLuck = luck == null || test.excess > luck;
  // Candidato = gana dinero de verdad (no solo "pierde menos que el mercado") y además gana al mercado.
  if (beatsTest && beatsTrain && beatsLuck && test.ret > 0) return live && live.excess < 0 ? 'en-duda' : 'candidato';
  if (beatsTest) return 'prometedor';
  if (test.ret > 0 && test.benchDd > 0 && test.dd < test.benchDd * 0.5) return 'defensivo';
  return 'descartado';
}

export async function runLab({ fetcher = fetchDaily, now = Math.floor(Date.now() / 1000), outDir } = {}) {
  outDir ||= path.join(ROOT, 'data');
  const labPath = path.join(outDir, 'lab.json');
  const histPath = path.join(outDir, 'lab-history.json');
  const detailPath = path.join(outDir, 'lab-detail.json');
  const prev = readJSON(labPath, null);
  const history = readJSON(histPath, []);

  const today = Math.floor(now / DAY) * DAY;
  const liveStart = prev?.version === LAB_VERSION && prev.liveStart ? prev.liveStart : today;
  const testStart = liveStart - TEST_DAYS * DAY;
  const P = (curve, bench, sells) => ({
    train: periodStats(curve, bench, sells, -Infinity, testStart),
    test: periodStats(curve, bench, sells, testStart, liveStart),
    live: periodStats(curve, bench, sells, liveStart, Infinity),
  });

  const t0 = Date.now();
  const { data, sources, errors } = await fetcher(ASSETS, now);
  const assets = ASSETS.filter((a) => data[a.sym]?.length > WARMUP + 60);
  if (assets.length < 5) throw new Error(`Muy pocos datos para el laboratorio (${assets.length} activos). Errores: ${JSON.stringify(errors)}`);
  const market = buildMarket(Object.fromEntries(assets.map((a) => [a.sym, data[a.sym]])));
  console.log(`[lab] datos: ${assets.length}/${ASSETS.length} activos en ${((Date.now() - t0) / 1000).toFixed(1)} s`);

  const bots = [];
  const bench = {};
  const luck = {};

  // ---- 1) Bots por activo ----
  for (const a of assets) {
    const candles = market[a.sym].candles;
    const start = candles[WARMUP].t;
    const key = `a:${a.sym}`;
    const bcurve = benchmarkCurve(market, [a.sym], start, a.cls);
    bench[key] = { name: a.name, cls: a.cls, curve: bcurve, periods: P(bcurve, bcurve, []) };

    // Grupo de control: bots al azar → "listón de la suerte" (percentil 90 de su ventaja en prueba)
    const randomEx = [];
    for (let s = 1; s <= RANDOM_RUNS; s++) {
      const r = runRandomBot({ sym: a.sym, cls: a.cls, candles, start, seed: s * 7919 + a.sym.length });
      const st = periodStats(r.curve, bcurve, [], testStart, liveStart);
      if (st) randomEx.push(st.excess);
    }
    luck[key] = randomEx.length ? { p90: +percentile(randomEx, 0.9).toFixed(2), median: +median(randomEx).toFixed(2), runs: randomEx.length } : null;

    for (const rule of Object.keys(RULES)) {
      const r = runRuleBot({ rule, sym: a.sym, cls: a.cls, candles, start });
      bots.push({ id: `r-${rule}-${a.sym}`, name: `${RULES[rule].short} · ${a.sym}`, kind: 'reglas', strategy: rule, risk: null, cls: a.cls, scope: 'activo', syms: [a.sym], benchKey: key, ...r });
    }
    for (const strat of Object.keys(SIGNAL_STRATS)) {
      const r = runSignalBot({ id: `s-${strat}-${a.sym}`, name: a.sym, strategy: strat, risk: 'equilibrado', syms: [a.sym], cls: a.cls, market, start });
      bots.push({ id: `s-${strat}-equilibrado-${a.sym}`, name: `${SIGNAL_STRATS[strat].short} · ${a.sym}`, kind: 'senales', strategy: strat, risk: 'equilibrado', cls: a.cls, scope: 'activo', syms: [a.sym], benchKey: key, ...r });
    }
  }

  // ---- 2) Bots por grupo (eligen entre todos los activos del grupo) ----
  for (const cls of Object.keys(CLASSES)) {
    const syms = assets.filter((a) => a.cls === cls).map((a) => a.sym);
    if (syms.length < 2) continue;
    const start = Math.max(...syms.map((s) => market[s].candles[WARMUP].t));
    const key = `g:${cls}`;
    const bcurve = benchmarkCurve(market, syms, start, cls);
    bench[key] = { name: `${CLASSES[cls]} (todo el grupo a partes iguales)`, cls, curve: bcurve, periods: P(bcurve, bcurve, []) };
    const bars = syms.map((s) => luck[`a:${s}`]?.p90).filter(Number.isFinite);
    luck[key] = bars.length ? { p90: +median(bars).toFixed(2), median: +median(syms.map((s) => luck[`a:${s}`]?.median).filter(Number.isFinite)).toFixed(2), runs: bars.length * RANDOM_RUNS, approx: true } : null;
    for (const strat of Object.keys(SIGNAL_STRATS)) {
      for (const risk of Object.keys(RISK)) {
        const id = `g-${cls}-${strat}-${risk}`;
        const r = runSignalBot({ id, name: id, strategy: strat, risk, syms, cls, market, start });
        bots.push({ id, name: `${SIGNAL_STRATS[strat].short} ${RISK_LABELS[risk].toLowerCase()} · ${CLASSES[cls]}`, kind: 'senales', strategy: strat, risk, cls, scope: 'grupo', syms, benchKey: key, ...r });
      }
    }
  }

  // ---- 3) Resultados por periodo y veredicto ----
  for (const b of bots) {
    b.periods = P(b.curve, bench[b.benchKey].curve, b.sells);
    b.luck = luck[b.benchKey]?.p90 ?? null;
    b.verdict = verdictOf(b.periods, b.luck);
    b.totalTrades = b.sells.length;
    b.openNow = b.open.length;
    delete b.sells;
  }

  // Los detalles (curvas, operaciones, pesos) van en otro archivo que la app carga solo al abrir un bot.
  const DETAIL_KEYS = ['curve', 'trades', 'weights', 'coinTrust', 'threshold', 'baseThreshold', 'open', 'fees'];
  const detail = { generatedAt: now, bots: {}, bench: {} };
  for (const b of bots) {
    const d = {};
    for (const k of DETAIL_KEYS) if (b[k] !== undefined) { d[k] = b[k]; delete b[k]; }
    d.curve = compactCurve(d.curve);
    detail.bots[b.id] = d;
  }
  for (const k of Object.keys(bench)) {
    detail.bench[k] = compactCurve(bench[k].curve);
    delete bench[k].curve;
  }

  // ---- 4) Conclusiones ----
  const tested = bots.filter((b) => b.periods.test);
  const share = (arr, f) => (arr.length ? Math.round((arr.filter(f).length / arr.length) * 100) : 0);
  const avg = (arr) => (arr.length ? +(arr.reduce((x, y) => x + y, 0) / arr.length).toFixed(2) : null);
  const best = (arr) => arr.slice().sort((x, y) => y.periods.test.excess - x.periods.test.excess)[0]?.id || null;

  const byClass = Object.keys(CLASSES).map((cls) => {
    const arr = tested.filter((b) => b.cls === cls);
    const benches = Object.entries(bench).filter(([k, v]) => k.startsWith('a:') && v.cls === cls && v.periods.test).map(([, v]) => v.periods.test.ret);
    return { cls, label: CLASSES[cls], bots: arr.length, beat: share(arr, (b) => b.periods.test.excess > 0), candidates: arr.filter((b) => b.verdict === 'candidato').length, avgExcess: avg(arr.map((b) => b.periods.test.excess)), holdRet: avg(benches), best: best(arr) };
  }).filter((x) => x.bots);

  const stratKeys = [...new Set(bots.map((b) => `${b.kind}:${b.strategy}`))];
  const byStrategy = stratKeys.map((k) => {
    const [kind, strategy] = k.split(':');
    const arr = tested.filter((b) => b.kind === kind && b.strategy === strategy);
    return { kind, strategy, label: kind === 'reglas' ? RULES[strategy].label : SIGNAL_STRATS[strategy].label, bots: arr.length, beat: share(arr, (b) => b.periods.test.excess > 0), avgExcess: avg(arr.map((b) => b.periods.test.excess)), avgTrades: avg(arr.map((b) => b.periods.test.trades)), best: best(arr) };
  }).sort((x, y) => (y.avgExcess ?? -1e9) - (x.avgExcess ?? -1e9));

  const byRisk = Object.keys(RISK).map((risk) => {
    const arr = tested.filter((b) => b.scope === 'grupo' && b.risk === risk);
    return { risk, label: RISK_LABELS[risk], bots: arr.length, beat: share(arr, (b) => b.periods.test.excess > 0), avgExcess: avg(arr.map((b) => b.periods.test.excess)), avgTrades: avg(arr.map((b) => b.periods.test.trades)) };
  });

  const count = (v) => bots.filter((b) => b.verdict === v).length;
  const summary = {
    bots: bots.length,
    tested: tested.length,
    candidates: count('candidato'),
    promising: count('prometedor'),
    defensive: count('defensivo'),
    doubtful: count('en-duda'),
    discarded: count('descartado'),
    beatTest: share(tested, (b) => b.periods.test.excess > 0),
    randomBeat: (() => {
      const all = Object.entries(luck).filter(([k]) => k.startsWith('a:')).map(([, v]) => v?.median).filter(Number.isFinite);
      return all.length ? +median(all).toFixed(2) : null;
    })(),
    byClass, byStrategy, byRisk,
  };

  const lab = {
    version: LAB_VERSION,
    generatedAt: now,
    liveStart, testStart,
    capital: CAPITAL,
    minTrades: MIN_TRADES,
    costs: Object.fromEntries(Object.entries(COSTS).map(([k, v]) => [k, v.label])),
    classes: CLASSES,
    rules: RULES,
    assets: assets.map((a) => ({ sym: a.sym, name: a.name, cls: a.cls, ...sources[a.sym] })),
    errors,
    bench,
    luck,
    summary,
    bots,
  };

  // ---- 5) Memoria: un resumen por día para ver cómo evoluciona ----
  const top = tested.slice().sort((x, y) => y.periods.test.excess - x.periods.test.excess).slice(0, 10)
    .map((b) => ({ id: b.id, test: b.periods.test.excess, live: b.periods.live?.excess ?? null, verdict: b.verdict }));
  const entry = { t: now, version: LAB_VERSION, bots: bots.length, candidates: bots.filter((b) => b.verdict === 'candidato').map((b) => b.id), top };
  const hist = history.filter((h) => Math.floor(h.t / DAY) !== Math.floor(now / DAY));
  hist.push(entry);

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(labPath, JSON.stringify(lab));
  fs.writeFileSync(detailPath, JSON.stringify(detail));
  fs.writeFileSync(histPath, JSON.stringify(hist.slice(-HISTORY_MAX)));
  console.log(
    `[lab] ${bots.length} bots · candidatos ${summary.candidates} · prometedores ${summary.promising} · ` +
      `defensivos ${summary.defensive} · ganan al mercado en prueba ${summary.beatTest} % · ` +
      `${(fs.statSync(labPath).size / 1024).toFixed(0)} + ${(fs.statSync(detailPath).size / 1024).toFixed(0)} KB · ${((Date.now() - t0) / 1000).toFixed(1)} s`
  );
  if (Object.keys(errors).length) console.log('[lab] sin datos:', errors);
  return { lab, detail };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runLab().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
