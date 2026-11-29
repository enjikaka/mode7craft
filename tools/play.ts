// Headless Chrome (SwiftShader WebGPU) scripted play-through: steps from a JSON file.
// step: {init:js (before page scripts)} | {nav:url} | {wait:ms} | {eval:js} | {shot:path} | {key:code, ms} | {mouse:'down'|'up', button}
import { spawn } from 'node:child_process';
import { writeFileSync, readFileSync, rmSync } from 'node:fs';
const steps = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const w = Number(process.env.W ?? 1280), h = Number(process.env.H ?? 720), port = 9340 + Math.floor(Math.random() * 50);
rmSync('/tmp/grprof', { recursive: true, force: true });
const ch = spawn('google-chrome', ['--headless=new', '--no-sandbox', '--enable-unsafe-webgpu', '--use-angle=swiftshader', '--enable-features=Vulkan,WebGPUService', '--use-vulkan=swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', `--remote-debugging-port=${port}`, `--window-size=${w},${h}`, '--user-data-dir=/tmp/grprof', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let tabs: any[] = [];
for (let i = 0; i < 50; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (tabs.find((t) => t.type === 'page')) break; } catch {} await sleep(200); }
const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map<number, (v: any) => void>(); let errs = 0;
ws.onmessage = (m) => { const d = JSON.parse(m.data as string); if (d.id && pend.has(d.id)) { pend.get(d.id)!(d.result ?? d.error); pend.delete(d.id); } else if (d.method === 'Runtime.consoleAPICalled') { const t = d.params.args.map((a: any) => a.value ?? a.description).join(' '); if (d.params.type === 'error') errs++; console.log('console.' + d.params.type + ':', t.slice(0, 300)); } else if (d.method === 'Runtime.exceptionThrown') { errs++; console.log('EXC:', JSON.stringify(d.params.exceptionDetails).slice(0, 600)); } };
const cmd = (method: string, params: any = {}) => new Promise<any>((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await cmd('Runtime.enable'); await cmd('Page.enable'); await cmd('Network.enable'); await cmd('Network.setCacheDisabled', { cacheDisabled: true });
await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
for (const s of steps) {
  if (s.init) await cmd('Page.addScriptToEvaluateOnNewDocument', { source: s.init });
  if (s.nav) { await cmd('Page.navigate', { url: s.nav }); }
  if (s.wait) await sleep(s.wait);
  if (s.eval) { const e = await cmd('Runtime.evaluate', { expression: s.eval, returnByValue: true, awaitPromise: true }); console.log('eval:', s.label ?? s.eval.slice(0, 60), '=>', JSON.stringify(e.result?.value ?? e.exceptionDetails?.exception?.description ?? e).slice(0, 400)); }
  if (s.key) { const k = { code: s.key, key: s.key === 'Space' ? ' ' : s.key.replace('Key', '').toLowerCase() }; if (s.hold !== 'up') await cmd('Input.dispatchKeyEvent', { type: 'keyDown', ...k }); if (s.hold) { if (s.hold === 'up') await cmd('Input.dispatchKeyEvent', { type: 'keyUp', ...k }); } else { await sleep(s.ms ?? 80); await cmd('Input.dispatchKeyEvent', { type: 'keyUp', ...k }); } }
  if (s.mouse) {
    const x = s.x ?? w / 2, y = s.y ?? h / 2, b = s.button ?? 'left';
    if (s.mouse === 'move') await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
    if (s.mouse === 'down' || s.mouse === 'click') await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: b, buttons: b === 'right' ? 2 : 1, clickCount: 1 });
    if (s.mouse === 'click') await sleep(s.ms ?? 60);
    if (s.mouse === 'up' || s.mouse === 'click') await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: b, buttons: 0, clickCount: 1 });
  }
  if (s.shot) { const r = await cmd('Page.captureScreenshot', { format: 'png' }); writeFileSync(s.shot, Buffer.from(r.data, 'base64')); console.log('saved', s.shot); }
}
console.log('errors:', errs);
cmd('Browser.close'); await Promise.race([new Promise((r) => ch.once('exit', r)), sleep(3000)]); ws.close(); ch.kill('SIGKILL');
process.exit(0);
