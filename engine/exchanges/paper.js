// Exchange simulado ("paper trading"). Misma interfaz que tendrá el exchange real:
//   buy({ coin, eur, price })  -> { qty, price, fee }
//   sell({ coin, qty, price }) -> { eur, price, fee }
// Aplica comisión y deslizamiento para que los resultados sean realistas.
import { FEE_RATE, SLIPPAGE } from '../config.js';

export const paperExchange = {
  name: 'paper',
  live: false,
  buy({ eur, price }) {
    const fill = price * (1 + SLIPPAGE);
    const fee = eur * FEE_RATE;
    const qty = (eur - fee) / fill;
    return { qty, price: fill, fee };
  },
  sell({ qty, price }) {
    const fill = price * (1 - SLIPPAGE);
    const gross = qty * fill;
    const fee = gross * FEE_RATE;
    return { eur: gross - fee, price: fill, fee };
  },
};

// Exchange simulado con costes a medida: comisión en % + comisión fija por orden + deslizamiento.
// Ej.: acciones en un bróker tipo Trade Republic → { pct: 0, fixed: 1, slip: 0.0005 }.
export function makePaperExchange({ pct = FEE_RATE, fixed = 0, slip = SLIPPAGE } = {}) {
  return {
    name: 'paper-custom',
    live: false,
    buy({ eur, price }) {
      const fill = price * (1 + slip);
      const fee = eur * pct + fixed;
      const qty = Math.max(0, eur - fee) / fill;
      return { qty, price: fill, fee };
    },
    sell({ qty, price }) {
      const fill = price * (1 - slip);
      const gross = qty * fill;
      const fee = gross * pct + fixed;
      return { eur: gross - fee, price: fill, fee };
    },
  };
}
