// Genera las capturas del README con Chrome sin interfaz, en modo claro y oscuro.
// Habla con Chrome por el protocolo DevTools usando el WebSocket nativo de Node: no instala nada.
//
// Uso:
//   npm run dev                      # en otra terminal
//   npm run screenshots              # o: node scripts/screenshots.mjs http://localhost:5173/lupa/
//   CHROME="/ruta/a/chrome" npm run screenshots

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = (process.argv[2] ?? 'http://localhost:5173/lupa/').replace(/\/?$/, '/');
const OUT = fileURLToPath(new URL('../docs/', import.meta.url));
const PORT = 9339;
mkdirSync(OUT, { recursive: true });

const chromePath = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
]
  .filter(Boolean)
  .find((p) => existsSync(p));
if (!chromePath) throw new Error('No encontré Chrome. Indica la ruta con la variable CHROME.');

const ELEGIR = (id) => `(async () => {
  const sel = document.querySelector('.ejemplos select');
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, '${id}');
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 600));
})()`;

// Abre la explicación del primer hallazgo para que se vea el antes y después.
const ABRIR = `(async () => {
  document.querySelector('.hallazgo details')?.setAttribute('open', '');
  await new Promise((r) => setTimeout(r, 200));
})()`;

const SHOTS = [
  { name: 'analizador', prepare: ABRIR },
  { name: 'personaje', prepare: ELEGIR('personaje') },
];

const profile = mkdtempSync(join(tmpdir(), 'lupa-shots-'));
const chrome = spawn(chromePath, ['--headless=new', '--hide-scrollbars', '--no-first-run', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      /* Chrome todavía está arrancando */
    }
    await sleep(200);
  }
  throw new Error('Chrome no respondió en el puerto de depuración.');
}

const ws = new WebSocket(await connect());
if (ws.readyState !== WebSocket.OPEN) await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let nextId = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
};

async function shoot(file, url, prepare, { width, height, mobile = false }) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 3 : 1.5, mobile });
  await send('Page.navigate', { url: 'about:blank' });
  await send('Page.navigate', { url });
  await sleep(1500);
  await evaluate('document.fonts.ready');
  if (prepare) await evaluate(prepare);
  await sleep(300);
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(OUT, file), Buffer.from(data, 'base64'));
  console.log(`✓ docs/${file}`);
}

try {
  await send('Page.enable');
  for (const scheme of ['claro', 'oscuro']) {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme === 'oscuro' ? 'dark' : 'light' }] });
    for (const s of SHOTS) await shoot(`${s.name}-${scheme}.png`, BASE, s.prepare, { width: 1440, height: 900 });
  }
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await shoot('movil.png', BASE, ELEGIR('moneda'), { width: 390, height: 844, mobile: true });
} finally {
  await send('Browser.close').catch(() => {});
  ws.close();
  chrome.kill();
  await sleep(300);
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  } catch {
    // Chrome a veces tarda en soltar la carpeta; se queda en temporales.
  }
}
