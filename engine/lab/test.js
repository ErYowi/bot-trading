// Prueba offline del laboratorio con precios sintéticos (sin internet).
//   node engine/lab/test.js [carpeta_salida]
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { runLab } from './run.js';

const DAY = 86400;
let seed = 7;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());

const now = Math.floor(Date.UTC(2026, 10, 30, 23) / 1000);
const VOL = { cripto: 0.035, acciones: 0.02, indices: 0.011, materias: 0.012, forex: 0.005 };

const fetcher = async (assets, nowSec) => {
  const data = {}, sources = {};
  for (const a of assets) {
    const days = a.cls === 'cripto' && a.sym === 'TRX' ? 700 : 1825; // un activo con poca historia
    const weekdaysOnly = a.cls !== 'cripto';
    let p = 100, drift = 0;
    const out = [];
    for (let d = days; d >= 1; d--) {
      const t = Math.floor(nowSec / DAY) * DAY - d * DAY;
      const wd = new Date(t * 1000).getUTCDay();
      if (weekdaysOnly && (wd === 0 || wd === 6)) continue;
      if (out.length % 60 === 0) drift = gauss() * 0.0015;
      const o = p;
      p = p * Math.exp(drift + VOL[a.cls] * gauss());
      out.push({ t, o, h: Math.max(o, p) * (1 + Math.abs(gauss()) * VOL[a.cls] * 0.4), l: Math.min(o, p) * (1 - Math.abs(gauss()) * VOL[a.cls] * 0.4), c: p, v: a.cls === 'forex' ? 0 : 1000 * (1 + Math.abs(gauss())) });
    }
    data[a.sym] = out;
    sources[a.sym] = { source: 'sintético', currency: null, from: out[0].t, to: out[out.length - 1].t, n: out.length };
  }
  return { data, sources, errors: { FAKE: 'error de prueba (ignorar)' } };
};

const outDir = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'onyx-lab-'));
const { lab, detail } = await runLab({ fetcher, now, outDir });
const s = lab.summary;
console.log('\n=== Laboratorio (precios sintéticos) ===');
console.log(`bots ${s.bots} · con prueba ${s.tested} · candidatos ${s.candidates} · prometedores ${s.promising} · defensivos ${s.defensive}`);
for (const c of s.byClass) console.log(`  ${c.label.padEnd(12)} bots ${c.bots} · ganan en prueba ${c.beat} % · ventaja media ${c.avgExcess} pp`);
for (const st of s.byStrategy) console.log(`  ${st.label.padEnd(30)} ventaja media ${st.avgExcess} pp · ops media ${st.avgTrades}`);

// Comprobaciones básicas
const assert = (cond, msg) => { if (!cond) { console.error('FALLO:', msg); process.exit(1); } };
assert(lab.bots.length > 250, 'deberían probarse más de 250 bots');
assert(lab.bots.every((b) => detail.bots[b.id]?.curve.v.length === 80), 'todas las curvas con datos');
assert(lab.bots.every((b) => detail.bots[b.id].curve.v.every((x) => Number.isFinite(x) && x > 0)), 'capital finito y positivo');
assert(Object.values(detail.bench).every((c) => c.v.length === 80), 'curvas de referencia');
assert(lab.bots.filter((b) => b.periods.test).length > 250, 'periodo de prueba calculado');
assert(lab.bots.find((b) => b.id === 'r-rsi2-SPY'), 'existe el bot Rebote RSI 2 del S&P 500');
assert(lab.bots.some((b) => b.totalTrades > 0), 'algún bot opera');
// Segunda ejecución al día siguiente: mantiene la fecha de inicio del directo y añade historial
const { lab: lab2 } = await runLab({ fetcher, now: now + DAY, outDir });
assert(lab2.liveStart === lab.liveStart, 'la fecha de inicio del directo se conserva');
const hist = JSON.parse(fs.readFileSync(path.join(outDir, 'lab-history.json'), 'utf8'));
assert(hist.length === 2, 'el historial guarda un resumen por día');
console.log(`\nOK → ${outDir}`);
