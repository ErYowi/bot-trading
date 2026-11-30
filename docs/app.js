// ONYX — app del simulador. Vanilla JS, sin compilación.
(function () {
  'use strict';

  // ---------- Ajustes guardados en el móvil ----------
  const ACCENTS = {
    oro: { name: 'Oro', c: '#c9a86a' },
    platino: { name: 'Platino', c: '#d6d9de' },
    esmeralda: { name: 'Esmeralda', c: '#5bc79a' },
    zafiro: { name: 'Zafiro', c: '#7aa2ff' },
    rubi: { name: 'Rubí', c: '#e2596e' },
    amatista: { name: 'Amatista', c: '#a98bff' },
  };
  const BGS = {
    onix: { name: 'Ónix', c: '#000000' },
    grafito: { name: 'Grafito', c: '#101012' },
    medianoche: { name: 'Medianoche', c: '#040712' },
  };
  const STRATS = {
    adaptativo: 'IA adaptativa',
    tendencia: 'Seguidor de tendencia',
    rebote: 'Cazador de rebotes',
    ruptura: 'Rupturas',
  };
  const RISKS = { agresivo: 'Rápido', equilibrado: 'Equilibrado', conservador: 'Calmado' };
  const SIGNAL_NAMES = {
    tendencia: 'Tendencia (EMA 20/50)', momentum: 'Momentum (4h)', rebote: 'Rebote (RSI)',
    ruptura: 'Ruptura (máximos 5h)', volumen: 'Volumen',
  };
  const COIN_LIST = ['BTC', 'ETH', 'XRP', 'SOL', 'DOGE', 'ADA', 'TRX', 'LINK', 'AVAX', 'DOT'];
  const FEE = 0.001;

  const store = {
    get() {
      try { return JSON.parse(localStorage.getItem('onyx') || '{}'); } catch { return {}; }
    },
    set(patch) {
      const next = { ...store.get(), ...patch };
      try { localStorage.setItem('onyx', JSON.stringify(next)); } catch { /* modo privado */ }
      return { ...DEFAULTS, ...next };
    },
  };
  const DEFAULTS = {
    accent: 'oro', bg: 'onix', font: 'clasica', range: '7d',
    customAccent: '', customBg: '', updown: 'clasico', customUp: '', customDown: '',
    lineWidth: 'normal', chartFill: true, showHodl: true, hide: false, startTab: 'inicio', animations: true,
  };
  const UPDOWN = {
    clasico: { name: 'Verde y rojo', up: '#63c79b', down: '#ee6f7d' },
    daltonico: { name: 'Azul y naranja', up: '#5aa9ff', down: '#ff9f43' },
    sobrio: { name: 'Blanco y gris', up: '#f2f0ea', down: '#7c7a74' },
  };
  const LINE_W = { fina: 0.7, normal: 1, gruesa: 1.6 };
  const TEMPLATES = [
    { name: 'IA Rápida', strategy: 'adaptativo', risk: 'agresivo', desc: 'Decide cada 5 min y opera más, con filtro de calidad.' },
    { name: 'IA Equilibrada', strategy: 'adaptativo', risk: 'equilibrado', desc: 'El punto medio entre actividad y prudencia.' },
    { name: 'IA Calmada', strategy: 'adaptativo', risk: 'conservador', desc: 'Pocas operaciones, solo con señales muy claras.' },
    { name: 'Tendencia', strategy: 'tendencia', risk: 'equilibrado', desc: 'Se sube a lo que ya está subiendo.' },
    { name: 'Rebotes', strategy: 'rebote', risk: 'equilibrado', desc: 'Compra caídas exageradas esperando el rebote.' },
    { name: 'Rupturas', strategy: 'ruptura', risk: 'agresivo', desc: 'Entra cuando el precio rompe máximos con volumen.' },
  ];
  let S = { ...DEFAULTS, ...store.get() };

  // Repositorio: se detecta solo si la app está en usuario.github.io/repo
  function detectRepo() {
    const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
    if (m) {
      const repo = location.pathname.split('/').filter(Boolean)[0];
      return { owner: m[1], repo: repo || `${m[1]}.github.io` };
    }
    return { owner: '', repo: '' };
  }
  const detected = detectRepo();
  const repoCfg = () => ({ owner: S.owner || detected.owner, repo: S.repo || detected.repo, token: S.token || '' });
  const gh = () => GH.create(repoCfg());

  // ---------- Estado ----------
  let STATE = null;
  let LOAD_ERROR = null;
  let DEMO = new URLSearchParams(location.search).has('demo') || S.demo === true;
  const LIVE = {};
  let firstLoad = true;

  // ---------- Utilidades ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eurFmt = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const eur = (v) => (S.hide ? '•••,•• €' : eurFmt.format(v || 0));
  const signed = (v, digits = 2) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toLocaleString('es-ES', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
  const signedEur = (v) => `${v >= 0 ? '+' : '−'}${S.hide ? '•••,•• €' : eurFmt.format(Math.abs(v))}`;
  const pct = (v, digits = 2) => `${signed(v, digits)} %`;
  const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : 'muted');
  function price(v) {
    if (v == null) return '—';
    const d = v >= 1000 ? 2 : v >= 1 ? 3 : v >= 0.1 ? 4 : 5;
    return `${v.toLocaleString('es-ES', { minimumFractionDigits: Math.min(2, d), maximumFractionDigits: d })} €`;
  }
  function ago(t) {
    const s = Math.max(0, Date.now() / 1000 - t);
    if (s < 60) return 'hace un momento';
    if (s < 3600) return `hace ${Math.round(s / 60)} min`;
    if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
    return `hace ${Math.round(s / 86400)} d`;
  }
  const when = (t) => new Date(t * 1000).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const hhmm = (t) => new Date(t * 1000).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const accentColor = () => S.customAccent || ACCENTS[S.accent]?.c || ACCENTS.oro.c;
  const bgColor = () => S.customBg || BGS[S.bg]?.c || '#000000';
  const upColor = () => S.customUp || UPDOWN[S.updown]?.up || UPDOWN.clasico.up;
  const downColor = () => S.customDown || UPDOWN[S.updown]?.down || UPDOWN.clasico.down;
  const lw = (w) => w * (LINE_W[S.lineWidth] || 1);
  const livePrice = (sym) => LIVE[sym]?.price ?? STATE?.market?.[sym]?.price ?? null;

  function toast(title, body = '', ms = 4200) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = `<b>${esc(title)}</b>${esc(body)}`;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), ms);
  }

  // ---------- Tema ----------
  function applyTheme() {
    const root = document.documentElement;
    root.style.setProperty('--accent', accentColor());
    root.style.setProperty('--bg', bgColor());
    root.style.setProperty('--up', upColor());
    root.style.setProperty('--down', downColor());
    root.dataset.bg = S.customBg ? 'custom' : S.bg;
    root.dataset.font = S.font;
    root.dataset.anim = S.animations ? 'on' : 'off';
    document.querySelector('meta[name="theme-color"]').setAttribute('content', bgColor());
  }

  // ---------- Carga de datos ----------
  let lastStamp = null;
  async function load(force = false) {
    try {
      if (DEMO) {
        const r = await fetch('demo-state.json', { cache: 'no-store' });
        STATE = await r.json();
      } else {
        const { owner, repo } = repoCfg();
        if (!owner || !repo) { STATE = null; LOAD_ERROR = 'sin-repo'; render(); return; }
        STATE = await gh().getState();
        LOAD_ERROR = STATE ? null : 'sin-estado';
      }
      if (STATE) LOAD_ERROR = null;
      autoKick();
      notifyNewEvents();
      connectLive();
    } catch (e) {
      LOAD_ERROR = e.message;
    }
    renderHeartbeat();
    const stamp = STATE ? `${DEMO}-${STATE.updatedAt}` : `none-${LOAD_ERROR}`;
    if (force || stamp !== lastStamp) { lastStamp = stamp; render(); }
  }

  // Si GitHub se retrasa con los ciclos automáticos, la app lanza uno al abrirse
  function autoKick() {
    if (DEMO || !S.token || !STATE) return;
    const stale = Date.now() / 1000 - STATE.updatedAt > 12 * 60;
    const recent = Date.now() - (S.lastKick || 0) < 8 * 60 * 1000;
    if (!stale || recent) return;
    S = store.set({ lastKick: Date.now() });
    gh().dispatch().then(() => toast('Motor despertado', 'GitHub iba con retraso; en un minuto llegan datos nuevos.')).catch(() => {});
  }

  function notifyNewEvents() {
    const events = STATE?.events || [];
    const lastT = events.length ? events[events.length - 1].t : 0;
    if (firstLoad || DEMO) { firstLoad = false; S = store.set({ lastEventT: Math.max(S.lastEventT || 0, lastT) }); return; }
    const fresh = events.filter((e) => e.t > (S.lastEventT || 0));
    fresh.slice(-3).forEach((e) => {
      if (e.type === 'compra') toast(`${e.bot} compró ${e.coin}`, eur(e.eur));
      else toast(`${e.bot} vendió ${e.coin}`, `${signedEur(e.pnl)} (${pct(e.pnlPct)})`);
    });
    S = store.set({ lastEventT: Math.max(S.lastEventT || 0, lastT) });
  }

  function renderHeartbeat() {
    const hb = $('#heartbeat');
    const txt = $('#heartbeat-text');
    hb.classList.remove('live', 'stale');
    if (DEMO) { txt.textContent = 'Modo demo'; hb.classList.add('stale'); return; }
    if (!STATE) { txt.textContent = LOAD_ERROR === 'sin-estado' ? 'Esperando al motor' : 'Sin conexión'; return; }
    const age = Date.now() / 1000 - STATE.updatedAt;
    hb.classList.add(age < 20 * 60 ? 'live' : 'stale');
    txt.textContent = `Motor ${age < 20 * 60 ? 'activo' : 'parado'}, ${ago(STATE.updatedAt)}`;
  }

  // ---------- Precios en vivo (WebSocket de Kraken) ----------
  let ws = null, wsRetry = 0;
  function connectLive() {
    if (ws || !STATE?.market || !('WebSocket' in window)) return;
    const symbols = Object.values(STATE.market).map((m) => m.ws).filter(Boolean);
    const bySymbol = Object.fromEntries(Object.entries(STATE.market).map(([k, m]) => [m.ws, k]));
    try { ws = new WebSocket('wss://ws.kraken.com/v2'); } catch { ws = null; return; }
    ws.onopen = () => {
      wsRetry = 0;
      ws.send(JSON.stringify({ method: 'subscribe', params: { channel: 'ticker', symbol: symbols } }));
    };
    let pending = false;
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.channel !== 'ticker' || !Array.isArray(msg.data)) return;
      for (const d of msg.data) {
        const sym = bySymbol[d.symbol];
        if (sym && d.last) LIVE[sym] = { price: +d.last, t: Date.now() / 1000 };
      }
      if (!pending) { pending = true; setTimeout(() => { pending = false; updateLive(); }, 1000); }
    };
    ws.onclose = () => {
      ws = null;
      if (document.visibilityState === 'visible') setTimeout(connectLive, Math.min(30000, 2000 * 2 ** wsRetry++));
    };
    ws.onerror = () => { try { ws.close(); } catch { /* nada */ } };
  }

  // Actualiza solo los números en vivo sin redibujar la pantalla
  function updateLive() {
    document.querySelectorAll('[data-live-price]').forEach((n) => {
      const p = livePrice(n.dataset.livePrice);
      if (p != null) n.textContent = price(p);
    });
    document.querySelectorAll('[data-live-chg]').forEach((n) => {
      const sym = n.dataset.liveChg;
      const m = STATE?.market?.[sym];
      const p = livePrice(sym);
      if (!m || p == null) return;
      const ch = (p / (m.spark[0] || p) - 1) * 100;
      n.textContent = pct(ch);
      n.className = `row-sub ${cls(ch)}`;
    });
    document.querySelectorAll('[data-live-pos]').forEach((n) => {
      const [botId, coin] = n.dataset.livePos.split(':');
      const bot = STATE.bots.find((b) => b.id === botId);
      const p = bot?.positions.find((x) => x.coin === coin);
      const lp = livePrice(coin);
      if (!p || lp == null) return;
      const pnl = p.qty * lp * (1 - FEE) - p.cost;
      n.textContent = `${signedEur(pnl)} (${pct((pnl / p.cost) * 100)})`;
      n.className = cls(pnl);
    });
  }

  // ---------- Cálculos ----------
  const RANGES = { '24h': 86400, '7d': 7 * 86400, '30d': 30 * 86400, todo: Infinity };
  function inRange(points, range) {
    if (!points.length) return points;
    const end = points[points.length - 1][0];
    const span = RANGES[range] ?? Infinity;
    const out = points.filter((p) => p[0] >= end - span);
    return out.length >= 2 ? out : points.slice(-2);
  }
  function downsample(points, max = 320) {
    if (points.length <= max) return points;
    const step = points.length / max;
    const out = [];
    for (let i = 0; i < max; i++) out.push(points[Math.floor(i * step)]);
    out.push(points[points.length - 1]);
    return out;
  }
  // Suma de todos los bots (y de su referencia BTC) en una sola curva
  function combinedHistory(bots) {
    const times = [...new Set(bots.flatMap((b) => b.equityHistory.map((p) => p[0])))].sort((a, b) => a - b);
    const idx = bots.map(() => 0);
    const eq = [], hodl = [];
    for (const t of times) {
      let se = 0, sh = 0;
      bots.forEach((b, i) => {
        const h = b.equityHistory;
        while (idx[i] + 1 < h.length && h[idx[i] + 1][0] <= t) idx[i]++;
        const p = h[idx[i]];
        if (p[0] <= t) { se += p[1]; sh += p[2]; } else { se += b.capital; sh += b.capital; }
      });
      eq.push([t, se]); hodl.push([t, sh]);
    }
    return { eq, hodl };
  }
  function liveEquity(bot) {
    let eq = bot.cash;
    for (const p of bot.positions) eq += p.qty * (livePrice(p.coin) ?? p.entry) * (1 - FEE);
    return eq;
  }

  // Moneda que el bot tiene más cerca de comprar
  function radarText(b) {
    const r = b.radar;
    if (!r || !r.items?.length) return '';
    const top = r.items[0];
    const n = (v) => v.toFixed(2).replace('.', ',');
    return `vigila ${top.coin} (${n(Math.max(0, top.score))} de ${n(r.threshold)})`;
  }
  function radarBlock(b) {
    const r = b.radar;
    if (!r || !r.items?.length) return '<p class="muted small">El radar aparecerá tras el próximo ciclo del motor.</p>';
    const n = (v) => v.toFixed(2).replace('.', ',');
    return `<p class="muted small">Puntuación de las criptos que tiene más cerca. Compra cuando una supera ${n(r.threshold)} y al menos ${r.minAgree} señales están a favor. Actualizado ${ago(r.t + (b.timeframe || 900))}.${r.full ? ' <b>Ahora tiene todas sus posiciones ocupadas</b>: no comprará más hasta vender alguna.' : ''}</p>
      <div class="weights">${r.items.map((it) => {
        const w = Math.max(0, Math.min(100, (it.score / r.threshold) * 100));
        const ok = it.agree >= r.minAgree && !it.cooling;
        return `<div class="weight-row"><span>${esc(it.coin)} <span class="muted small">${it.cooling ? 'en pausa' : `${it.agree} señales`}</span></span>
          <div class="bar-track"><div class="bar-fill" style="left:0;width:${w}%;${ok && w >= 100 ? '' : 'opacity:.55'}"></div></div><span>${Math.round(w)} %</span></div>`;
      }).join('')}</div>`;
  }

  // ---------- Router ----------
  const view = () => $('#view');
  function route() {
    const [tab, arg] = (location.hash.replace('#', '') || 'inicio').split('/');
    document.querySelectorAll('.tabbar a').forEach((a) => {
      const on = a.dataset.tab === (tab === 'bot' ? 'bots' : tab);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    return { tab, arg };
  }
  function render() {
    const { tab, arg } = route();
    const v = view();
    if (tab === 'ajustes') return renderSettings(v);
    if (tab === 'lab') return renderLab(v, arg);
    if (!STATE) return renderEmpty(v);
    if (tab === 'bots') return renderBots(v);
    if (tab === 'bot') return renderBot(v, arg);
    if (tab === 'mercado') return renderMarket(v);
    if (tab === 'diario') return renderJournal(v, arg);
    return renderHome(v);
  }

  function demoBanner() {
    return DEMO ? `<div class="demo-banner"><span>Estás viendo datos de ejemplo.</span><button type="button" data-action="exit-demo">Salir de la demo</button></div>` : '';
  }

  function renderEmpty(v) {
    const { owner, repo } = repoCfg();
    let msg;
    if (LOAD_ERROR === 'sin-repo') msg = 'Indica en Ajustes el usuario y el repositorio de GitHub donde está el motor.';
    else if (LOAD_ERROR === 'sin-estado') msg = `El motor de ${esc(owner)}/${esc(repo)} todavía no ha hecho su primer ciclo. Suele tardar unos 5 minutos desde que se sube el proyecto.`;
    else msg = `No he podido leer los datos: ${esc(LOAD_ERROR || 'error desconocido')}`;
    v.innerHTML = `<div class="empty"><h2>Todo listo para arrancar</h2><p>${msg}</p>
      <button class="btn" type="button" data-action="demo">Ver la demo mientras tanto</button>
      <p><a class="small muted" href="#ajustes">Ir a Ajustes</a></p></div>`;
  }

  // ---------- Inicio ----------
  function renderHome(v) {
    const bots = STATE.bots;
    const capital = bots.reduce((a, b) => a + b.capital, 0);
    const equity = bots.reduce((a, b) => a + liveEquity(b), 0);
    const pnl24 = bots.reduce((a, b) => a + (b.stats?.pnl24h || 0), 0);
    const ret = capital ? (equity / capital - 1) * 100 : 0;
    const { eq, hodl } = combinedHistory(bots);
    const hodlNow = hodl.length ? hodl[hodl.length - 1][1] : capital;
    const hodlRet = capital ? (hodlNow / capital - 1) * 100 : 0;
    const [ent, dec] = eur(equity).split(',');
    const lastTrades = bots.flatMap((b) => b.trades.map((t) => ({ ...t, bot: b }))).sort((a, b) => b.exitTime - a.exitTime).slice(0, 4);
    const winner = ret - hodlRet;

    v.innerHTML = `
      ${demoBanner()}
      <section class="hero" aria-label="Capital total">
        <div class="hero-label">Capital de ${bots.length} ${bots.length === 1 ? 'bot' : 'bots'}, empezaste con ${eur(capital)}</div>
        <div class="hero-value ${firstPaint ? 'reveal' : ''}">${esc(ent)}<span class="cents">,${esc(dec)}</span></div>
        <div class="hero-meta">
          <span class="${cls(equity - capital)}">${signedEur(equity - capital)} (${pct(ret)})</span>
          <span class="${cls(pnl24)}">${signedEur(pnl24)} <span class="muted">en 24 h</span></span>
        </div>
      </section>
      <div id="home-chart"></div>
      <div class="legend"><span><i style="background:var(--accent)"></i>Tus bots</span>${S.showHodl ? '<span><i style="background:var(--muted)"></i>Mantener BTC</span>' : ''}</div>
      ${rangeButtons()}

      <section class="versus" aria-label="Bots frente a mantener Bitcoin">
        <div class="versus-head">
          <strong>${winner >= 0 ? 'Los bots van ganando' : 'BTC va ganando'}</strong>
          <span class="${cls(winner)}">${pct(winner)}</span>
        </div>
        ${versusBar('Tus bots', ret, Math.max(Math.abs(ret), Math.abs(hodlRet)), 'var(--accent)')}
        ${versusBar('Comprar BTC y no tocarlo', hodlRet, Math.max(Math.abs(ret), Math.abs(hodlRet)), 'var(--muted)')}
      </section>

      <h2 class="section-title">Tus bots <a class="small muted" href="#bots">Ver todos</a></h2>
      <div class="rows">${bots.map(botRow).join('')}</div>

      <h2 class="section-title">Últimas operaciones <a class="small muted" href="#diario">Diario</a></h2>
      ${lastTrades.length ? lastTrades.map((t) => tradeItem(t, true)).join('') : '<p class="muted small">Todavía no ha cerrado ninguna operación. Los bots esperan a que las señales sean claras.</p>'}
    `;
    Charts.lineChart($('#home-chart'), [
      { points: downsample(inRange(eq, S.range)), color: accentColor(), width: lw(2), fill: S.chartFill, label: 'Bots' },
      ...(S.showHodl ? [{ points: downsample(inRange(hodl, S.range)), color: '#8d8a82', width: lw(1.2), dash: '3 4', label: 'BTC' }] : []),
    ], { height: 190, baseline: capital, format: eur });
    firstPaint = false;
  }
  let firstPaint = true;

  function versusBar(label, value, max, color) {
    const w = max ? Math.min(50, (Math.abs(value) / max) * 50) : 0;
    const left = value >= 0 ? 50 : 50 - w;
    return `<div class="bar"><div class="bar-label"><span>${esc(label)}</span><span class="${cls(value)}">${pct(value)}</span></div>
      <div class="bar-track"><div style="position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:var(--line)"></div>
      <div class="bar-fill" style="left:${left}%;width:${w}%;background:${color}"></div></div></div>`;
  }

  function rangeButtons() {
    return `<div class="ranges" role="group" aria-label="Periodo">${Object.keys(RANGES)
      .map((r) => `<button type="button" data-range="${r}" aria-pressed="${S.range === r}">${r === 'todo' ? 'Todo' : r}</button>`).join('')}</div>`;
  }

  function botRow(b) {
    const eq = liveEquity(b);
    const ret = (eq / b.capital - 1) * 100;
    const spark = b.equityHistory.slice(-96).map((p) => p[1]);
    return `<a class="row" href="#bot/${encodeURIComponent(b.id)}">
      <div class="row-main"><div class="row-title">${esc(b.name)}</div>
      <div class="row-sub">${b.positions.length ? b.positions.length + (b.positions.length === 1 ? ' posición abierta' : ' posiciones abiertas') : esc(radarText(b) || 'sin posiciones')}</div></div>
      <div class="row-end" style="display:flex;gap:12px;align-items:center">${Charts.sparkline(spark, ret >= 0 ? 'var(--up)' : 'var(--down)')}
      <div><div>${eur(eq)}</div><div class="row-sub ${cls(ret)}">${pct(ret)}</div></div></div></a>`;
  }

  function tradeItem(t, withBot = false) {
    return `<details class="trade">
      <summary style="list-style:none;cursor:pointer">
        <div class="trade-top"><b>${esc(t.coin)} <span class="pill sell">Venta</span></b><b class="${cls(t.pnl)}">${signedEur(t.pnl)}</b></div>
        <div class="trade-top small muted"><span>${withBot ? esc(t.bot.name) + ', ' : ''}${when(t.exitTime)}</span><span class="${cls(t.pnl)}">${pct(t.pnlPct)}</span></div>
      </summary>
      <div class="trade-why">
        <p><span class="tag">Por qué compró:</span> ${esc(t.reasonIn)}</p>
        <p><span class="tag">Por qué vendió:</span> ${esc(t.reasonOut)}</p>
        <p>Entrada ${price(t.entryPrice)}, salida ${price(t.exitPrice)}, invertido ${eur(t.cost)}, comisiones ${eur(t.fees)}, duración ${durationText(t.exitTime - t.entryTime)}.</p>
      </div></details>`;
  }
  function durationText(s) {
    const h = s / 3600;
    return h < 1 ? `${Math.round(s / 60)} min` : h < 48 ? `${h.toFixed(1).replace('.', ',')} h` : `${(h / 24).toFixed(1).replace('.', ',')} días`;
  }

  // ---------- Bots ----------
  function renderBots(v) {
    const ranked = [...STATE.bots].map((b) => ({ b, ret: (liveEquity(b) / b.capital - 1) * 100 })).sort((a, c) => c.ret - a.ret);
    v.innerHTML = `${demoBanner()}
      <h1 class="title">Bots</h1>
      <p class="muted small">Cada bot es un simulador independiente con su propio dinero, estrategia, riesgo y aprendizaje. Corren todos a la vez, 24 horas al día.</p>
      <h2 class="section-title">Ranking <small>por rentabilidad</small></h2>
      <ol class="rows ranking">${ranked.map(({ b, ret }, i) => `<li>${rankRow(b, ret, i + 1)}</li>`).join('')}</ol>
      <button class="btn block" type="button" data-action="new-bot" style="margin-top:20px">Crear un bot nuevo</button>
      ${S.token || DEMO ? '' : '<p class="muted small" style="text-align:center">Para crear o editar bots desde el móvil, conecta GitHub en Ajustes.</p>'}`;
  }

  function rankRow(b, ret, pos) {
    const st = b.stats || {};
    return `<a class="row rank-row" href="#bot/${encodeURIComponent(b.id)}">
      <span class="rank rank-${pos}" aria-label="Puesto ${pos}">${pos}</span>
      <div class="row-main"><div class="row-title">${esc(b.name)}</div>
      <div class="row-sub">${esc(RISKS[b.risk] || b.risk)}, ${st.trades ?? 0} operaciones, caída máx. ${(st.maxDrawdownPct || 0).toFixed(1).replace('.', ',')} %</div></div>
      <div class="row-end"><div>${eur(liveEquity(b))}</div><div class="row-sub ${cls(ret)}">${pct(ret)}</div></div></a>`;
  }

  function templatePicker() {
    openSheet(`<h2 id="sheet-title">Nuevo bot</h2>
      <p class="muted small">Elige una plantilla y ajusta lo que quieras antes de crearlo.</p>
      <div class="rows">${TEMPLATES.map((t, i) => `<button class="row" type="button" data-action="use-template" data-i="${i}" style="width:100%;background:none;border-left:0;border-right:0;border-top:0;text-align:left">
        <div class="row-main"><div class="row-title">${esc(t.name)}</div><div class="row-sub" style="white-space:normal">${esc(t.desc)}</div></div>
        <div class="row-end row-sub">${esc(RISKS[t.risk])}</div></button>`).join('')}
        <button class="row" type="button" data-action="use-template" data-i="-1" style="width:100%;background:none;border-left:0;border-right:0;border-top:0;text-align:left">
        <div class="row-main"><div class="row-title">Desde cero</div><div class="row-sub">Configúralo todo tú.</div></div></button></div>`);
  }

  function renderBot(v, id) {
    const b = STATE.bots.find((x) => x.id === decodeURIComponent(id || ''));
    if (!b) { location.hash = '#bots'; return; }
    const st = b.stats || {};
    const eq = liveEquity(b);
    const ret = (eq / b.capital - 1) * 100;
    const trades = [...b.trades].reverse();
    v.innerHTML = `${demoBanner()}
      <button class="back" type="button" data-action="back">Volver a bots</button>
      <section class="hero">
        <div class="hero-label">${esc(b.name)}: ${esc(STRATS[b.strategy])}, riesgo ${esc(RISKS[b.risk]?.toLowerCase() || b.risk)}</div>
        <div class="hero-value" style="font-size:clamp(46px,14vw,62px)">${eur(eq)}</div>
        <div class="hero-meta"><span class="${cls(ret)}">${signedEur(eq - b.capital)} (${pct(ret)})</span><span class="muted">empezó con ${eur(b.capital)} ${ago(b.createdAt)}</span></div>
      </section>
      <div id="bot-chart"></div>
      <div class="legend"><span><i style="background:var(--accent)"></i>${esc(b.name)}</span>${S.showHodl ? `<span><i style="background:var(--muted)"></i>Mantener BTC (${pct(st.hodlPct || 0)})</span>` : ''}</div>
      ${rangeButtons()}

      <h2 class="section-title">Estadísticas</h2>
      <div class="stats">
        ${stat('Operaciones cerradas', st.trades ?? 0)}
        ${stat('Acierto', st.winRate == null ? '—' : `${st.winRate.toFixed(0)} %`)}
        ${stat('Beneficio 24 h', signedEur(st.pnl24h || 0), cls(st.pnl24h))}
        ${stat('Beneficio 7 días', signedEur(st.pnl7d || 0), cls(st.pnl7d))}
        ${stat('Beneficio 30 días', signedEur(st.pnl30d || 0), cls(st.pnl30d))}
        ${stat('Contra mantener BTC', pct(st.vsHodlPct || 0), cls(st.vsHodlPct))}
        ${stat('Mayor caída', `−${(st.maxDrawdownPct || 0).toFixed(1).replace('.', ',')} %`)}
        ${stat('Factor de beneficio', st.profitFactor == null ? '—' : st.profitFactor.toFixed(2).replace('.', ','))}
        ${stat('Ganancia media', signedEur(st.avgWin || 0), 'up')}
        ${stat('Pérdida media', signedEur(st.avgLoss || 0), 'down')}
        ${stat('Mejor operación', st.best == null ? '—' : pct(st.best), 'up')}
        ${stat('Peor operación', st.worst == null ? '—' : pct(st.worst), 'down')}
        ${stat('Duración media', st.avgHoldHours == null ? '—' : durationText(st.avgHoldHours * 3600))}
        ${stat('Comisiones pagadas', eur(st.fees || 0))}
      </div>

      <h2 class="section-title">Radar <small>decide cada ${(b.timeframe || 900) / 60} min</small></h2>
      ${radarBlock(b)}

      <h2 class="section-title">Posiciones abiertas <small>${eur(b.cash)} en efectivo</small></h2>
      ${b.positions.length ? b.positions.map((p) => positionItem(b, p)).join('') : '<p class="muted small">Sin posiciones ahora mismo. Compra cuando la puntuación supera su umbral.</p>'}

      <h2 class="section-title">Lo que ha aprendido <small>umbral ${b.threshold.toFixed(2)}</small></h2>
      ${weightsBlock(b)}

      <h2 class="section-title">Operaciones <small>${trades.length}</small></h2>
      ${trades.length ? trades.slice(0, 60).map((t) => tradeItem(t)).join('') : '<p class="muted small">Aún no ha cerrado operaciones.</p>'}

      <div class="btn-row"><button class="btn ghost" type="button" data-action="edit-bot" data-id="${esc(b.id)}">Editar bot</button></div>`;
    Charts.lineChart($('#bot-chart'), [
      { points: downsample(inRange(b.equityHistory.map((p) => [p[0], p[1]]), S.range)), color: accentColor(), width: lw(2), fill: S.chartFill, label: 'Bot' },
      ...(S.showHodl ? [{ points: downsample(inRange(b.equityHistory.map((p) => [p[0], p[2]]), S.range)), color: '#8d8a82', width: lw(1.2), dash: '3 4', label: 'BTC' }] : []),
    ], { height: 180, baseline: b.capital, format: eur });
  }
  const stat = (k, v, c = '') => `<div class="stat"><div class="k">${esc(k)}</div><div class="v ${c}">${esc(v)}</div></div>`;

  function positionItem(b, p) {
    const lp = livePrice(p.coin);
    const pnl = p.qty * (lp ?? p.entry) * (1 - FEE) - p.cost;
    return `<details class="trade" open>
      <summary style="list-style:none;cursor:pointer">
        <div class="trade-top"><b>${esc(p.coin)} <span class="pill buy">Abierta</span></b><b data-live-pos="${esc(b.id)}:${esc(p.coin)}" class="${cls(pnl)}">${signedEur(pnl)} (${pct((pnl / p.cost) * 100)})</b></div>
        <div class="levels"><span>Entrada ${price(p.entry)}</span><span>Ahora <span data-live-price="${esc(p.coin)}">${price(lp)}</span></span></div>
        <div class="levels"><span class="down">Stop ${price(p.stop)}</span><span class="up">Objetivo ${price(p.tp)}</span><span>${eur(p.cost)}</span></div>
      </summary>
      <div class="trade-why"><p><span class="tag">Por qué compró:</span> ${esc(p.reason)}</p><p>Abierta ${ago(p.entryTime)}.</p></div></details>`;
  }

  function weightsBlock(b) {
    const entries = Object.entries(b.weights).sort((a, c) => c[1] - a[1]);
    const max = Math.max(...entries.map((e) => e[1]));
    const trust = Object.entries(b.coinTrust || {}).sort((a, c) => c[1] - a[1]);
    return `<div class="weights">${entries.map(([k, w]) => `<div class="weight-row"><span>${esc(SIGNAL_NAMES[k] || k)}</span>
      <div class="bar-track"><div class="bar-fill" style="left:0;width:${(w / max) * 100}%"></div></div><span>${Math.round(w * 100)} %</span></div>`).join('')}</div>
      ${trust.length ? `<p class="muted small" style="margin-top:14px">Confianza por moneda: ${trust.map(([c, v]) => `<span class="${v > 1 ? 'up' : v < 1 ? 'down' : ''}">${esc(c)} ${v.toFixed(2)}</span>`).join(', ')}</p>` : ''}`;
  }

  // ---------- Mercado ----------
  function renderMarket(v) {
    const m = STATE.market || {};
    const syms = Object.keys(m);
    v.innerHTML = `${demoBanner()}
      <h1 class="title">Mercado</h1>
      <p class="muted small">Las 10 criptos que vigilan los bots. Los precios se actualizan en directo.</p>
      <div class="rows">${syms.map((s) => {
        const d = m[s];
        const ch = d.change24h;
        return `<button class="row three" type="button" data-action="coin" data-sym="${esc(s)}" style="width:100%;background:none;border-left:0;border-right:0;border-top:0;text-align:left">
          <span class="coin-mark">${esc(s)}</span>
          <div class="row-main"><div class="row-title">${esc(d.name)}</div><div class="row-sub">RSI ${d.rsi ? d.rsi.toFixed(0) : '—'}</div></div>
          <div class="row-end" style="display:flex;gap:12px;align-items:center">${Charts.sparkline(d.spark.filter((_, i) => i % 2 === 0), ch >= 0 ? 'var(--up)' : 'var(--down)')}
          <div><div data-live-price="${esc(s)}">${price(livePrice(s))}</div><div class="row-sub ${cls(ch)}" data-live-chg="${esc(s)}">${pct(ch)}</div></div></div>
        </button>`;
      }).join('')}</div>
      <p class="muted small" style="margin-top:14px">Fuente: Kraken${Object.values(STATE.sources || {}).includes('coinbase') ? ' y Coinbase' : ''}. Velas de 15 minutos.</p>`;
  }

  function openCoin(sym) {
    const d = STATE.market[sym];
    const step = STATE.candleSeconds || 900;
    const pts = d.spark.map((c, i) => [d.t - (d.spark.length - 1 - i) * step, c]);
    const lp = livePrice(sym);
    if (lp != null && LIVE[sym]) pts.push([LIVE[sym].t, lp]);
    const holders = STATE.bots.filter((b) => b.positions.some((p) => p.coin === sym)).map((b) => b.name);
    openSheet(`<h2 id="sheet-title">${esc(d.name)}</h2>
      <div class="hero-value" style="font-size:44px" data-live-price="${esc(sym)}">${price(lp)}</div>
      <div class="hero-meta"><span class="${cls(d.change24h)}">${pct(d.change24h)} en 24 h</span></div>
      <div id="coin-chart"></div>
      <div class="stats" style="margin-top:18px">
        ${stat('Máximo 24 h', price(d.high24h))}${stat('Mínimo 24 h', price(d.low24h))}
        ${stat('RSI (14)', d.rsi ? d.rsi.toFixed(0) : '—')}${stat('Bots dentro', holders.length ? holders.join(', ') : 'Ninguno')}
      </div>`);
    Charts.lineChart($('#coin-chart'), [{ points: pts, color: d.change24h >= 0 ? upColor() : downColor(), width: lw(1.8), fill: S.chartFill }], { height: 170, format: price });
  }

  // ---------- Diario ----------
  function renderJournal(v, sub) {
    const mode = sub === 'aprendizaje' ? 'aprendizaje' : 'operaciones';
    const trades = STATE.bots.flatMap((b) => b.trades.map((t) => ({ ...t, bot: b }))).sort((a, b) => b.exitTime - a.exitTime);
    const journal = STATE.bots.flatMap((b) => b.journal.map((j) => ({ ...j, bot: b }))).sort((a, b) => b.t - a.t);
    v.innerHTML = `${demoBanner()}
      <h1 class="title">Diario</h1>
      <div class="seg" role="group" aria-label="Vista del diario">
        <button type="button" data-goto="#diario" aria-pressed="${mode === 'operaciones'}">Operaciones</button>
        <button type="button" data-goto="#diario/aprendizaje" aria-pressed="${mode === 'aprendizaje'}">Aprendizaje</button>
      </div>
      ${mode === 'operaciones'
        ? `<p class="muted small">Toca una operación para ver por qué compró y por qué vendió.</p>${trades.slice(0, 120).map((t) => tradeItem(t, true)).join('') || '<p class="muted">Sin operaciones todavía.</p>'}`
        : `<p class="muted small">Cada vez que cierra una operación, el bot ajusta cuánto se fía de cada señal y de cada moneda.</p>
           ${journal.slice(0, 150).map((j) => `<div class="entry"><time datetime="${new Date(j.t * 1000).toISOString()}">${hhmm(j.t)}<br>${new Date(j.t * 1000).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</time>
           <div><span class="who">${esc(j.bot.name)}</span> ${esc(j.text)}</div></div>`).join('')}`}`;
  }

  // ---------- Laboratorio ----------
  // Cientos de bots probados con años de velas diarias (rama "lab", se actualiza una vez al día).
  let LAB = null, LAB_DETAIL = null, LAB_ERR = null, labFetchedAt = 0, labTriedAt = 0, labLoading = false, detailLoading = false, detailTriedAt = 0;
  const VERDICTS = {
    candidato: { t: 'Candidato', c: 'cand', d: 'Gana dinero y gana a comprar y mantener en entrenamiento y en prueba, con suficientes operaciones, y supera el listón de la suerte.' },
    'en-duda': { t: 'En duda', c: 'duda', d: 'Era candidato, pero en directo va por detrás de comprar y mantener.' },
    prometedor: { t: 'Prometedor', c: 'prom', d: 'Gana al mercado en la prueba, pero falla en algo más: pierde dinero aunque pierda menos que el mercado, falla en el entrenamiento o no supera el listón de la suerte.' },
    defensivo: { t: 'Defensivo', c: 'def', d: 'Gana menos que comprar y mantener, pero con ganancias y menos de la mitad de caída. Útil si lo que buscas es sufrir menos.' },
    descartado: { t: 'Descartado', c: '', d: 'En la prueba no gana a comprar y mantener.' },
    'sin-datos': { t: 'Sin datos', c: '', d: 'No hay datos suficientes para el periodo de prueba.' },
  };
  const PERIODS = { test: 'Prueba', live: 'Directo', train: 'Entrenamiento' };
  const LAB_SIGNAL_NAMES = { tendencia: 'Tendencia (EMA 20/50 días)', momentum: 'Momentum (16 días)', rebote: 'Rebote (RSI)', ruptura: 'Ruptura (máx. 20 días)', volumen: 'Volumen' };
  const STRAT_DESC = {
    adaptativo: 'Combina las 5 señales y va ajustando sola cuánto se fía de cada una según le va.',
    tendencia: 'Se sube a lo que ya está subiendo (medias y momentum) y se baja cuando gira.',
    rebote: 'Compra caídas exageradas (RSI bajo) esperando el rebote.',
    ruptura: 'Compra cuando el precio rompe el máximo de las últimas semanas con volumen.',
  };
  const pp = (v) => `${signed(v, 1)} pp`;
  const dateTxt = (t) => new Date(t * 1000).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  const num = (v) => (v == null ? '—' : Math.round(v).toLocaleString('es-ES'));
  const labPill = (v) => `<span class="pill ${VERDICTS[v]?.c || ''}">${esc(VERDICTS[v]?.t || v)}</span>`;

  async function loadLab(force = false) {
    if (labLoading || (!force && LAB && Date.now() - labFetchedAt < 10 * 60 * 1000)) return;
    if (!force && Date.now() - labTriedAt < 30 * 1000) return; // evita reintentos en bucle si hay un error
    const { owner, repo } = repoCfg();
    if (!owner || !repo) { LAB_ERR = 'sin-repo'; return; }
    labLoading = true;
    labTriedAt = Date.now();
    try {
      const data = await gh().getLab('lab.json');
      if (!data) LAB_ERR = 'sin-lab';
      else {
        if (!LAB || LAB.generatedAt !== data.generatedAt) LAB_DETAIL = null;
        LAB = data; LAB_ERR = null;
      }
      labFetchedAt = Date.now();
    } catch (e) { LAB_ERR = e.message; }
    labLoading = false;
    if (route().tab === 'lab') render();
  }
  async function loadLabDetail() {
    if (LAB_DETAIL || detailLoading || Date.now() - detailTriedAt < 30 * 1000) return;
    detailLoading = true;
    detailTriedAt = Date.now();
    try { LAB_DETAIL = await gh().getLab('lab-detail.json'); } catch (e) { toast('No se pudieron cargar los detalles', e.message); }
    detailLoading = false;
    if (route().tab === 'lab') render();
  }

  function renderLab(v, arg) {
    loadLab();
    if (!LAB) {
      let msg = 'Cargando el laboratorio…';
      if (LAB_ERR === 'sin-repo') msg = 'Indica en Ajustes tu usuario y repositorio de GitHub.';
      else if (LAB_ERR === 'sin-lab') msg = 'El laboratorio todavía no ha terminado su primera ejecución. Se actualiza una vez al día (tarda un par de minutos).';
      else if (LAB_ERR) msg = `No he podido leer el laboratorio: ${esc(LAB_ERR)}`;
      v.innerHTML = `<h1 class="title">Laboratorio</h1><div class="empty"><p>${msg}</p>${LAB_ERR ? '<button class="btn" type="button" data-action="lab-reload">Reintentar</button>' : ''}</div>`;
      return;
    }
    if (arg === 'conclusiones') return renderLabSummary(v);
    if (arg) return renderLabBot(v, decodeURIComponent(arg));
    const s = LAB.summary;
    const per = PERIODS[S.labPer] ? S.labPer : 'test';
    const clsF = S.labCls || 'todo';
    const kindF = S.labKind || 'todo';
    const verF = S.labVer || 'todo';
    let list = LAB.bots.filter((b) => (clsF === 'todo' || b.cls === clsF) && (kindF === 'todo' || b.kind === kindF)
      && (verF === 'todo' || (verF === 'buenos' ? ['candidato', 'prometedor', 'defensivo', 'en-duda'].includes(b.verdict) : b.verdict === verF)));
    list = list.sort((a, c) => (c.periods[per]?.excess ?? -1e9) - (a.periods[per]?.excess ?? -1e9));
    const shown = list.slice(0, S.labShow || 50);
    const liveDays = Math.max(0, Math.round((LAB.generatedAt - LAB.liveStart) / 86400));
    const chip = (key, val, label) => `<button class="chip" type="button" data-lab-set="${key}" data-val="${esc(val)}" aria-pressed="${(S[key] || (key === 'labPer' ? 'test' : 'todo')) === val}">${esc(label)}</button>`;
    v.innerHTML = `
      <h1 class="title">Laboratorio</h1>
      <p class="muted small">${s.bots} bots probados con hasta 5 años de velas diarias de ${LAB.assets.length} mercados. Actualizado ${ago(LAB.generatedAt)}. En directo desde el ${dateTxt(LAB.liveStart)} (${liveDays} ${liveDays === 1 ? 'día' : 'días'}).</p>
      <div class="stats" style="margin-top:14px">
        ${stat('Candidatos', s.candidates, s.candidates ? 'up' : '')}
        ${stat('Prometedores', s.promising)}
        ${stat('Ganan al mercado en prueba', `${s.beatTest} %`)}
        ${stat('Defensivos', s.defensive)}
      </div>
      <details class="note" style="margin-top:14px"><summary><b>Cómo leer el laboratorio</b></summary>
        <p>Cada bot empieza con 1.000 y se compara con <b>comprar y mantener</b> lo mismo. <b>Entrenamiento</b> es el pasado lejano, <b>prueba</b> los 2 años antes de arrancar y <b>directo</b> lo que pase desde el ${dateTxt(LAB.liveStart)}: eso nadie lo ha podido ver de antemano y es lo que más vale.</p>
        <p>Con tantos bots, alguno gana por suerte. Por eso el laboratorio también hace operar <b>bots al azar</b>: un bot solo es candidato si gana más que el 90 % de ellos.</p></details>
      <div class="seg" role="group" aria-label="Vista" style="margin-top:16px">
        <button type="button" data-goto="#lab" aria-pressed="true">Ranking</button>
        <button type="button" data-goto="#lab/conclusiones" aria-pressed="false">Conclusiones</button>
      </div>
      <div class="chips scroll" style="margin-top:14px">${chip('labCls', 'todo', 'Todo')}${Object.entries(LAB.classes).map(([k, l]) => chip('labCls', k, l)).join('')}</div>
      <div class="chips scroll" style="margin-top:8px">${chip('labKind', 'todo', 'Todos los tipos')}${chip('labKind', 'senales', 'IA y señales')}${chip('labKind', 'reglas', 'Reglas clásicas')}</div>
      <div class="chips scroll" style="margin-top:8px">${chip('labVer', 'todo', 'Cualquier resultado')}${chip('labVer', 'buenos', 'Los que destacan')}${chip('labVer', 'candidato', 'Candidatos')}</div>
      <div class="chips scroll" style="margin-top:8px"><span class="small muted" style="align-self:center;white-space:nowrap;flex:none">Ordenar por</span>${Object.entries(PERIODS).map(([k, l]) => chip('labPer', k, l)).join('')}</div>
      <h2 class="section-title">${list.length} bots <small>${esc(PERIODS[per].toLowerCase())}: bot frente a comprar y mantener</small></h2>
      ${per === 'live' && liveDays < 30 ? '<p class="muted small">El directo necesita al menos 30 días para mostrar resultados.</p>' : ''}
      <ol class="rows ranking">${shown.map((b, i) => `<li>${labRow(b, per, i + 1)}</li>`).join('') || '<p class="muted">Ningún bot con estos filtros.</p>'}</ol>
      ${list.length > shown.length ? '<button class="btn ghost block" type="button" data-action="lab-more" style="margin-top:14px">Ver más</button>' : ''}
      <p class="muted small" style="margin-top:18px">Simulación con datos pasados: no garantiza resultados futuros.</p>`;
  }

  function labRow(b, per, pos) {
    const p = b.periods[per];
    return `<a class="row rank-row" href="#lab/${encodeURIComponent(b.id)}">
      <span class="rank rank-${pos}" aria-label="Puesto ${pos}">${pos}</span>
      <div class="row-main"><div class="row-title">${esc(b.name)}</div>
      <div class="row-sub">${labPill(b.verdict)} ${p ? `${p.trades} ops · caída ${p.dd.toFixed(0)} %` : 'sin datos'}</div></div>
      <div class="row-end">${p ? `<div class="${cls(p.ret)}">${pct(p.ret, 1)}</div><div class="row-sub">mercado ${pct(p.bench, 1)}</div>` : '—'}</div></a>`;
  }

  function labCurve(c) { return c ? c.v.map((val, i) => [c.t0 + i * c.dt, val]) : []; }

  function renderLabBot(v, id) {
    const b = LAB.bots.find((x) => x.id === id);
    if (!b) { location.hash = '#lab'; return; }
    loadLabDetail();
    const d = LAB_DETAIL?.bots?.[id];
    const benchName = LAB.bench[b.benchKey]?.name || 'comprar y mantener';
    const assetNames = b.syms.map((s) => LAB.assets.find((a) => a.sym === s)?.name || s).join(', ');
    const how = b.kind === 'reglas' ? LAB.rules[b.strategy]?.desc : `${STRAT_DESC[b.strategy] || ''} Riesgo ${esc((RISKS[b.risk] || '').toLowerCase())}.${b.scope === 'grupo' ? ' Elige en cada momento entre todos los activos del grupo.' : ''}`;
    const P = b.periods;
    const cell = (per, f) => `<td>${P[per] ? f(P[per]) : '—'}</td>`;
    const row = (label, f) => `<tr><th>${label}</th>${['train', 'test', 'live'].map((per) => cell(per, f)).join('')}</tr>`;
    const t = P.test;
    v.innerHTML = `
      <button class="back" type="button" data-goto="#lab">Volver al laboratorio</button>
      <section class="hero">
        <div class="hero-label">${esc(b.kind === 'reglas' ? LAB.rules[b.strategy]?.label : STRATS[b.strategy])}${b.risk ? `, riesgo ${esc((RISKS[b.risk] || '').toLowerCase())}` : ''}</div>
        <div class="hero-value" style="font-size:clamp(34px,10vw,46px)">${esc(b.name)}</div>
        <div class="hero-meta">${labPill(b.verdict)}${t ? `<span class="${cls(t.excess)}">${pp(t.excess)} frente al mercado en la prueba</span>` : ''}</div>
      </section>
      <p class="muted small">${esc(VERDICTS[b.verdict]?.d || '')}</p>
      <div id="lab-chart">${d ? '' : '<p class="muted small" style="padding:30px 0;text-align:center">Cargando la gráfica…</p>'}</div>
      <div class="legend"><span><i style="background:var(--accent)"></i>Bot</span><span><i style="background:var(--muted)"></i>Comprar y mantener</span></div>
      <p class="muted small">Empieza con 1.000 el ${d ? dateTxt(d.curve.t0) : '…'}. La prueba empieza el ${dateTxt(LAB.testStart)} y el directo el ${dateTxt(LAB.liveStart)}.</p>

      <h2 class="section-title">Resultados por periodo</h2>
      <div class="table-wrap"><table class="lab-table">
        <thead><tr><th></th><th>Entreno</th><th>Prueba</th><th>Directo</th></tr></thead>
        <tbody>
          ${row('Bot', (p) => `<span class="${cls(p.ret)}">${pct(p.ret, 1)}</span>`)}
          ${row('Mantener', (p) => pct(p.bench, 1))}
          ${row('Diferencia', (p) => `<b class="${cls(p.excess)}">${pp(p.excess)}</b>`)}
          ${row('Operaciones', (p) => p.trades)}
          ${row('Acierto', (p) => (p.winRate == null ? '—' : `${p.winRate} %`))}
          ${row('Caída bot', (p) => `−${p.dd.toFixed(1).replace('.', ',')} %`)}
          ${row('Caída mantener', (p) => `−${p.benchDd.toFixed(1).replace('.', ',')} %`)}
          ${row('Días', (p) => p.days)}
        </tbody></table></div>
      <p class="muted small">"Mantener" es comprar al principio y no tocar nada. "Caída" es la peor bajada desde un máximo. "pp" son puntos de diferencia.</p>

      <h2 class="section-title">Listón de la suerte</h2>
      <p class="small">${b.luck == null ? 'Sin datos de bots al azar para este mercado.' : `En este mercado, el 10 % de los bots que operan <b>al azar</b> sacan más de <b>${pp(b.luck)}</b> al mercado en la prueba. ${t ? `Este bot: <b class="${cls(t.excess - b.luck)}">${pp(t.excess)}</b>, ${t.excess > b.luck ? 'por encima del listón' : 'por debajo: su resultado podría ser suerte'}.` : ''}`}</p>

      <h2 class="section-title">Cómo opera</h2>
      <p class="small">${esc(how)}</p>
      <p class="muted small">Opera en: ${esc(assetNames)}. Se compara con: ${esc(benchName)}. Costes: ${esc(LAB.costs[b.cls] || '')}.</p>
      ${d?.weights ? `<h2 class="section-title">Lo que ha aprendido <small>umbral ${d.threshold.toFixed(2)} (empezó en ${d.baseThreshold.toFixed(2)})</small></h2>${labWeights(d)}` : ''}
      ${d?.open?.length ? `<h2 class="section-title">Dentro ahora</h2><p class="small">${d.open.map((o) => `${esc(o.coin)} desde el ${dateTxt(o.entryTime)} a ${num2(o.entry)}`).join('<br>')}</p>` : ''}
      <h2 class="section-title">Últimas operaciones <small>${b.totalTrades} en total</small></h2>
      ${d ? (d.trades.length ? d.trades.map(labTrade).join('') : '<p class="muted small">No ha cerrado operaciones.</p>') : '<p class="muted small">Cargando…</p>'}`;
    if (d) {
      Charts.lineChart($('#lab-chart'), [
        { points: labCurve(d.curve), color: accentColor(), width: lw(2), fill: S.chartFill, label: 'Bot' },
        { points: labCurve(LAB_DETAIL.bench[b.benchKey]), color: '#8d8a82', width: lw(1.2), dash: '3 4', label: 'Mercado' },
      ], { height: 190, baseline: 1000, format: num });
    }
  }
  const num2 = (v) => (v == null ? '—' : v.toLocaleString('es-ES', { maximumSignificantDigits: 6 }));

  function labWeights(d) {
    const entries = Object.entries(d.weights).sort((a, c) => c[1] - a[1]);
    const max = Math.max(...entries.map((e) => e[1]));
    const trust = Object.entries(d.coinTrust || {}).sort((a, c) => c[1] - a[1]);
    return `<div class="weights">${entries.map(([k, w]) => `<div class="weight-row"><span>${esc(LAB_SIGNAL_NAMES[k] || k)}</span>
      <div class="bar-track"><div class="bar-fill" style="left:0;width:${(w / max) * 100}%"></div></div><span>${Math.round(w * 100)} %</span></div>`).join('')}</div>
      ${trust.length > 1 ? `<p class="muted small" style="margin-top:14px">Confianza por activo: ${trust.map(([c, val]) => `<span class="${val > 1 ? 'up' : val < 1 ? 'down' : ''}">${esc(c)} ${val.toFixed(2)}</span>`).join(', ')}</p>` : ''}`;
  }

  function labTrade(t) {
    return `<details class="trade">
      <summary style="list-style:none;cursor:pointer">
        <div class="trade-top"><b>${esc(t.coin)} <span class="pill sell">Venta</span></b><b class="${cls(t.pnlPct)}">${pct(t.pnlPct)}</b></div>
        <div class="trade-top small muted"><span>${dateTxt(t.entryTime)} → ${dateTxt(t.exitTime)}</span><span>${durationText(t.exitTime - t.entryTime)}</span></div>
      </summary>
      <div class="trade-why">
        <p><span class="tag">Por qué compró:</span> ${esc(t.reasonIn)}</p>
        <p><span class="tag">Por qué vendió:</span> ${esc(t.reasonOut)}</p>
        <p>Entrada ${num2(t.entryPrice)}, salida ${num2(t.exitPrice)} (en la moneda del mercado).</p>
      </div></details>`;
  }

  function renderLabSummary(v) {
    const s = LAB.summary;
    const link = (id) => { const b = LAB.bots.find((x) => x.id === id); return b ? `<a href="#lab/${encodeURIComponent(id)}">${esc(b.name)}</a>` : '—'; };
    const best = LAB.bots.filter((b) => ['candidato', 'en-duda'].includes(b.verdict)).sort((a, c) => c.periods.test.excess - a.periods.test.excess).slice(0, 5);
    v.innerHTML = `
      <h1 class="title">Laboratorio</h1>
      <div class="seg" role="group" aria-label="Vista" style="margin-top:6px">
        <button type="button" data-goto="#lab" aria-pressed="false">Ranking</button>
        <button type="button" data-goto="#lab/conclusiones" aria-pressed="true">Conclusiones</button>
      </div>
      <div class="note" style="margin-top:16px">
        De ${s.tested} bots con periodo de prueba, <b>${s.beatTest} %</b> ganaron a comprar y mantener. Solo <b>${s.candidates}</b> ${s.candidates === 1 ? 'pasa' : 'pasan'} todos los filtros (entrenamiento, prueba, operaciones suficientes y listón de la suerte).
        ${s.randomBeat != null ? ` Un bot al azar típico queda a ${pp(s.randomBeat)} del mercado.` : ''}
        Recuerda: lo que más vale es el <b>directo</b>, y necesita meses.
      </div>
      ${best.length ? `<h2 class="section-title">Mejores candidatos</h2><div class="rows">${best.map((b, i) => labRow(b, 'test', i + 1)).join('')}</div>` : ''}
      <h2 class="section-title">Por mercado <small>periodo de prueba</small></h2>
      <div class="rows">${s.byClass.map((c) => `<div class="row"><div class="row-main"><div class="row-title">${esc(c.label)}</div>
        <div class="row-sub" style="white-space:normal">${c.beat} % de ${c.bots} bots ganan al mercado · ${c.candidates} candidatos · mejor: ${link(c.best)}</div></div>
        <div class="row-end"><div class="${cls(c.avgExcess)}">${pp(c.avgExcess ?? 0)}</div><div class="row-sub">mantener ${pct(c.holdRet ?? 0, 0)}</div></div></div>`).join('')}</div>
      <p class="muted small">"pp" son puntos de diferencia con comprar y mantener (de media).</p>
      <h2 class="section-title">Por estrategia</h2>
      <div class="rows">${s.byStrategy.map((x) => `<div class="row"><div class="row-main"><div class="row-title">${esc(x.label)}</div>
        <div class="row-sub" style="white-space:normal">${x.beat} % de ${x.bots} bots ganan · ${x.avgTrades ?? 0} ops de media · mejor: ${link(x.best)}</div></div>
        <div class="row-end ${cls(x.avgExcess)}">${pp(x.avgExcess ?? 0)}</div></div>`).join('')}</div>
      <h2 class="section-title">Por riesgo <small>bots de grupo</small></h2>
      <div class="rows">${s.byRisk.map((x) => `<div class="row"><div class="row-main"><div class="row-title">${esc(x.label)}</div>
        <div class="row-sub">${x.beat} % ganan · ${x.avgTrades ?? 0} ops de media</div></div><div class="row-end ${cls(x.avgExcess)}">${pp(x.avgExcess ?? 0)}</div></div>`).join('')}</div>
      <h2 class="section-title">Datos</h2>
      <p class="muted small">${LAB.assets.map((a) => `${esc(a.sym)} (${esc(a.source)}, desde ${new Date(a.from * 1000).getFullYear()})`).join(', ')}.
      ${Object.keys(LAB.errors || {}).length ? `<br>Sin datos hoy: ${esc(Object.keys(LAB.errors).join(', '))}.` : ''}</p>
      ${S.token ? '<button class="btn ghost block" type="button" data-action="lab-run" style="margin-top:14px">Volver a ejecutar el laboratorio ahora</button>' : ''}
      <p class="muted small" style="margin-top:18px">Simulación con datos pasados: no garantiza resultados futuros.</p>`;
  }

  // ---------- Ajustes ----------
  function renderSettings(v) {
    const { owner, repo } = repoCfg();
    const notif = STATE?.__notifPrefs;
    v.innerHTML = `
      <h1 class="title">Ajustes</h1>

      <section class="group"><h2>Color principal</h2>
        <div class="swatches with-labels" role="group" aria-label="Color principal">${Object.entries(ACCENTS).map(([k, a]) =>
          `<button class="swatch" type="button" style="--c:${a.c}" data-accent="${k}" aria-pressed="${!S.customAccent && S.accent === k}" aria-label="${a.name}"><span>${a.name}</span></button>`).join('')}
          ${colorSwatch('customAccent', S.customAccent, 'Libre')}</div>
      </section>
      <section class="group"><h2>Fondo</h2>
        <div class="seg" role="group" aria-label="Fondo">${Object.entries(BGS).map(([k, b]) => `<button type="button" data-set-bg="${k}" aria-pressed="${!S.customBg && S.bg === k}">${b.name}</button>`).join('')}</div>
        <div class="setting"><div><b>Fondo libre</b><p>Cualquier color oscuro que quieras.</p></div>${colorInput('customBg', S.customBg || bgColor())}</div>
      </section>
      <section class="group"><h2>Subidas y bajadas</h2>
        <div class="seg" role="group" aria-label="Colores de subidas y bajadas">${Object.entries(UPDOWN).map(([k, u]) => `<button type="button" data-pref="updown" data-val="${k}" aria-pressed="${!S.customUp && !S.customDown && S.updown === k}">${u.name}</button>`).join('')}</div>
        <div class="setting"><div><b>Color de subida</b><p class="up">${pct(2.35)}</p></div>${colorInput('customUp', upColor())}</div>
        <div class="setting"><div><b>Color de bajada</b><p class="down">${pct(-1.8)}</p></div>${colorInput('customDown', downColor())}</div>
      </section>
      <section class="group"><h2>Tipografía de los números</h2>
        <div class="seg" role="group" aria-label="Tipografía"><button type="button" data-set-font="clasica" aria-pressed="${S.font === 'clasica'}">Clásica</button><button type="button" data-set-font="moderna" aria-pressed="${S.font === 'moderna'}">Moderna</button></div>
      </section>

      <section class="group"><h2>Gráficas</h2>
        <div class="field"><label>Grosor de la línea</label><div class="seg" role="group" aria-label="Grosor">${['fina', 'normal', 'gruesa'].map((k) => `<button type="button" data-pref="lineWidth" data-val="${k}" aria-pressed="${S.lineWidth === k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div></div>
        <div class="field"><label>Periodo por defecto</label><div class="seg" role="group" aria-label="Periodo">${Object.keys(RANGES).map((k) => `<button type="button" data-pref="range" data-val="${k}" aria-pressed="${S.range === k}">${k === 'todo' ? 'Todo' : k}</button>`).join('')}</div></div>
        ${switchRow('chartFill', 'Relleno bajo la línea', 'Degradado debajo de la curva.')}
        ${switchRow('showHodl', 'Mostrar línea de BTC', 'La comparación con mantener Bitcoin.')}
      </section>

      <section class="group"><h2>Privacidad y extras</h2>
        ${switchRow('hide', 'Ocultar cantidades', 'Muestra •••,•• € en lugar del dinero. Los porcentajes se siguen viendo.')}
        ${switchRow('animations', 'Animaciones', 'Desactívalas si prefieres una app más quieta.')}
        <div class="field" style="margin-top:14px"><label>Pantalla al abrir la app</label><div class="seg" role="group" aria-label="Pantalla inicial">${[['inicio', 'Inicio'], ['bots', 'Bots'], ['mercado', 'Mercado'], ['diario', 'Diario']].map(([k, n]) => `<button type="button" data-pref="startTab" data-val="${k}" aria-pressed="${S.startTab === k}">${n}</button>`).join('')}</div></div>
        <button class="btn ghost block" type="button" data-action="reset-look">Restablecer apariencia</button>
      </section>

      <section class="group"><h2>Conexión con GitHub</h2>
        <div class="field"><label for="f-owner">Usuario de GitHub</label><input class="input" id="f-owner" autocapitalize="off" autocomplete="off" spellcheck="false" value="${esc(owner)}" placeholder="Ingresium" /></div>
        <div class="field"><label for="f-repo">Repositorio</label><input class="input" id="f-repo" autocapitalize="off" autocomplete="off" spellcheck="false" value="${esc(repo)}" placeholder="bot-trading" /></div>
        <div class="field"><label for="f-token">Token de acceso (opcional)</label>
          <input class="input" id="f-token" type="password" autocomplete="off" value="${S.token ? '••••••••••' : ''}" placeholder="github_pat_…" />
          <span class="hint">Solo hace falta para crear o editar bots y activar notificaciones desde el móvil. Se guarda únicamente en este dispositivo.</span></div>
        <div class="btn-row"><button class="btn" type="button" data-action="save-gh">Guardar y probar</button>${S.token ? '<button class="btn ghost" type="button" data-action="forget-token">Quitar token</button>' : ''}</div>
        <details class="note" style="margin-top:14px"><summary style="cursor:pointer"><b>Cómo crear el token</b></summary>
          <ol><li>En GitHub: Settings, Developer settings, Personal access tokens, Fine-grained tokens, Generate new token.</li>
          <li>En "Repository access" elige solo el repositorio del bot.</li>
          <li>En permisos, pon "Contents" y "Actions" en "Read and write". Nada más.</li>
          <li>Cópialo y pégalo aquí.</li></ol></details>
      </section>

      <section class="group"><h2>Notificaciones</h2>
        <div class="setting"><div><b>Avisos en el iPhone</b><p>Cuando un bot compra o vende. Requiere la app añadida a la pantalla de inicio.</p></div>
          <button class="btn ghost" type="button" data-action="enable-push">Activar</button></div>
        <div class="setting"><div><b>Avisar de compras</b></div><label class="switch"><input type="checkbox" data-notif="compras" ${notif?.compras === false ? '' : 'checked'} /><i></i></label></div>
        <div class="setting"><div><b>Avisar de ventas</b></div><label class="switch"><input type="checkbox" data-notif="ventas" ${notif?.ventas === false ? '' : 'checked'} /><i></i></label></div>
      </section>

      <section class="group"><h2>Datos</h2>
        <div class="setting"><div><b>Modo demo</b><p>Muestra datos de ejemplo en lugar de los del motor.</p></div><label class="switch"><input type="checkbox" data-action="toggle-demo" ${DEMO ? 'checked' : ''} /><i></i></label></div>
        <div class="setting"><div><b>Actualizar ahora</b><p>${STATE ? `Último ciclo del motor ${ago(STATE.updatedAt)}, ${STATE.runs || 0} ciclos en total.` : 'Sin datos todavía.'}</p></div><button class="btn ghost" type="button" data-action="reload">Actualizar</button></div>
        <div class="setting"><div><b>Ejecutar el motor ahora</b><p>Lanza un ciclo sin esperar a GitHub. La app también lo hace sola si el motor lleva más de 12 min parado.</p></div><button class="btn ghost" type="button" data-action="kick">Ejecutar</button></div>
      </section>

      <section class="group"><h2>Sobre el simulador</h2>
        <div class="note">
          <p><b>Es dinero simulado con precios reales.</b> Cada orden paga un 0,1 % de comisión y un 0,05 % de deslizamiento, como en un exchange de verdad. Los stops se ejecutan con el mínimo real de cada vela.</p>
          <p><b>Aun así, la simulación suele salir algo mejor que la realidad:</b> no hay retrasos de red ni libros de órdenes poco líquidos.</p>
          <p><b>Modo real (a partir de los 18).</b> El motor ya separa la estrategia del exchange, así que más adelante se podrá conectar a una cuenta real cambiando solo el conector. Antes conviene llevar semanas en simulación.</p>
        </div>
      </section>
      <p class="muted small" style="text-align:center;margin-top:24px">ONYX ${STATE?.version ? 'motor ' + esc(STATE.version) : ''}</p>`;
    // preferencias de notificación actuales
    if (S.token && !DEMO && !STATE?.__notifPrefs) {
      gh().getFile('config/bots.json').then(({ data }) => {
        if (!STATE || !data) return;
        STATE.__notifPrefs = data.notifications || {};
        document.querySelectorAll('[data-notif]').forEach((i) => { i.checked = STATE.__notifPrefs[i.dataset.notif] !== false; });
      }).catch(() => {});
    }
  }

  function switchRow(key, title, sub) {
    return `<div class="setting"><div><b>${esc(title)}</b><p>${esc(sub)}</p></div><label class="switch"><input type="checkbox" data-pref="${key}" ${S[key] ? 'checked' : ''} aria-label="${esc(title)}" /><i></i></label></div>`;
  }
  function colorInput(key, value) {
    return `<label class="color-pick" style="--c:${esc(value)}"><input type="color" data-color="${key}" value="${esc(value)}" aria-label="Elegir color" /></label>`;
  }
  function colorSwatch(key, value, label) {
    return `<label class="swatch swatch-free" style="--c:${esc(value || '#888')}" aria-pressed="${!!value}"><input type="color" data-color="${key}" value="${esc(value || accentColor())}" aria-label="Color libre" /><span>${label}</span></label>`;
  }

  // ---------- Guía (botón ?) ----------
  function openGuide() {
    const { tab } = route();
    const ctx = GUIDE.context[tab] || GUIDE.context.inicio;
    const rest = Object.keys(GUIDE.topics).filter((k) => !ctx.includes(k));
    const block = (k, open) => `<details class="guide-item" ${open ? 'open' : ''}><summary>${esc(GUIDE.topics[k].title)}</summary><div class="guide-body">${GUIDE.topics[k].html}</div></details>`;
    openSheet(`<h2 id="sheet-title">Guía</h2>
      ${ctx.map((k, i) => block(k, i === 0)).join('')}
      <h3 class="section-title">Más temas</h3>
      ${rest.map((k) => block(k, false)).join('')}`);
  }

  // ---------- Hoja inferior ----------
  function openSheet(html) {
    $('#sheet-body').innerHTML = html;
    $('#sheet').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeSheet() {
    $('#sheet').hidden = true;
    document.body.style.overflow = '';
  }

  // ---------- Editor de bots ----------
  function botEditor(bot, isNew = !bot?.id) {
    const b = { name: '', strategy: 'adaptativo', risk: 'equilibrado', capital: 100, coins: [], ...(bot || {}) };
    const coins = Array.isArray(b.coins) && b.coins.length ? b.coins : COIN_LIST;
    openSheet(`<h2 id="sheet-title">${isNew ? 'Nuevo bot' : 'Editar ' + esc(b.name)}</h2>
      <form id="bot-form" novalidate>
        <div class="field"><label for="b-name">Nombre</label><input class="input" id="b-name" maxlength="18" value="${esc(b.name)}" placeholder="Por ejemplo, Halcón" required /></div>
        <div class="field"><label for="b-capital">Dinero inicial (simulado)</label><input class="input" id="b-capital" type="number" inputmode="decimal" min="10" max="1000000" step="1" value="${b.capital}" />
          ${isNew ? '' : '<span class="hint">Si cambias el dinero, el bot se reinicia desde cero.</span>'}</div>
        <div class="field"><label>Estrategia</label><div class="chips" data-group="strategy">${Object.entries(STRATS).map(([k, n]) => `<button type="button" class="chip" data-val="${k}" aria-pressed="${b.strategy === k}">${n}</button>`).join('')}</div>
          ${isNew ? '' : '<span class="hint">Cambiar de estrategia reinicia el bot.</span>'}</div>
        <div class="field"><label>Riesgo</label><div class="seg" data-group="risk">${Object.entries(RISKS).map(([k, n]) => `<button type="button" data-val="${k}" aria-pressed="${b.risk === k}">${n}</button>`).join('')}</div></div>
        <div class="field"><label>Criptos que puede operar</label><div class="chips" data-group="coins" data-multi>${COIN_LIST.map((c) => `<button type="button" class="chip" data-val="${c}" aria-pressed="${coins.includes(c)}">${c}</button>`).join('')}</div></div>
        <button class="btn block" type="submit">${isNew ? 'Crear bot' : 'Guardar cambios'}</button>
        ${isNew ? '' : `<div class="btn-row"><button class="btn ghost" type="button" data-action="duplicate-bot" data-id="${esc(b.id)}">Duplicar</button><button class="btn ghost" type="button" data-action="reset-bot" data-id="${esc(b.id)}">Reiniciar</button><button class="btn danger" type="button" data-action="delete-bot" data-id="${esc(b.id)}">Borrar</button></div>`}
      </form>`);
    const form = $('#bot-form');
    form.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-val]');
      if (!chip) return;
      const group = chip.parentElement;
      if (group.hasAttribute('data-multi')) chip.setAttribute('aria-pressed', chip.getAttribute('aria-pressed') !== 'true');
      else group.querySelectorAll('[data-val]').forEach((x) => x.setAttribute('aria-pressed', x === chip));
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('#b-name').value.trim() || 'Bot';
      const capital = Math.max(10, Math.round(Number($('#b-capital').value) || 100));
      const strategy = form.querySelector('[data-group="strategy"] [aria-pressed="true"]')?.dataset.val || 'adaptativo';
      const risk = form.querySelector('[data-group="risk"] [aria-pressed="true"]')?.dataset.val || 'equilibrado';
      let coins = [...form.querySelectorAll('[data-group="coins"] [aria-pressed="true"]')].map((x) => x.dataset.val);
      if (!coins.length) { toast('Elige al menos una cripto'); return; }
      if (coins.length === COIN_LIST.length) coins = [];
      await saveConfig((cfg) => {
        cfg.bots ||= [];
        if (isNew) {
          const id = `${name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'bot'}-${Math.random().toString(36).slice(2, 6)}`;
          cfg.bots.push({ id, name, strategy, risk, capital, coins, active: true, resetToken: 'v1' });
        } else {
          const c = cfg.bots.find((x) => x.id === b.id);
          if (!c) throw new Error('Ese bot ya no existe en la configuración');
          const needsReset = c.capital !== capital || c.strategy !== strategy;
          Object.assign(c, { name, strategy, risk, capital, coins });
          if (needsReset) c.resetToken = `r${Date.now()}`;
        }
        return cfg;
      }, isNew ? `Crear bot ${name}` : `Editar bot ${name}`, isNew ? 'Bot creado' : 'Cambios guardados');
    });
  }

  async function saveConfig(mutate, message, okText) {
    if (DEMO) { toast('Estás en modo demo', 'Sal de la demo para guardar bots reales.'); return; }
    if (!S.token) { toast('Falta conectar GitHub', 'Añade el token en Ajustes.'); closeSheet(); location.hash = '#ajustes'; return; }
    try {
      await gh().update('config/bots.json', (cfg) => mutate(cfg || { bots: [] }), message);
      closeSheet();
      toast(okText, 'El motor lo aplicará en el próximo ciclo (unos minutos).');
    } catch (e) {
      toast('No se pudo guardar', e.message, 6000);
    }
  }

  // ---------- Notificaciones push ----------
  function urlB64ToUint8Array(b64) {
    const pad = '='.repeat((4 - (b64.length % 4)) % 4);
    const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  }
  async function enablePush() {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (!standalone && /iphone|ipad/i.test(navigator.userAgent)) {
      toast('Primero añade ONYX a la pantalla de inicio', 'En Safari: Compartir, Añadir a pantalla de inicio. Luego ábrela desde el icono.', 7000);
      return;
    }
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) { toast('Este navegador no admite notificaciones push'); return; }
    if (!S.token) { toast('Falta conectar GitHub', 'Las notificaciones necesitan el token para registrarse.'); return; }
    if (!STATE?.vapidPublicKey) { toast('El motor aún no ha publicado su clave', 'Espera a que haga su primer ciclo.'); return; }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast('Permiso denegado', 'Actívalo en Ajustes del iPhone, Notificaciones, ONYX.'); return; }
    try {
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(STATE.vapidPublicKey) });
      const json = sub.toJSON();
      await gh().update('config/push.json', (d) => {
        const subs = (d?.subscriptions || []).filter((s) => s.endpoint !== json.endpoint);
        subs.push(json);
        return { subscriptions: subs.slice(-5) };
      }, 'Registrar notificaciones');
      toast('Notificaciones activadas', 'Te avisaré cuando los bots operen.');
    } catch (e) {
      toast('No se pudieron activar', e.message, 6000);
    }
  }

  // ---------- Eventos ----------
  document.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-action],[data-range],[data-accent],[data-set-bg],[data-set-font],[data-goto],[data-lab-set],[data-close],button[data-pref]');
    if (!t) return;
    if (t.dataset.close !== undefined) return closeSheet();
    if (t.dataset.goto) { location.hash = t.dataset.goto; return; }
    if (t.dataset.range) { S = store.set({ range: t.dataset.range }); render(); return; }
    if (t.dataset.labSet) { S = store.set({ [t.dataset.labSet]: t.dataset.val, labShow: 50 }); render(); return; }
    if (t.tagName === 'BUTTON' && t.dataset.pref) {
      const patch = { [t.dataset.pref]: t.dataset.val };
      if (t.dataset.pref === 'updown') { patch.customUp = ''; patch.customDown = ''; }
      S = store.set(patch); applyTheme(); render(); return;
    }
    if (t.dataset.accent) { S = store.set({ accent: t.dataset.accent, customAccent: '' }); applyTheme(); render(); return; }
    if (t.dataset.setBg) { S = store.set({ bg: t.dataset.setBg, customBg: '' }); applyTheme(); render(); return; }
    if (t.dataset.setFont) { S = store.set({ font: t.dataset.setFont }); applyTheme(); render(); return; }
    const a = t.dataset.action;
    if (a === 'demo') { DEMO = true; S = store.set({ demo: true }); await load(); }
    else if (a === 'exit-demo') { DEMO = false; S = store.set({ demo: false }); STATE = null; await load(); }
    else if (a === 'toggle-demo') { DEMO = t.checked; S = store.set({ demo: DEMO }); STATE = null; await load(); }
    else if (a === 'back') history.length > 1 ? history.back() : (location.hash = '#bots');
    else if (a === 'coin') openCoin(t.dataset.sym);
    else if (a === 'new-bot') templatePicker();
    else if (a === 'use-template') { const tpl = TEMPLATES[+t.dataset.i]; botEditor(tpl ? { name: tpl.name, strategy: tpl.strategy, risk: tpl.risk } : null, true); }
    else if (a === 'duplicate-bot') { const src = STATE.bots.find((b) => b.id === t.dataset.id); if (src) botEditor({ name: `${src.name} 2`.slice(0, 18), strategy: src.strategy, risk: src.risk, capital: src.capital, coins: src.coins }, true); }
    else if (a === 'guide') openGuide();
    else if (a === 'reset-look') { S = store.set({ ...DEFAULTS, owner: S.owner, repo: S.repo, token: S.token, demo: S.demo }); applyTheme(); render(); toast('Apariencia restablecida'); }
    else if (a === 'edit-bot') botEditor(STATE.bots.find((b) => b.id === t.dataset.id));
    else if (a === 'reset-bot') {
      if (t.dataset.confirm !== '1') { t.dataset.confirm = '1'; t.textContent = 'Pulsa otra vez para reiniciar'; return; }
      await saveConfig((cfg) => { const c = cfg.bots.find((x) => x.id === t.dataset.id); if (c) c.resetToken = `r${Date.now()}`; return cfg; }, 'Reiniciar bot', 'Bot reiniciado');
    } else if (a === 'delete-bot') {
      if (t.dataset.confirm !== '1') { t.dataset.confirm = '1'; t.textContent = 'Pulsa otra vez para borrar'; return; }
      await saveConfig((cfg) => { cfg.bots = cfg.bots.filter((x) => x.id !== t.dataset.id); return cfg; }, 'Borrar bot', 'Bot borrado');
      location.hash = '#bots';
    } else if (a === 'save-gh') {
      const tokenVal = $('#f-token').value.trim();
      const patch = { owner: $('#f-owner').value.trim(), repo: $('#f-repo').value.trim() };
      if (tokenVal && !tokenVal.startsWith('•')) patch.token = tokenVal;
      S = store.set(patch);
      try {
        await gh().check();
        toast('Conexión correcta', S.token ? 'Ya puedes crear y editar bots desde aquí.' : 'Modo solo lectura (sin token).');
        DEMO = false; S = store.set({ demo: false });
        await load();
      } catch (err) { toast('No se pudo conectar', err.message, 6000); }
    } else if (a === 'forget-token') { S = store.set({ token: '' }); render(); toast('Token eliminado de este dispositivo'); }
    else if (a === 'enable-push') enablePush();
    else if (a === 'reload') { await load(true); toast('Datos actualizados'); }
    else if (a === 'lab-more') { S = store.set({ labShow: (S.labShow || 50) + 50 }); render(); }
    else if (a === 'lab-reload') { LAB_ERR = null; await loadLab(true); render(); }
    else if (a === 'lab-run') {
      try { await gh().dispatch('lab.yml'); toast('Laboratorio lanzado', 'Tarda unos 2-3 minutos. Luego vuelve a abrir esta pantalla.'); setTimeout(() => loadLab(true), 180000); }
      catch (err) { toast('No se pudo lanzar', err.message, 6000); }
    }
    else if (a === 'kick') {
      if (DEMO || !S.token) { toast('Falta conectar GitHub', 'Añade el token en Ajustes.'); return; }
      try { await gh().dispatch(); S = store.set({ lastKick: Date.now() }); toast('Motor lanzado', 'En un minuto aproximadamente verás datos nuevos.'); setTimeout(() => load(true), 75000); }
      catch (err) { toast('No se pudo lanzar', err.message, 6000); }
    }
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.color) {
      S = store.set({ [t.dataset.color]: t.value });
      applyTheme();
      const holder = t.closest('.color-pick, .swatch-free');
      if (holder) holder.style.setProperty('--c', t.value);
    }
  });
  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.color) { render(); return; }
    if (t.type === 'checkbox' && t.dataset.pref) { S = store.set({ [t.dataset.pref]: t.checked }); applyTheme(); if (t.dataset.pref !== 'animations') render(); return; }
    if (t.dataset.notif) {
      const key = t.dataset.notif;
      const val = t.checked;
      if (DEMO || !S.token) { toast('Conecta GitHub para guardar esta opción'); return; }
      try {
        await gh().update('config/bots.json', (cfg) => { cfg ||= { bots: [] }; cfg.notifications = { compras: true, ventas: true, ...(cfg.notifications || {}), [key]: val }; return cfg; }, 'Preferencias de notificaciones');
        if (STATE) STATE.__notifPrefs = { ...(STATE.__notifPrefs || {}), [key]: val };
        toast('Preferencia guardada');
      } catch (err) { toast('No se pudo guardar', err.message); }
    }
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });
  window.addEventListener('hashchange', () => { closeSheet(); render(); window.scrollTo(0, 0); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { load(); connectLive(); } });
  let resizeT;
  window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(render, 200); });

  // ---------- Arranque ----------
  applyTheme();
  if (!location.hash && S.startTab && S.startTab !== 'inicio') history.replaceState(null, '', `#${S.startTab}`);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  load();
  setInterval(() => { if (document.visibilityState === 'visible') load(); }, 90 * 1000);
  setInterval(renderHeartbeat, 30 * 1000);
})();
