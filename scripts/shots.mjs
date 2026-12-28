// Screenshots of the chamber from fixed spots per zone, for the dressing pass (decision 295): .ai-docs/shots/<zone>/<spot>.png
// (git-ignored). Needs the dev server running (`npm run dev`) and Google Chrome installed; Chrome runs hidden.
// Run with `node scripts/shots.mjs` for every zone, or name zones: `node scripts/shots.mjs rig wet-lab`.
// Another address: `SHOTS_URL=http://localhost:5199/ node scripts/shots.mjs`.
// The game stays paused (no pointer lock), so enemies stay in their alcoves; only the level is drawn (no gun, no HUD).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const out = process.env.SHOTS_OUT ?? '.ai-docs/shots'; // another folder keeps earlier shots for comparing
const url = process.env.SHOTS_URL ?? 'http://localhost:5173/';
const only = process.argv.slice(2);
// Chrome is driven through its DevTools protocol (a WebSocket), with nothing to install.
const port = 9333;
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = mkdtempSync(join(tmpdir(), 'cdp-'));
const proc = spawn(chrome, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--use-angle=d3d11', '--enable-gpu', '--window-size=1280,720', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws;
for (let i = 0; i < 50 && !ws; i++) {
  await sleep(200);
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const page = list.find((t) => t.type === 'page');
    if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
  } catch {}
}
if (!ws) {
  console.log(`Chrome did not start (looked for it at ${chrome}).`);
  proc.kill();
  process.exit(1);
}
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
const errors = [];
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
  if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) errors.push(`${msg.params.type}: ${msg.params.args.map((a) => a.value ?? a.description).join(' ')}`);
  if (msg.method === 'Runtime.exceptionThrown') errors.push(`exception: ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`);
});
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const evaluate = async (expression) => { const m = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (m.result?.exceptionDetails) console.log("EVAL ERROR", JSON.stringify(m.result.exceptionDetails).slice(0, 400)); return m.result?.result ?? m.result; };

await send('Runtime.enable');
await send('Page.enable');
// three.js announces each renderer and scene to __THREE_DEVTOOLS__ if it exists; this keeps them, to move the camera.
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `window.__seen = { renderers: [], scenes: [] };
  window.__THREE_DEVTOOLS__ = new EventTarget();
  window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { const o = e.detail; if (o.isWebGLRenderer) window.__seen.renderers.push(o); if (o.isScene) window.__seen.scenes.push(o); });`,
});
await send('Page.navigate', { url });
await sleep(8000); // the level, its models and the navigation mesh load

await evaluate(`(() => { const style = document.createElement('style'); style.textContent = 'body > *:not(canvas) { display: none !important; }'; document.head.append(style); return true; })()`);
await sleep(500);
// Per zone: [spot, camera x y z, look-at x y z]. Eye height 1.7 m on the floor, 6.2 m on the upper level (4.5 m up).
const zones = {
  rig: [
    ['from-se', 5.5, 1.7, 6, -1, 0.8, 1.5],
    ['from-nw', -5, 1.7, -3.5, 0, 0.8, 1.5],
    ['console', 6.5, 1.6, -0.5, 3.6, 0.9, 1.5],
    ['from-ring', 0, 6.7, 12.6, -1, 0.5, 1.5],
  ],
  'instrument-bay': [
    ['from-se', -4.5, 1.7, -1.5, -8.5, 0.8, -4.5],
    ['bench', -7.5, 1.6, -1.2, -7.5, 0.9, -3.5],
    ['rack', -6, 1.7, -6.5, -11, 1, -4],
    ['from-catwalk', -6, 6.2, -10.5, -8, 0.5, -3.5],
  ],
  delivery: [
    ['from-e', -5, 1.7, 5, -12, 0.8, 5],
    ['from-ne', -8.5, 1.7, 0.5, -12.5, 0.8, 7],
    ['from-ring', -16.3, 6.2, 4, -10, 0.5, 5],
  ],
  'wet-lab': [
    ['from-w', 5, 1.7, 0.3, 11, 0.9, 0.3],
    ['benches', 9, 1.6, -2.5, 9, 0.9, 0.5],
    ['fume-hood', 10.5, 1.7, -2, 13.75, 1.2, -4.25],
    ['fridge', 7, 1.7, 3.5, 10.5, 0.8, 5.6],
  ],
  power: [
    ['from-s', 3, 1.7, -4, 3, 1, -9.5],
    ['chiller', 0, 1.6, -6, 2.5, 0.6, -8],
    ['climb', 9, 1.7, -6, 11.75, 1.5, -9],
  ],
  entry: [
    ['from-n', -6, 1.7, 5, -6, 1, 11],
    ['decon', -6, 1.6, 7, -9.5, 0.9, 10],
    ['ppe', -6.5, 1.7, 8, -3.5, 1.1, 9.5],
    ['gas', 0, 1.7, 6, 3.5, 0.8, 8.5],
  ],
  core: [
    ['from-w', -1, 6.2, -10, 6, 5.2, -10],
    ['from-se', 9, 6.2, -7.6, 3, 5.3, -10],
    ['laptop', 2, 6.2, -7.4, 6, 5.3, -9.9],
  ],
  // Signs of life (5.5d): close looks at the screens, the beacon, fans, signs and the eyewash station.
  life: [
    ['console-screens', 3.6, 1.45, 3.2, 3.6, 1.2, 1.25],
    ['beacon', 4, 6.2, -7.6, 4, 6.8, -10.9],
    ['core-from-floor', 4, 1.7, 0, 4, 6.3, -11],
    ['chiller-fans', 2.5, 2.4, -5.8, 2.5, 1, -7.8],
    ['eyewash', -10.8, 1.6, 9.9, -12.5, 1.2, 11.6],
  ],
  // The building (5.5f): the ceiling, walls and services, from the floor and the ring.
  building: [
    ['up-centre', 5, 1.7, 9, 3, 8.5, -4],
    ['north-wall', 5.5, 1.7, 6.5, 2, 4, -12],
    ['east-wall', -6, 1.7, 0, 15, 3, 0],
    ['west-wall', 6, 1.7, 2, -15, 3, 4],
    ['south-wall', 2, 1.7, -4, -2, 3, 12],
    ['under-core', 6, 1.7, -5, -6, 3.5, -11],
    ['from-ring-w', -16.3, 6.2, 9, 10, 6.5, -8],
    ['ring-ceiling', -16.3, 6.2, 9, -16.3, 7.3, -4],
    ['west-high', 4, 6, 2, -15, 7.5, 2],
    ['west-cables', -10, 7.4, 0, -15, 7.8, 1],
    ['ring-light', -16.5, 6.2, 0, -16.55, 7.3, -2],
  ],
  // 5.5g (decision 303): the fill pass and the security cameras
  fill: [
    ['nw-shelves', -8, 1.7, -6, -9, 1.2, -12],
    ['ne-corner', 9, 1.7, -5, 14, 2, -11.5],
    ['camera-nw', -11.5, 2.6, -9, -14.5, 3.4, -11.5],
    ['camera-pillar', -1.6, 2.4, -3.5, -1.6, 3.6, -6.8],
    ['camera-close', -0.7, 3.9, -6.0, -1.6, 3.75, -6.7],
    ['east-wall', 9, 1.7, 7, 15, 1.2, 7.5],
    ['south-lockers', -0.9, 1.6, 9.8, -1.2, 1.1, 12],
    ['west-crates', -10.5, 1.7, 8.5, -15, 0.8, 8.5],
    ['under-core', 4, 1.7, -4.5, 4, 3.8, -10],
    ['prep-bench', 9, 1.6, -2.4, 9, 1, -0.2],
    ['ring-break', 15.8, 6.2, -4, 17.4, 5.6, -6.5],
    ['floor-number', -8, 2.5, 1.5, -8, 0, -1],
  ],
  // 5.5g follow-up (decision 304): the owner's first look
  followup2: [
    ['rig-east', 5.5, 1.8, 2.5, -1, 2.2, 2.5],
    ['rig-south', -1, 1.7, 10.5, -1, 2, 4],
    ['rig-sw', -6.5, 2.2, 8.5, -1, 2, 2.5],
    ['rig-from-ring', 8, 6.2, 12.5, -1, 3, 2.5],
    ['rig-north', -2, 2.4, -4.5, -1, 2.2, 0],
    ['decal-far', 2.5, 1.7, -2.5, 10.5, 0, -2.5],
    ['climb', 11.75, 1.7, -5.5, 11.75, 3.5, -10],
  ],
  followup: [
    ['gas-store', 5.5, 1.6, 10.6, 2.75, 0.9, 8.75],
    ['tank-hose', -6.5, 2.0, 5.5, -4, 0.8, 1.5],
    ['rig-cables', 4, 2.2, 6, 0.3, 6.5, -4],
    ['floor-covers', 3.5, 1.7, 1.5, 1, 0, -6],
    ['w-stairs', -12.5, 1.7, 0.5, -14.25, 1.5, -5],
    ['shelf-stock', -8.5, 1.6, -8.5, -12, 1.0, -11.6],
    ['s-stairs', 1.5, 1.7, 9, 8, 2, 11.25],
    ['door-jamb', -5.8, 1.6, 11.6, -4.5, 1.3, 12.2],
    ['patch-edge', 6, 2.5, 0.5, 6.5, 0, -2.5],
    ['flight-cases', -9, 1.7, -3, -11.5, 1, -1],
    ['ring-w', -16.2, 6.2, 13, -16.8, 5.2, -9],
    ['ring-s', 14, 6.2, 13.4, -4, 5.2, 13.8],
    ['ring-e', 16.2, 6.2, -11.5, 16.8, 5.2, 8],
    ['wall-plaster', -3, 1.6, -9.5, -3.5, 1.6, -12],
  ],
  // 5.6 (decision 307): the work lamps, the emergency lights, glow and the haze.
  lighting: [
    ['hall-from-entry', -6, 1.7, 10.5, 2, 2, -6],
    ['wet-lab', 5, 1.7, -1.5, 10, 0.9, 0.5],
    ['instrument-bay', -4.5, 1.7, -1.5, -8.5, 0.8, -4.5],
    ['console', 6, 1.7, 4.5, 2.6, 1, 1.5],
    ['goods-in', -8, 1.7, 3, -13, 0.8, 7],
    ['entry', -3, 1.7, 6, -8, 0.9, 10],
    ['core', -1, 6.2, -9.5, 6, 5.2, -10],
    ['north-door', 4, 1.7, -6, 7, 2, -12],
    ['west-door', -10, 1.7, 3, -15, 2, 6],
    ['across-hall', 12, 6.2, 11, -10, 1, -8],
  ],
  ring: [
    ['south', -12, 6.2, 13.2, 6, 5, 13.5],
    ['west', -16.2, 6.2, 11, -16.2, 5.2, -6],
    ['east', 16.2, 6.2, 11, 16.2, 5.2, -6],
  ],
};
for (const [zone, spots] of Object.entries(zones)) {
  if (only.length && !only.includes(zone)) continue;
  mkdirSync(join(out, zone), { recursive: true });
  for (const [name, x, y, z, lx, ly, lz] of spots) {
    // The game's renderer is the page's big one (the asset browser has small ones); the level is the scene with the most
    // children. Its render call is wrapped once: the level is drawn from our spot, the other scene (the gun) is skipped. The
    // finishing passes (glow, the filmic finish; 5.6) draw single meshes, not scenes, and still run.
    await evaluate(`(() => {
      const r = window.__seen.renderers.find((x) => x.domElement.isConnected && x.domElement.width >= 1000); const world = window.__seen.scenes.reduce((a, b) => (b.children.length > a.children.length ? b : a));
      if (!r.__wrapped) { const orig = r.render.bind(r); r.render = (s, cam) => { if (window.__cam && s.isScene && s !== world) return; if (window.__cam && s === world) { cam.position.set(...window.__cam[0]); cam.lookAt(...window.__cam[1]); cam.updateMatrixWorld(); } return orig(s, cam); }; r.__wrapped = true; }
      window.__cam = [[${x}, ${y}, ${z}], [${lx}, ${ly}, ${lz}]];
      return true;
    })()`);
    await sleep(700);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, zone, `${name}.png`), Buffer.from(shot.result.data, 'base64'));
  }
  console.log(zone, 'saved', spots.length);
}
console.log('errors:', errors.length ? errors.join('\n') : 'none');
ws.close();
proc.kill();
await sleep(500); // it lets go of its files
rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
process.exit(0);
