// Universo del laboratorio: qué se prueba, de dónde salen los datos y cuánto cuesta operar.
// Todo con velas DIARIAS (lo más fiable con datos gratis y lo que menos sufre por comisiones).

// Costes por tipo de mercado (se aplican en cada compra y en cada venta).
//   pct: comisión en %, fixed: comisión fija en € por orden, slip: deslizamiento.
export const COSTS = {
  cripto: { pct: 0.001, fixed: 0, slip: 0.0005, label: '0,1 % por orden + 0,05 % de deslizamiento (exchange tipo Binance o Kraken)' },
  acciones: { pct: 0, fixed: 1, slip: 0.0005, label: '1 € por orden (bróker tipo Trade Republic) + 0,05 % de deslizamiento' },
  indices: { pct: 0, fixed: 1, slip: 0.0003, label: '1 € por orden (bróker tipo Trade Republic) + 0,03 % de deslizamiento' },
  materias: { pct: 0, fixed: 1, slip: 0.0005, label: '1 € por orden (ETF de oro o plata) + 0,05 % de deslizamiento' },
  forex: { pct: 0, fixed: 0, slip: 0.0002, label: 'Diferencial del 0,02 %, sin apalancamiento' },
};

export const CLASSES = {
  cripto: 'Cripto',
  acciones: 'Acciones',
  indices: 'Índices',
  materias: 'Oro y plata',
  forex: 'Forex',
};

// yahoo: símbolo en Yahoo Finance · stooq: símbolo en Stooq (respaldo) · kraken: par en Kraken (respaldo cripto)
export const ASSETS = [
  // Cripto (en euros)
  { sym: 'BTC', name: 'Bitcoin', cls: 'cripto', yahoo: 'BTC-EUR', kraken: 'XBTEUR' },
  { sym: 'ETH', name: 'Ethereum', cls: 'cripto', yahoo: 'ETH-EUR', kraken: 'ETHEUR' },
  { sym: 'XRP', name: 'XRP', cls: 'cripto', yahoo: 'XRP-EUR', kraken: 'XRPEUR' },
  { sym: 'SOL', name: 'Solana', cls: 'cripto', yahoo: 'SOL-EUR', kraken: 'SOLEUR' },
  { sym: 'DOGE', name: 'Dogecoin', cls: 'cripto', yahoo: 'DOGE-EUR', kraken: 'XDGEUR' },
  { sym: 'ADA', name: 'Cardano', cls: 'cripto', yahoo: 'ADA-EUR', kraken: 'ADAEUR' },
  { sym: 'TRX', name: 'TRON', cls: 'cripto', yahoo: 'TRX-EUR', kraken: 'TRXEUR' },
  { sym: 'LINK', name: 'Chainlink', cls: 'cripto', yahoo: 'LINK-EUR', kraken: 'LINKEUR' },
  { sym: 'AVAX', name: 'Avalanche', cls: 'cripto', yahoo: 'AVAX-EUR', kraken: 'AVAXEUR' },
  { sym: 'DOT', name: 'Polkadot', cls: 'cripto', yahoo: 'DOT-EUR', kraken: 'DOTEUR' },
  // Acciones grandes (EE. UU. en dólares, España en euros)
  { sym: 'AAPL', name: 'Apple', cls: 'acciones', yahoo: 'AAPL', stooq: 'aapl.us' },
  { sym: 'MSFT', name: 'Microsoft', cls: 'acciones', yahoo: 'MSFT', stooq: 'msft.us' },
  { sym: 'NVDA', name: 'Nvidia', cls: 'acciones', yahoo: 'NVDA', stooq: 'nvda.us' },
  { sym: 'TSLA', name: 'Tesla', cls: 'acciones', yahoo: 'TSLA', stooq: 'tsla.us' },
  { sym: 'AMZN', name: 'Amazon', cls: 'acciones', yahoo: 'AMZN', stooq: 'amzn.us' },
  { sym: 'GOOGL', name: 'Alphabet (Google)', cls: 'acciones', yahoo: 'GOOGL', stooq: 'googl.us' },
  { sym: 'META', name: 'Meta', cls: 'acciones', yahoo: 'META', stooq: 'meta.us' },
  { sym: 'SAN', name: 'Banco Santander', cls: 'acciones', yahoo: 'SAN.MC' },
  { sym: 'ITX', name: 'Inditex', cls: 'acciones', yahoo: 'ITX.MC' },
  { sym: 'IBE', name: 'Iberdrola', cls: 'acciones', yahoo: 'IBE.MC' },
  // Índices (a través de ETF que los replican, como un fondo indexado)
  { sym: 'SPY', name: 'S&P 500 (ETF SPY)', cls: 'indices', yahoo: 'SPY', stooq: 'spy.us' },
  { sym: 'QQQ', name: 'Nasdaq 100 (ETF QQQ)', cls: 'indices', yahoo: 'QQQ', stooq: 'qqq.us' },
  { sym: 'VT', name: 'Bolsa mundial (ETF VT)', cls: 'indices', yahoo: 'VT', stooq: 'vt.us' },
  { sym: 'IWM', name: 'Russell 2000, pequeñas de EE. UU. (ETF IWM)', cls: 'indices', yahoo: 'IWM', stooq: 'iwm.us' },
  // Oro y plata (ETF)
  { sym: 'GLD', name: 'Oro (ETF GLD)', cls: 'materias', yahoo: 'GLD', stooq: 'gld.us' },
  { sym: 'SLV', name: 'Plata (ETF SLV)', cls: 'materias', yahoo: 'SLV', stooq: 'slv.us' },
  // Forex (pares de divisas, sin apalancamiento)
  { sym: 'EURUSD', name: 'Euro / Dólar', cls: 'forex', yahoo: 'EURUSD=X', stooq: 'eurusd' },
  { sym: 'GBPUSD', name: 'Libra / Dólar', cls: 'forex', yahoo: 'GBPUSD=X', stooq: 'gbpusd' },
  { sym: 'USDJPY', name: 'Dólar / Yen', cls: 'forex', yahoo: 'USDJPY=X', stooq: 'usdjpy' },
  { sym: 'EURGBP', name: 'Euro / Libra', cls: 'forex', yahoo: 'EURGBP=X', stooq: 'eurgbp' },
];

// Estrategias de "reglas clásicas": conocidas y documentadas, no aprenden.
export const RULES = {
  cruce: {
    label: 'Cruce de medias 50/200',
    short: 'Cruce 50/200',
    desc: 'Compra cuando la media de 50 días cruza por encima de la de 200 (la "cruz dorada") y vende cuando cruza por debajo. Sigue tendencias largas: opera muy poco.',
  },
  rsi2: {
    label: 'Rebote en tendencia (RSI 2)',
    short: 'Rebote RSI 2',
    desc: 'Solo si el precio está por encima de su media de 200 días (tendencia alcista), compra tras 1-2 días de caída fuerte (RSI de 2 días por debajo de 10) y vende en cuanto rebota por encima de su media de 5 días o a los 10 días. Es el patrón de "cae, rebota y sigue subiendo".',
  },
  donchian: {
    label: 'Ruptura de 20 días (Donchian)',
    short: 'Ruptura 20d',
    desc: 'Compra cuando el precio cierra por encima del máximo de los últimos 20 días y vende cuando cierra por debajo del mínimo de los últimos 10. Es la idea de las "tortugas" de los años 80.',
  },
  momentum: {
    label: 'Momentum de 6 meses',
    short: 'Momentum 6m',
    desc: 'Una vez al mes mira si el precio ha subido en los últimos 6 meses. Si ha subido, se queda dentro; si ha bajado, sale a efectivo. Es la estrategia más lenta del laboratorio.',
  },
};

// Estrategias de "señales" (las mismas de los 6 bots en directo, con aprendizaje).
export const SIGNAL_STRATS = {
  adaptativo: { label: 'IA adaptativa', short: 'IA' },
  tendencia: { label: 'Seguidor de tendencia', short: 'Tendencia' },
  rebote: { label: 'Cazador de rebotes', short: 'Rebotes' },
  ruptura: { label: 'Rupturas', short: 'Rupturas' },
};

export const RISK_LABELS = { conservador: 'Calmado', equilibrado: 'Equilibrado', agresivo: 'Rápido' };
