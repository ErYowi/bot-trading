# ONYX: simulador de bots de trading 24/7 y laboratorio de estrategias

Bots que operan **con dinero simulado y precios reales** las 24 horas, y una app para el móvil donde ver cómo van.

## Cómo funciona
- **Motor** (`engine/`): GitHub Actions lo ejecuta cada ~5 minutos. Descarga velas reales de 15 min (Kraken, con Coinbase de respaldo), avanza cada bot y guarda el resultado en la rama `data`.
- **App** (`docs/`): web instalable (PWA) publicada con GitHub Pages. Se añade a la pantalla de inicio desde Safari.
- **Varios bots a la vez**, cada uno con su dinero, estrategia y riesgo (`config/bots.json`, editable desde la app).
- **Aprende**: tras cada operación ajusta cuánto se fía de cada señal (tendencia, momentum, RSI, rupturas, volumen), de cada moneda y de su umbral de entrada. Todo queda en el Diario.
- **Realista**: 0,1 % de comisión + 0,05 % de deslizamiento por orden, orden mínima de 5 €, stops ejecutados con el mínimo real de la vela.

## Laboratorio (`engine/lab/`)
Banco de pruebas con **300 bots**: cada combinación de estrategia, riesgo y mercado, probada con **hasta 5 años de velas diarias** reales.
- **Mercados (30):** 10 criptos, 10 acciones (EE. UU. y España), 4 índices vía ETF (S&P 500, Nasdaq 100, mundial, Russell 2000), oro y plata (ETF) y 4 pares de forex.
- **Datos:** Yahoo Finance, con Stooq y Kraken de respaldo. Gratis y sin cuenta.
- **Estrategias:** las 4 de señales de los bots en directo (con aprendizaje), por activo y por grupo y en 3 riesgos, más 4 reglas clásicas (cruce 50/200, rebote RSI 2, ruptura de 20 días y momentum de 6 meses).
- **Costes:** 0,1 % por orden en cripto, 1 € por orden en acciones y ETF (tipo Trade Republic), 0,02 % en forex.
- **Periodos:** entrenamiento (pasado lejano), prueba (2 años antes de arrancar) y directo (desde el arranque, datos que ningún bot pudo ver).
- **Listón de la suerte:** 40 bots al azar por mercado. Un bot solo es *candidato* si gana dinero, gana a comprar y mantener en entrenamiento y prueba, tiene al menos 3 operaciones y supera el percentil 90 de los bots al azar.
- `.github/workflows/lab.yml` lo ejecuta una vez al día y publica `lab.json`, `lab-detail.json` y `lab-history.json` en la rama `lab`. La app lo muestra en la pestaña **Lab**.
- Si cambia la lógica de las estrategias, sube `LAB_VERSION` en `engine/lab/run.js`: el periodo en directo vuelve a empezar.

## Puesta en marcha
1. Sube este proyecto a un repositorio **público** (Actions es gratis en repos públicos).
2. Settings → Pages → Source: *Deploy from a branch* → `main` / `docs`.
3. Settings → Actions → General → Workflow permissions: *Read and write*.
4. Actions → "ONYX bot 24/7" → *Run workflow* (o espera 5 min).
5. Abre `https://TU_USUARIO.github.io/bot-trading/` en Safari → Compartir → *Añadir a pantalla de inicio*.
6. (Opcional) En Ajustes de la app pega un token *fine-grained* con permisos **Contents** y **Actions** en *Read and write* solo para este repo, para crear bots y activar notificaciones desde el móvil.

## Probar en local
```bash
npm install
npm test            # simula 6 días de los bots en directo y un laboratorio con precios sintéticos
npm run lab         # laboratorio con datos reales (necesita internet)
node engine/run.js  # un ciclo real (necesita internet)
```
Abre `docs/index.html?demo=1` con un servidor local para ver la demo.

## Futuro: modo real (18+)
La estrategia no sabe si el exchange es real o simulado (`engine/exchanges/`). Para operar en real habrá que implementar `binance.js`, usar una API key solo con permiso de trading guardada como secreto, y ejecutar el motor en un servidor europeo. Antes, semanas de simulación.

> Aviso: es una herramienta educativa. Resultados pasados o simulados no garantizan resultados futuros.
