// Mode7craft front-end: WebGPU renderer + input. World + game logic live in g.wasm.
const $ = (s) => document.querySelector(s);
const cv = $('#c'), hint = $('#h');
const fail = (m) => { if ($('#e').style.display === 'flex') return; $('#e').textContent = m; $('#e').style.display = 'flex'; };
// visible (non-fatal) GPU/JS error strip, so a problem never hides behind a silent black canvas
const warn = (m) => {
  let b = $('#w'); if (!b) { b = document.createElement('div'); b.id = 'w'; b.style.cssText = 'position:fixed;left:8px;right:8px;top:calc(8px + env(safe-area-inset-top));z-index:8;background:rgba(110,16,16,.88);color:#fff;font:700 11px/1.4 ui-monospace,Menlo,monospace;padding:6px 10px;white-space:pre-wrap;word-break:break-word;pointer-events:none'; document.body.append(b); }
  m = String(m).split('\n')[0].slice(0, 200); const L = b.textContent ? b.textContent.split('\n') : [];
  if (!L.includes(m)) b.textContent = [...L, m].slice(-4).join('\n');
  clearTimeout(warn.t); warn.t = setTimeout(() => b.remove(), 20000);
};
addEventListener('error', (e) => warn('JS: ' + e.message));
addEventListener('unhandledrejection', (e) => warn('JS: ' + (e.reason?.message ?? e.reason)));
const wasmP = WebAssembly.instantiateStreaming(fetch('g.wasm'), { env: { msin: Math.sin, mcos: Math.cos, msqrt: Math.sqrt } });
(async () => {
  if (!navigator.gpu) return fail('Spelet kr\u00e4ver WebGPU. Prova Chrome/Edge 113+ eller Safari 26+ (iOS 26).');
  const ad = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!ad) return fail('WebGPU finns men ingen grafikadapter hittades.');
  // v13.1: GPU timestamps for the Info overlay when the adapter has them (plain device if that request fails)
  const dev = await (ad.features?.has('timestamp-query') ? ad.requestDevice({ requiredFeatures: ['timestamp-query'] }).catch(() => ad.requestDevice()) : ad.requestDevice());
  dev.addEventListener('uncapturederror', (e) => { console.error(e.error.message); warn('GPU: ' + e.error.message); });
  dev.lost.then((i) => fail('GPU device lost (' + i.reason + '): ' + i.message + ' \u2013 ladda om sidan.'));
  // adapters that cannot use storage buffers in the fragment stage (WebGPU compat-style limits): HQ needs them
  // there (sun-shadow cache). Undefined (e.g. Safari) = core = fine.
  const noFS = dev.limits.maxStorageBuffersInFragmentStage === 0;
  const { instance } = await wasmP; const X = instance.exports;
  const mem = () => X.memory.buffer; let migrated = 0;
  const N = 256, NZ = 16, ON = 128;   // v11: 256x256 island (ON = pre-v11 size)
  const qs = new URLSearchParams(location.search);
  // ?legacy: the pre-v11 128 island in the world corner (same coordinates as v10, for diffing)
  const genW = () => X.gen(1337, N);
  genW();
  const edits = new Map();
  // exact GPU memory bookkeeping (m7.gpuMem()): every texture/buffer we create, minus destroyed ones
  const gmem = new Map(), BPP = { r8uint: 1, r16uint: 2, rgba8unorm: 4, bgra8unorm: 4, rgba16float: 8, depth32float: 4, rgb10a2unorm: 4 };
  for (const [f, sz] of [['createTexture', (d) => d.size[0] * (d.size[1] || 1) * (d.size[2] || 1) * BPP[d.format]], ['createBuffer', (d) => d.size]]) {
    const o = dev[f].bind(dev); dev[f] = (d) => { const r = o(d), od = r.destroy.bind(r); gmem.set(r, [d.label || d.format || 'buffer', sz(d)]); r.destroy = () => { gmem.delete(r); od(); }; return r; };
  }
  const ctx = cv.getContext('webgpu'), fmt = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device: dev, format: fmt, alphaMode: 'opaque' });
  const T = GPUTextureUsage;
  // GPU world data (v11, packed): vox = 4 bits per voxel (2 per r8 texel along x), hm = r16 per column
  // (terrain height | top-of-anything height << 5 | top block id << 10, for water and the far heightmap
  // march), occ = 1 byte per 4x4x4 brick (any visible block) for empty-space skipping in the DDA
  const vox = dev.createTexture({ label: 'vox', size: [N / 2, N, NZ], dimension: '3d', format: 'r8uint', usage: T.TEXTURE_BINDING | T.COPY_DST });
  const hm = dev.createTexture({ label: 'hm', size: [N, N], format: 'r16uint', usage: T.TEXTURE_BINDING | T.COPY_DST });
  const occT = dev.createTexture({ label: 'occ', size: [N / 4, N / 4, NZ / 4], dimension: '3d', format: 'r8uint', usage: T.TEXTURE_BINDING | T.COPY_DST });
  const W8 = () => new Uint8Array(mem(), X.world_ptr(), N * N * NZ), H8 = () => new Uint8Array(mem(), X.height_ptr(), N * N);
  const hmCol = (w, h, x, y) => { let z = NZ - 1; for (; z >= 0; z--) { const b = w[(z * N + y) * N + x]; if (b && b !== 8) break; } return h[y * N + x] | (z + 1) << 5 | (z >= 0 ? w[(z * N + y) * N + x] : 0) << 10; };
  const NOOCC = qs.get('occ') === '0';   // debug: ?occ=0 marks every brick occupied (no empty-space skipping)
  const brick = (w, bx, by, bz) => { if (NOOCC) return 1; for (let z = bz * 4; z < bz * 4 + 4; z++) for (let y = by * 4; y < by * 4 + 4; y++) for (let x = bx * 4; x < bx * 4 + 4; x++) { const b = w[(z * N + y) * N + x]; if (b && b !== 8) return 1; } return 0; };
  const uploadWorld = () => {
    const w = W8(), h = H8(), v = new Uint8Array(N * N * NZ / 2), m = new Uint16Array(N * N), o = new Uint8Array(N * N * NZ / 64);
    for (let i = 0; i < v.length; i++) v[i] = w[2 * i] | w[2 * i + 1] << 4;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) m[y * N + x] = hmCol(w, h, x, y);
    for (let z = 0; z < NZ / 4; z++) for (let y = 0; y < N / 4; y++) for (let x = 0; x < N / 4; x++) o[(z * N / 4 + y) * N / 4 + x] = brick(w, x, y, z);
    dev.queue.writeTexture({ texture: vox }, v, { bytesPerRow: N / 2, rowsPerImage: N }, [N / 2, N, NZ]);
    dev.queue.writeTexture({ texture: hm }, m, { bytesPerRow: N * 2 }, [N, N]);
    dev.queue.writeTexture({ texture: occT }, o, { bytesPerRow: N / 4, rowsPerImage: N / 4 }, [N / 4, N / 4, NZ / 4]);
  };
  uploadWorld();
  // partial upload: only the touched voxel pair, its column and its brick
  const touch1 = (x, y, z, id) => {
    const w = W8(), i = (z * N + y) * N + (x & ~1);
    dev.queue.writeTexture({ texture: vox, origin: [x >> 1, y, z] }, new Uint8Array([w[i] | w[i + 1] << 4]), {}, [1, 1, 1]);
    dev.queue.writeTexture({ texture: hm, origin: [x, y] }, new Uint16Array([hmCol(w, H8(), x, y)]), {}, [1, 1]);
    dev.queue.writeTexture({ texture: occT, origin: [x >> 2, y >> 2, z >> 2] }, new Uint8Array([brick(w, x >> 2, y >> 2, z >> 2)]), {}, [1, 1, 1]);
    edits.set((z * N + y) * N + x, id); lightsT = 0; bakeDirty = true;
  };
  // torches: nearest 32 to the player go to the uniform as point lights
  let lights = [], lightsT = 0;
  const ub = dev.createBuffer({ label: 'uniforms', size: 544, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const tb = dev.createBuffer({ label: 'uniforms', size: 1024, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const bb = dev.createBuffer({ label: 'uniforms', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  // render distance 'Sikt': far-plane scale, and the HQ sun-shadow cache window (WS x WS columns around the view)
  const FOGS = +qs.get('fogs') || 0.55;
  const SIKT = [{ m: 0.6, ws: 128 }, { m: 1, ws: N }, { m: 2.5, ws: N }];
  const vq = (qs.get('view') || '').toLowerCase();
  let sikt = +({ kort: 0, short: 0, normal: 1, lang: 2, 'l\u00e5ng': 2, long: 2 }[vq] ?? (vq || localStorage.getItem('grm-view') || 1)) % 3 || 0;
  // HQ sun-shadow cache (2 bits per cell of the window: shadow / lit / unknown -> per-pixel rays); HQ only, Standard binds a stub
  const sc0 = dev.createBuffer({ label: 'shadowcache', size: 16, usage: GPUBufferUsage.STORAGE });
  let scb = null, WS = 0, wx = 0, wy = 0, bakedW = '';
  const scAlloc = () => {
    const ws = hq ? SIKT[sikt].ws : 0; if (ws === WS) return; scb?.destroy(); scb = null; WS = ws; bakedW = ''; if (Q) Q.bg = null;
    if (ws) { scb = dev.createBuffer({ label: 'shadowcache', size: ws * ws * NZ / 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); dev.queue.writeBuffer(scb, 0, new Uint8Array(ws * ws * NZ / 4).fill(0xaa)); }
  };
  let sunD = [0, 0, 1], bakedL = null, bakeDirty = true, bakes = 0;
  // v10.1: no pipeline-overridable `constants` at all. Safari/WebKit before mid-2026 silently drops every draw of a
  // render pipeline that gets a constant one of its entry points does not use (v10 passed them to the vertex stage
  // too, and 'vs' uses none -> black screen on iOS 26). Instead each variant bakes its values into the WGSL source:
  // `override X = d;` becomes `const X = v;` (same value, same code), one shader module per variant.
  const spec = (code, c = {}) => code.replace(/override\s+(\w+)\s*=\s*([^;]+);/g, (_, k, d) => `const ${k}=${k in c ? (/^(true|false)$/.test(d.trim()) ? String(!!c[k]) : c[k]) : d};`);
  const mods = new Map();
  const mod = (code) => {
    if (!mods.has(code)) { const m = dev.createShaderModule({ code }); mods.set(code, m); m.getCompilationInfo?.().then((i) => i.messages.forEach((x) => { console.warn(x.type, x.lineNum, x.message); if (x.type === 'error') warn(`WGSL ${x.lineNum}:${x.linePos} ${x.message}`); })); }
    return mods.get(code);
  };
  // pipeline errors are caught per pipeline (validation + internal scopes); tag says what to switch off if it fails
  let hqOff = noFS, leafOff = false;
  const guard = (tag, mkp) => {
    dev.pushErrorScope('internal'); dev.pushErrorScope('validation');
    const p = mkp(); const chk = (er) => er && fallback(tag, er.message);
    dev.popErrorScope().then(chk); dev.popErrorScope().then(chk); return p;
  };
  const mk = (code, f, e = 'fs', c, ds, v = 'vs', tag = 'base') => guard(tag, () => { const m = mod(spec(code, c)); return dev.createRenderPipeline({ layout: 'auto', vertex: { module: m, entryPoint: v }, fragment: { module: m, entryPoint: e, targets: [{ format: f }] }, depthStencil: ds ? { format: 'depth32float', depthWriteEnabled: true, depthCompare: ds } : undefined }); });
  const blit = mk(BLIT_WGSL, fmt), scP = {};
  // scene pipelines per (HQ, porous leaves): LEAF is a baked constant, so 'Block' compiles the exact old code
  const sceneP = (h, l) => scP[+h + 2 * l] ||= h ? mk(SCENE_WGSL, 'rgba16float', 'fs', { HQ: 1, LEAF: l }, 0, 'vs', 'hq') : mk(SCENE_WGSL, 'rgba8unorm', 'fs', { LEAF: l }, 0, 'vs', l ? 'leaf' : 'base');
  let SP;
  // HQ setting: same scene shader with the HQ override on (HDR target) + bloom + tonemap passes.
  // Built and allocated only when HQ is switched on; standard mode never touches any of it.
  // v13.1 Grafik = SNES / Standard / HQ ('s' / '0' / '1' in m7c-fx); v13's separate m7c-snes=1 and ?snes=1 mean SNES
  if (localStorage.getItem('grm-snes') === '1') localStorage.setItem('grm-fx', 's'); localStorage.removeItem('grm-snes');
  const fxq = qs.get('snes') === '1' ? 's' : qs.get('fx'), fx0 = fxq ?? localStorage.getItem('grm-fx') ?? '1'; let hq = !hqOff && fx0 === '1';
  const tq = qs.get('tod'); let tod = tq != null ? (isNaN(+tq) ? tq : +tq) : localStorage.getItem('grm-tod') || 'cyc', Q = null, bt, lt, bgB, bgO;
  const hqP = () => Q ||= { bake: guard('hq', () => dev.createComputePipeline({ layout: 'auto', compute: { module: mod(spec(SCENE_WGSL)), entryPoint: 'bake' } })), bloom: mk(HQ_WGSL, 'rgba16float', 'fb', 0, 0, 'vs', 'hq'), out: mk(HQ_WGSL, 'rgba8unorm', 'fo', 0, 0, 'vs', 'hq'), sm: dev.createSampler({ magFilter: 'linear', minFilter: 'linear' }) };
  const bgE = (p, r) => dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: r.map(([binding, resource]) => ({ binding, resource })) });
  const bgr = (p, r) => dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: r.map((resource, binding) => ({ binding, resource })) });
  // edges: 0 Pixel (classic), 1 Mjuka (edge-smoothing upscale), 2 Skarpa (near-native rays, art-size texels),
  // 3 SS+palett (v13: rays at 2x2 per classic pixel, box-filtered and snapped to the palette)
  const eq = qs.get('edge'); let edge = +(eq ?? localStorage.getItem('grm-edge') ?? 2) % 4 || 0, art = 0;
  // SNES-läge (v13): fixed 256x224 internal, integer-scaled with letterbox, 15-bit colour, 256-colour palette, HDMA fog
  // Info overlay setting (v13.1, ?info=1, m7c-info)
  const iq = qs.get('info'); let info = (iq ?? localStorage.getItem('grm-info') ?? '0') === '1';
  const infoEl = document.createElement('canvas'); infoEl.id = 'fi'; document.body.append(infoEl); infoEl.style.display = info ? 'block' : 'none';
  let snes = false, snap = null, palOff = false, PQ = null, bgQ, VR = [0, 0, 1, 1];
  const QB = new Float32Array(16), useQ = () => !palOff && (snes || edge === 3);
  // screen rect of the picture in CSS px (letterboxed in SNES-läge)
  const vrect = () => snes ? VR : [0, 0, innerWidth, innerHeight];
  // internal-pixel budget: Skarpa starts at 40% of its cap and dynamic resolution climbs while frames are fast
  // v13.2 HQ anti-aliasing (HQ + Skarpa, ?aa=0 = the v13.1 look): rays up to the native screen (4K cap), jittered,
  // resolved at screen resolution by a temporal pass (hq.wgsl 'ft'); dynamic resolution keeps the frame rate
  const aaq = qs.get('aa') !== '0'; let aaOff = false; const aaSharp = qs.get('sharp') !== '0';
  const aaOn = () => hq && edge === 2 && !snes && aaq && !aaOff && !hqOff;
  // v13.2.1 'Upplösning' (m7c-res, ?res=): a = Auto (dynamic), l/m/h = fixed ~0.5M/1M/2M rays, n = Native (screen, 4K cap).
  // Applies to Skarpa and SS+palett (Standard + HQ); Pixel/Mjuka keep their classic pixel size, SNES its 256x224.
  const RQ = { auto: 'a', low: 'l', lag: 'l', 'l\u00e5g': 'l', medium: 'm', medel: 'm', high: 'h', hog: 'h', 'h\u00f6g': 'h', native: 'n' };
  const rq = (qs.get('res') || '').toLowerCase(); let resv = RQ[rq] || ('almhn'.includes(rq) && rq.length === 1 ? rq : localStorage.getItem('grm-res') || 'a');
  const resOn = () => !snes && edge >= 2, resFix = () => resOn() && resv !== 'a' && !qs.has('area');
  // HQ AA resolve size cap (pixels): Auto resolves at most ~1440p-class 2.6M px, then a bilinear upscale to the screen
  const aaO = () => Math.max(1, Math.min(W * H, { a: 2.6e6, l: 1.5e6, m: 2.6e6, h: 4.2e6, n: 8.3e6 }[resv]));
  const fixLv = () => Math.min({ l: 5e5, m: 1e6, h: 2e6, n: 8.3e6 }[resv], aaOn() ? aaO() : W * H * (edge === 3 ? 4 : 1));
  const amax = () => aaOn() ? aaO() : edge === 2 || edge === 3 ? (hq ? 500000 : 1000000) : (hq ? 70000 : 115000) * (edge === 3 ? 4 : 1);
  // SS+palett (v13.1) starts at 60%: the classic grid at 720p, finer as dynamic resolution climbs
  const area0 = () => resFix() && W ? fixLv() : aaOn() ? (matchMedia('(pointer: coarse)').matches ? 2.5e5 : 5e5) : edge === 2 ? amax() * 0.4 : edge === 3 ? amax() * 0.6 : amax();
  let rt, sg, bg, W = 0, H = 0, px = 1, iw = 0, ih = 0, AREA = +qs.get("area") || area0(), cross = 0;
  // ordered 4x4 Bayer dithering to a limited palette in the upscale: 'auto' = HQ only, '1' on, '0' off
  const dq = qs.get('dither'); let dith = dq ?? localStorage.getItem('grm-dither') ?? '0';
  // leaves: 0 Block (old solid), 1 Löv (porous cutout leaves, the default). v12: the HQ leaf splats are gone;
  // old saved values ('auto', '2' = Löv+splats) mean Löv
  const lq = qs.get('leaf'); let leaf = lq ?? localStorage.getItem('grm-leaf') ?? '1';
  const leafM = () => leafOff || leaf === '0' ? 0 : 1;
  // SNES preset: Standard lighting, Pixel edges, Block leaves, Normal view, no dither (the 15-bit palette bands are
  // the look). The user's own choices are kept and come back when Grafik goes back to Standard/HQ.
  const snesSet = (on) => {
    if (on && !snap) { snap = { hq, edge, leaf, dith, sikt }; hq = false; edge = 0; leaf = '0'; dith = '0'; sikt = 1; }
    else if (!on && snap) { ({ hq, edge, leaf, dith, sikt } = snap); snap = null; }
    snes = on;
  };
  if (fx0 === 's') snesSet(true);
  const bset = () => { const f = (edge === 1 ? 1 : 0) + (dith === '1' || (dith === 'auto' && hq) ? 2 : 0); dev.queue.writeBuffer(bb, 0, new Float32Array([px, cross, art, f])); if (AA) dev.queue.writeBuffer(AA.bb, 0, new Float32Array([1 / AA.s, cross, art * px * AA.s, f + (aaSharp ? 4 : 0)])); };
  // AA state: screen-res history pair (rgb10a2, ping-pong), its bind groups, the resolve's uniforms, frame counter
  let AA = null, AP = null;
  const aaP = () => AP ||= { p: mk(HQ_WGSL, 'rgb10a2unorm', 'ft', 0, 0, 'vs', 'aa'), o: mk(BLIT_WGSL, fmt, 'fa', 0, 0, 'vs', 'aa') };
  const halton = (i, b) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };
  // v13 palette: 23 block/sky/sunset/skin colours x 11 shades (darker shades shift blue like the game's shadows) + black, grey, white,
  // all cut to 15 bits; the GPU turns it into the 15-bit -> nearest-colour table once, the first time it is needed
  const palette = () => {
    const o = new Float32Array(1024); let i = 0; const q = (v) => Math.round(Math.min(1, Math.max(0, v)) * 31) / 31;
    for (const h of [0x8fd24a, 0x66b232, 0x448c27, 0x86b83a, 0xa6d24e, 0x8a5a34, 0xd6c983, 0x959e9e, 0xebe7dc, 0xb8915a, 0x7a5230, 0xff9a2e, 0xffd65c, 0x3fa9c9, 0x2b3a8c, 0x8cb8eb, 0xc2dbf0, 0xe0a878, 0xc8443a, 0x9a52c8, 0xf0a088, 0x2a3a60, 0x9aa8cc])
      for (const b of [0.14, 0.23, 0.33, 0.43, 0.53, 0.63, 0.73, 0.83, 0.93, 1.03, 1.15]) {
        const t = Math.max(0, (0.8 - b) / 0.64);
        [h >> 16, (h >> 8) & 255, h & 255].forEach((c, j) => { o[i * 4 + j] = q(c / 255 * b * (1 - t * [0.24, 0.16, 0][j])); }); i++;
      }
    for (const v of [0, 0.5, 1]) { o.fill(v, i * 4, i * 4 + 3); i++; }
    return o;
  };
  const palP = () => PQ ||= guard('pal', () => {
    const fp = mk(BLIT_WGSL, 'rgba8unorm', 'fp', 0, 0, 'vs', 'pal'), p = mk(BLIT_WGSL, fmt, 'fq', 0, 0, 'vs', 'pal');
    const lut = dev.createTexture({ label: 'palette lut', size: [1024, 32], format: 'rgba8unorm', usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING });
    const pb = dev.createBuffer({ label: 'palette', size: 4096, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); dev.queue.writeBuffer(pb, 0, palette());
    const enc = dev.createCommandEncoder(), r = enc.beginRenderPass({ colorAttachments: [{ view: lut.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    r.setPipeline(fp); r.setBindGroup(0, bgE(fp, [[4, { buffer: pb }]])); r.draw(3); r.end(); dev.queue.submit([enc.finish()]); pb.destroy();
    return { p, lut, qb: dev.createBuffer({ label: 'blit2', size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }) };
  });
  const resize = () => {
    const d = Math.min(devicePixelRatio || 1, 3);
    W = Math.max(1, Math.round(innerWidth * d)); H = Math.max(1, Math.round(innerHeight * d));
    cv.width = W; cv.height = H;
    if (resFix()) AREA = fixLv(); else if (aaOn()) AREA = Math.min(AREA, aaO());
    px = Math.max(1, Math.round(Math.sqrt(W * H / AREA)));
    // Skarpa: fractional scale (up to native, capped by the pixel budget); art = the classic pixel size in internal pixels
    if (edge === 2) { px = Math.max(1, Math.sqrt(W * H / AREA)); art = Math.max(1, Math.round(Math.sqrt(W * H / (hq ? 70000 : 115000)))) / px; } else art = 0;
    // SS+palett: output pixels from a quarter of the budget, rays at half that size (art = 2 internal px)
    // v13.1: output pixels are a whole number o of screen pixels (1 = native) chosen from Skarpa's budget, so the
    // upscale is integer nearest; art stays the classic pixel size (crosshair, dither cells, far field)
    if (edge === 3) { px = Math.max(1, Math.ceil(Math.sqrt(4 * W * H / AREA) - 1e-6)) / 2; art = Math.max(1, Math.round(Math.sqrt(W * H / (hq ? 70000 : 115000)))) / px; }
    iw = Math.ceil(W / px); ih = Math.ceil(H / px);
    if (snes) {
      // SNES-läge: always 256x224, the largest integer scale that fits (fractional only below 1x), centred
      const k = Math.min(W / 256, H / 224); px = k >= 1 ? Math.floor(k) : k; art = 0; iw = 256; ih = 224;
      const ox = Math.floor((W - 256 * px) / 2), oy = Math.floor((H - 224 * px) / 2), cs = innerWidth / W;
      VR = [ox * cs, oy * cs, 256 * px * cs, 224 * px * cs]; QB.set([ox, oy], 0);
    }
    rt?.destroy(); bt?.destroy(); lt?.destroy(); bt = lt = null;
    const u = T.RENDER_ATTACHMENT | T.TEXTURE_BINDING;
    rt = dev.createTexture({ label: 'scene', size: [iw, ih], format: hq ? 'rgba16float' : 'rgba8unorm', usage: u | T.COPY_SRC });   // COPY_SRC: black-frame probe
    if (hq) hqP(); scAlloc(); SP = sceneP(hq, +(leafM() > 0));
    sg = bgE(SP, [[0, { buffer: ub }], [1, vox.createView()], [2, hm.createView()], [3, { buffer: tb }], [4, { buffer: scb || sc0 }], [8, occT.createView()]]);
    if (hq) Q.bg ||= bgE(Q.bake, [[0, { buffer: ub }], [1, vox.createView()], [7, { buffer: scb }]]);
    if (hq) {
      bt = dev.createTexture({ label: 'bloom', size: [Math.ceil(iw / 4), Math.ceil(ih / 4)], format: 'rgba16float', usage: u });
      lt = dev.createTexture({ label: 'tonemap', size: [iw, ih], format: 'rgba8unorm', usage: u });
      bgB = bgr(Q.bloom, [rt.createView()]); bgO = bgr(Q.out, [rt.createView(), bt.createView(), Q.sm]);
    }
    bg = bgr(blit, [(lt || rt).createView(), { buffer: bb }]);
    if (aaOn() && aaP() && !aaOff) {
      // resolve size: the screen scaled by sc (<= 1) to the option's pixel cap
      const sc = Math.min(1, Math.sqrt(aaO() / (W * H))), ow = Math.ceil(W * sc - 1e-6), oh = Math.ceil(H * sc - 1e-6);
      if (!AA || AA.w !== ow || AA.h !== oh) {
        AA?.t.forEach((t) => t.destroy());
        const t = [0, 1].map(() => dev.createTexture({ label: 'aa history', size: [ow, oh], format: 'rgb10a2unorm', usage: u | T.COPY_SRC }));
        AA = { t, w: ow, h: oh, s: sc, i: 0, n: 0, prev: null, ub: AA?.ub || dev.createBuffer({ label: 'uniforms', size: 160, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), bb: AA?.bb || dev.createBuffer({ label: 'uniforms', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }) };
        AA.bo = t.map((x) => bgE(AP.o, [[0, x.createView()], [1, { buffer: AA.bb }], [5, Q.sm]]));
      }
      // a new internal resolution keeps the history (it lives at screen resolution); a new screen size starts over
      // bg pair k: write history k, read history 1 - k
      AA.bt = [0, 1].map((k) => bgE(AP.p, [[2, Q.sm], [3, lt.createView()], [4, rt.createView()], [5, AA.t[1 - k].createView()], [6, { buffer: AA.ub }]]));
    } else if (AA) { AA.t.forEach((t) => t.destroy()); AA.ub.destroy(); AA.bb.destroy(); AA = null; }
    if (useQ() && palP() && !palOff) bgQ = bgE(PQ.p, [[0, (lt || rt).createView()], [1, { buffer: bb }], [2, PQ.lut.createView()], [3, { buffer: PQ.qb }]]);
    bset();
  };
  addEventListener('resize', resize); resize();

  // ---------- camera + views ----------
  // views cycle: chase -> first person -> top-down
  const VIEWS = [
    { name: 'chase', pitch: 0.62, tan: 0.27, dist: 30, fog: 1, lo: 0.3, hi: 1.45 },
    { name: 'first person', pitch: 0.08, tan: 0.62, dist: 0, fog: 1, lo: -1.45, hi: 1.45, fps: 1 },
    { name: 'top-down', pitch: 1.2, tan: 0.13, dist: 105, fog: 0, lo: 0.3, hi: 1.45 }];
  let view = 1, yaw = Math.PI / 2 + (+qs.get('r') || 0), pitch = VIEWS[view].pitch, zoom = +qs.get('z') || 1, cz = 0, mode = 'kb', run = false;
  const cam = { o: [0, 0, 0], F: [1, 0, 0], R: [0, 1, 0], Up: [0, 0, 1], tan: 0.3 };
  const keys = new Set();

  // ---------- hotbar + block editing ----------
  const REACH = 6, P = new Int32Array(mem(), X.pick_ptr(), 6), st = new Float32Array(mem(), X.state_ptr(), 16);
  const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
  // ray from the camera through a screen point (client px); null = crosshair/centre
  const screenRay = (cx, cy) => {
    const v = vrect(), ax = iw / ih, ux = cx == null ? 0 : ((cx - v[0]) / v[2]) * 2 - 1, uy = cy == null ? 0 : ((cy - v[1]) / v[3]) * 2 - 1;
    const nx = ux * ax * cam.tan, ny = -uy * cam.tan;
    return norm([0, 1, 2].map((k) => cam.F[k] + cam.R[k] * nx + cam.Up[k] * ny));
  };
  // targeting: returns {b:[x,y,z], n:[nx,ny,nz]} within reach of the player, or null
  const target = (how, cx, cy) => {
    let o, d, md;
    if (how === 'front') { o = [st[0], st[1], st[2] + 1.4]; d = norm([st[4], st[5], -0.75]); md = 4.5; }
    else { o = cam.o; d = screenRay(cx, cy); md = VIEWS[view].fps ? REACH : 400; }
    if (!X.pick(o[0], o[1], o[2], d[0], d[1], d[2], md)) return null;
    const b = [P[0], P[1], P[2]], n = [P[3], P[4], P[5]];
    if (Math.hypot(b[0] + 0.5 - st[0], b[1] + 0.5 - st[1], b[2] + 0.5 - st[2] - 1.4) > REACH) return null;
    return { b, n };
  };
  // break particles (simulated here, drawn as tiny analytic cubes in the shader)
  const parts = []; let partId = 1;
  const act = (t) => {
    if (!t) return 0;
    const [x, y, z] = t.b;
    const old = X.break_block(x, y, z);
    if (!old) return 0;
    touch1(x, y, z, 0); partId = old; parts.length = 0;
    for (let i = 0; i < 8; i++) parts.push({ p: [x + 0.5, y + 0.5, z + 0.5], v: [(Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, Math.random() * 5 + 2], life: 0.55 + Math.random() * 0.25 });
    return old;
  };
  let hl = null;
/*GAME*/

  // ---------- settings panel: Grafik Standard/HQ, Tid (HQ sun), Kanter, Värld (actions) ----------
  const panel = $('#s'); let row = 0, aSel = 0;
  const opened = () => panel.classList.contains('on');
  const syncPanel = () => {
    panel.querySelectorAll('i').forEach((e) => e.classList.toggle('on', e.dataset.v === String({ fx: snes ? 's' : +hq, info: +info, tts: +tts.on, tod, edge, dith, sikt, leaf: leafM(), res: resv }[e.dataset.k])));
    panel.querySelectorAll('p').forEach((e, i) => { e.classList.toggle('f', i === row); e.classList.toggle('x', (snes && !!e.querySelector('[data-k="tod"],[data-k="edge"],[data-k="dith"],[data-k="leaf"],[data-k="sikt"]')) || (!resOn() && !!e.querySelector('[data-k="res"]'))); });
    panel.querySelectorAll('[data-a]').forEach((e) => e.classList.toggle('on', acts(row)[aSel] === e));
  };
  const ACT = {};
  const rows = () => [...panel.querySelectorAll('p')], acts = (r) => [...(rows()[r]?.querySelectorAll('[data-a]') || [])];
  const runAct = () => ACT[acts(row)[aSel].dataset.a]();
  const setOpt = (k, v) => {
    if (k === 'fx') {
      const s = v === 's' && !palOff, h = v === '1' && !hqOff;
      if (s !== snes || (!s && h !== hq)) { if (s !== snes) snesSet(s); if (!s) hq = h; localStorage.setItem('grm-fx', s ? 's' : +hq); AREA = area0(); slow = fast = 0; ceil = 1e9; resize(); }
    }
    else if (snes && 'tod edge dith leaf sikt'.includes(k)) return syncPanel();   // locked by the SNES preset
    else if (k === 'info') { info = v === '1'; localStorage.setItem('grm-info', v); infoEl.style.display = info ? 'block' : 'none'; }
    else if (k === 'leaf') { leaf = v; localStorage.setItem('grm-leaf', v); resize(); }
    else if (k === 'dith') { dith = v; localStorage.setItem('grm-dither', v); bset(); }
    else if (k === 'edge') { if (edge !== +v) { edge = +v; localStorage.setItem('grm-edge', v); AREA = area0(); slow = fast = 0; ceil = 1e9; resize(); } }
    else if (k === 'sikt') { sikt = +v; localStorage.setItem('grm-view', v); resize(); }
    else if (k === 'res') { if (!resOn()) return syncPanel(); resv = v; localStorage.setItem('grm-res', v); AREA = area0(); slow = fast = 0; ceil = 1e9; Object.assign(drs, { ok: 0, ceil: 1e9, w: 0, t: 0, d: [] }); resize(); }
    else if (k === 'tts') ttsSet(v === '1');
    else { tod = v; localStorage.setItem('grm-tod', v); }
    syncPanel();
  };
  // automatic fallback (this session only, nothing saved): a failed pipeline switches off just that feature;
  // a scene that renders pure black steps down HQ -> Standard -> Block leaves -> Pixel edges
  const fallback = (tag, why) => setTimeout(() => {
    console.warn('fallback', tag, why);
    if (tag === 'black') tag = hq ? 'hq' : leafM() ? 'leaf' : edge ? 'edge' : 'base';
    if (tag === 'hq' && !hqOff) { hqOff = true; hq = false; AREA = area0(); slow = fast = 0; ceil = 1e9; }
    else if (tag === 'leaf' && !leafOff) leafOff = true;
    else if (tag === 'edge' && edge) { edge = 0; AREA = area0(); slow = fast = 0; ceil = 1e9; }
    else if (tag === 'aa' && !aaOff) { aaOff = true; AREA = area0(); slow = fast = 0; ceil = 1e9; }
    else if (tag === 'pal' && !palOff) { palOff = true; snesSet(false); if (edge === 3) edge = 2; AREA = area0(); slow = fast = 0; ceil = 1e9; }
    else if (tag === 'base') return fail('Grafiken kunde inte startas (WebGPU): ' + why);
    else return;
    warn(`Grafik: ${{ hq: 'HQ', aa: 'HQ-kantutj\u00e4mning', leaf: 'l\u00f6vm\u00f6nster', edge: 'skarpa kanter', pal: 'SNES-l\u00e4ge/SS+palett' }[tag]} fungerar inte h\u00e4r och st\u00e4ngdes av (${String(why).slice(0, 160)})`);
    resize(); syncPanel();
  });
  // black-frame probe, once per (HQ, leaves, edges) combination: reads 3 short rows of the scene target.
  // A pipeline that WebKit silently refuses to draw leaves the clear colour (0,0,0) everywhere.
  const probed = new Set(); let probing = false, pf = 0, drawn = null;
  // HQ AA: the same check once on the resolved screen-res history (a silently dropped resolve = black screen)
  let aaProbed = false;
  const probeAA = async () => {
    if (aaProbed || !AA || AA.n < 4) return; aaProbed = true;
    const t = AA.t[AA.i], w = Math.min(AA.w, 64), buf = dev.createBuffer({ size: 768, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), enc = dev.createCommandEncoder();
    for (let j = 0; j < 3; j++) enc.copyTextureToBuffer({ texture: t, origin: [(AA.w - w) >> 1, Math.min(AA.h - 1, AA.h * (j + 1) >> 2)] }, { buffer: buf, offset: j * 256, bytesPerRow: 256 }, [w, 1]);
    dev.queue.submit([enc.finish()]);
    try { await buf.mapAsync(GPUMapMode.READ); const a = new Uint32Array(buf.getMappedRange()); let lit = 0; for (let j = 0; j < 3; j++) for (let i = 0; i < w; i++) lit += !!(a[j * 64 + i] & 0x3fffffff); buf.unmap(); if (lit < w * 3 / 4 && AA) fallback('aa', 'svart bild'); } catch {} finally { buf.destroy(); }
  };
  const probe = async () => {
    if (G.ph !== 'night' && G.ph !== 'dig') return;   // the barrow is meant to be black
    probeAA();
    // skip if the target was re-created after the last draw (dynamic resolution / settings), it is still empty
    const key = [hq, leafM(), edge].join(); if (probing || probed.has(key) || rt !== drawn) return; probing = true; probed.add(key);
    try {
    const h = hq, b = h ? 8 : 4, w = Math.min(iw, 64), x = (iw - w) >> 1, buf = dev.createBuffer({ size: 1536, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = dev.createCommandEncoder();
    for (let j = 0; j < 3; j++) enc.copyTextureToBuffer({ texture: rt, origin: [x, Math.min(ih - 1, ih * (j + 1) >> 2)] }, { buffer: buf, offset: j * 512, bytesPerRow: 512 }, [w, 1]);
    dev.queue.submit([enc.finish()]);
    try {
      await buf.mapAsync(GPUMapMode.READ); const a = h ? new Uint16Array(buf.getMappedRange()) : new Uint8Array(buf.getMappedRange()); let lit = 0;
      for (let j = 0; j < 3; j++) for (let i = 0; i < w; i++) { let v = 0; for (let c = 0; c < 3; c++) v |= a[(j * 512 + i * b) / (h ? 2 : 1) + c] & (h ? 0x7fff : 255); lit += !!v; }
      // a real frame (sky, ground, even night) has colour almost everywhere
      buf.unmap(); if (lit < w * 3 / 4 && key === [hq, leafM(), edge].join()) fallback('black', 'svart bild');
    } catch (e) { console.warn('probe', e); }
    buf.destroy();
    } finally { probing = false; }
  };
  const togglePanel = () => { if (panel.classList.toggle('on') && document.pointerLockElement) document.exitPointerLock(); syncPanel(); };
  const stepOpt = (dir) => {
    const a = acts(row).length; if (a) { aSel = (aSel + dir + a) % a; return syncPanel(); }
    if (rows()[row].classList.contains('x')) return;
    const o = [...panel.querySelectorAll('p')[row].querySelectorAll('i')], i = o.findIndex((e) => e.classList.contains('on')), e = o[(i + dir + o.length) % o.length]; setOpt(e.dataset.k, e.dataset.v);
  };
  const moveRow = (dir) => { const n = rows().length; row = (row + dir + n) % n; aSel = 0; syncPanel(); };
  const enter = () => (acts(row).length ? runAct() : stepOpt(1));
  panel.addEventListener('click', (e) => { const d = e.target.dataset; if (d.k) { row = rows().indexOf(e.target.closest('p')); setOpt(d.k, d.v); } if (d.a) { row = rows().indexOf(e.target.closest('p')); aSel = acts(row).indexOf(e.target); syncPanel(); ACT[d.a](); } });
  $('#g').addEventListener('click', togglePanel);
  for (const el of [panel, $('#g')]) el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
  syncPanel();

  // ---------- keyboard + mouse ----------
  let jumpQ = false;
  addEventListener('keydown', (e) => {
    setMode('kb');
    if (e.code === 'KeyG' && !e.repeat) return togglePanel();
    if (opened()) {
      const m = { ArrowUp: () => moveRow(-1), ArrowDown: () => moveRow(1), ArrowLeft: () => stepOpt(-1), ArrowRight: () => stepOpt(1), Enter: enter, Escape: togglePanel }[e.code];
      if (m) { m(); e.preventDefault(); return; }
    }
    keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'Space') { jumpQ = true; e.preventDefault(); }
    gKey(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  const look = (dx, dy) => { if (gLook(dx)) return; yaw -= dx; pitch = Math.min(VIEWS[view].hi, Math.max(VIEWS[view].lo, pitch + dy)); };
  const locked = () => document.pointerLockElement === cv;
  addEventListener('contextmenu', (e) => { if (!e.target.closest?.('#s,#g')) e.preventDefault(); });
  // window-level so a click counts in every pointer-lock state and whatever HUD element is under the cursor;
  // UI (settings, gear, start/end screen, touch buttons) keeps its own clicks
  addEventListener('mousedown', (e) => {
    if (e.target.closest?.('#s,#g,#st,#t')) return;
    setMode('kb');
    if (!locked()) cv.requestPointerLock?.()?.catch?.(() => {});
    if (e.button === 0 || e.button === 2) gKey(e.button === 2 ? 'Mouse2' : 'Mouse0');
    if (e.button === 2) keys.add('Mouse2');
  });
  addEventListener('mouseup', (e) => { if (e.button === 2) keys.delete('Mouse2'); });
  addEventListener('mousemove', (e) => { if (locked()) look(e.movementX * 0.004, e.movementY * 0.003); else gLook(e.movementX * 0.004); });
  document.addEventListener('pointerlockchange', () => { if (!locked()) keys.delete('Mouse2'); });

  // ---------- touch ----------
  const stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 }, looks = new Map();
  const knob = $('#k'), base = $('#b');
  const tstart = (e) => {
    setMode('touch');
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth * 0.45 && stick.id === null) {
        Object.assign(stick, { id: t.identifier, ox: t.clientX, oy: t.clientY, x: 0, y: 0 });
        base.style.cssText = `display:block;left:${t.clientX}px;top:${t.clientY}px`; knob.style.transform = '';
      } else looks.set(t.identifier, { x: t.clientX, y: t.clientY });
    }
    e.preventDefault();
  };
  const tmove = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === stick.id) {
        let dx = t.clientX - stick.ox, dy = t.clientY - stick.oy; const l = Math.hypot(dx, dy), R = 50;
        if (l > R) { dx *= R / l; dy *= R / l; }
        stick.x = dx / R; stick.y = -dy / R; knob.style.transform = `translate(${dx}px,${dy}px)`;
      } else if (looks.has(t.identifier)) {
        const p = looks.get(t.identifier);
        look((t.clientX - p.x) * 0.008, (t.clientY - p.y) * 0.006);
        p.x = t.clientX; p.y = t.clientY;
      }
    }
    e.preventDefault();
  };
  const tend = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === stick.id) { stick.id = null; stick.x = stick.y = 0; base.style.display = 'none'; }
      looks.delete(t.identifier);
    }
  };
  cv.addEventListener('touchstart', tstart, { passive: false });
  addEventListener('touchmove', tmove, { passive: false });
  addEventListener('touchend', tend); addEventListener('touchcancel', tend);
  const btn = (id, f, up) => { $(id).addEventListener('touchstart', (e) => { f(); e.preventDefault(); e.stopPropagation(); }, { passive: false }); if (up) $(id).addEventListener('touchend', up); };
  btn('#j', () => gKey('KeyE')); btn('#a', () => gKey('Mouse0')); btn('#m', () => { keys.add('Mouse2'); gKey('Mouse2'); }, () => keys.delete('Mouse2'));
  if (matchMedia('(pointer: coarse)').matches) setMode('touch');
  const prevBtn = []; let trig = [0, 0];
  const dz = (v) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);

  // ---------- frame ----------
  const U = new Float32Array(136), TLB = new Float32Array(256);
  let last = performance.now(), acc = 0, frames = 0, slow = 0, fast = 0, ceil = 1e9, warm = 0; const fixedArea = qs.has('area');
  // debug: ?p=x,y teleport, ?t=seconds time offset, ?pt=pitch
  if (qs.get('p')) { const [x, y] = qs.get('p').split(',').map(Number); const hm8 = H8(); st[0] = x + 0.5; st[1] = y + 0.5; st[2] = hm8[y * N + x] + 2; }
  if (qs.get('pt')) pitch = +qs.get('pt');
  let t0 = +qs.get('t') || 0;
  // HQ sun: 'day' = the classic fixed sun; 'eve' = golden hour; 'cyc' = 4 min day/night; ?tod=hours
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const sun = (time) => {
    const h = tod === 'day' ? 14 : tod === 'eve' ? 17.4 : tod === 'cyc' ? (14 + time / 10) % 24 : tod;
    const a = (h - 6) / 12 * Math.PI, el = Math.asin(0.866 * Math.sin(a)), az = 2.44 + (h - 14) * 0.26;
    let d = tod === 'day' ? [-0.5, 0.42, 0.757] : [Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)];
    const z = d[2], k = sm(-0.02, 0.45, z), n = z < -0.06;
    const mx = (p, q, t) => p.map((x, i) => x + (q[i] - x) * t);
    if (n) d = d.map((x) => -x);   // night: the moon, opposite the sun
    const c = n ? [0.05, 0.065, 0.13] : mx([1.0, 0.36, 0.1], [1.5, 1.44, 1.32], k).map((x) => x * sm(-0.06, 0.06, z));
    const sky = n ? [0.005, 0.008, 0.02] : mx([0.1, 0.1, 0.16], [0.17, 0.23, 0.33], k).map((x) => x * (0.25 + 0.75 * sm(-0.1, 0.2, z)));
    return [d, c, sky, n ? 0.06 : 0.12 + 0.88 * sm(-0.05, 0.3, z)];
  };
  cz = st[2];
  const pass = (enc, v, pl, g, tw) => { const p = enc.beginRenderPass({ colorAttachments: [{ view: v.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }], timestampWrites: tw }); p.setPipeline(pl); p.setBindGroup(0, g); p.draw(3); p.end(); };
  const draw = (fb) => {
    const enc = dev.createCommandEncoder();
    // re-bake the sun-shadow cache only when the sun has moved > ~0.4 deg or the world changed
    U.set([wx, wy, WS], 81); dev.queue.writeBuffer(ub, 81 * 4, U, 81, 3);   // the window the bake below covers (also before the first frame)
    if (hq && (fb || bakeDirty || bakedW !== wx + ',' + wy || !bakedL || (sunD[0] * bakedL[0] + sunD[1] * bakedL[1] + sunD[2] * bakedL[2]) / Math.hypot(...sunD) / Math.hypot(...bakedL) < 0.999976)) {
      const c = enc.beginComputePass(); c.setPipeline(Q.bake); c.setBindGroup(0, Q.bg); c.dispatchWorkgroups(WS * WS * NZ / 1024); c.end();
      bakedL = sunD; bakedW = wx + ',' + wy; bakeDirty = false; bakes++;
    }
    const ts = (info || drsOn()) && tsInit() && !tsQ.busy ? tsQ : null;   // GPU time of scene .. final blit (Info overlay)
    if (AA) {
      // HQ AA: this frame's ray jitter (Halton 2,3, 16 frames) and the resolve's two cameras
      const n = AA.n++ % 16 + 1, jx = halton(n, 2) - 0.5, jy = halton(n, 3) - 0.5;
      dev.queue.writeBuffer(ub, 86 * 4, new Float32Array([jx + 2, jy]));
      const p2 = px * AA.s, c = [...cam.o, p2, ...cam.F, cam.tan, ...cam.R, iw / ih, ...cam.Up], e = [iw * p2, ih * p2];
      dev.queue.writeBuffer(AA.ub, 0, new Float32Array([...c, AA.prev ? 0 : 1, ...(AA.prev || c), 0, jx, jy, ...e, ...(AA.prev ? AA.pe : e), 0, 0]));
      AA.prev = c; AA.pe = e;
    }
    pass(enc, rt, SP, sg, ts ? { querySet: ts.q, beginningOfPassWriteIndex: 0 } : undefined);
    if (hq) { pass(enc, bt, Q.bloom, bgB); pass(enc, lt, Q.out, bgO); }
    const te = ts ? { querySet: ts.q, endOfPassWriteIndex: 1 } : undefined;
    if (AA) { const k = AA.i ^= 1; pass(enc, AA.t[k], AP.p, AA.bt[k]); pass(enc, ctx.getCurrentTexture(), AP.o, AA.bo[k], te); }
    else if (useQ()) pass(enc, ctx.getCurrentTexture(), PQ.p, bgQ, te); else pass(enc, ctx.getCurrentTexture(), blit, bg, te);
    if (ts) { enc.resolveQuerySet(ts.q, 0, 2, ts.rb, 0); enc.copyBufferToBuffer(ts.rb, 0, ts.mb, 0, 16); }
    dev.queue.submit([enc.finish()]); drawn = rt;
    if (ts) { ts.busy = true; ts.mb.mapAsync(GPUMapMode.READ).then(() => { const a = new BigUint64Array(ts.mb.getMappedRange()); const d = Number(a[1] - a[0]) / 1e6; ts.mb.unmap(); if (d > 0 && d < 1000) { drs.gs += d; drs.gn++; ts.s += d; ts.n++; } ts.busy = false; }, () => { ts.busy = false; }); }
  };
  // test hook: mean GPU frame time (ms) over n frames, each awaited to completion
  const bench = async (n, fb) => { await dev.queue.onSubmittedWorkDone(); const t = Date.now(); for (let i = 0; i < n; i++) { draw(fb); await dev.queue.onSubmittedWorkDone(); } return { ms: (Date.now() - t) / n, iw, ih, hq }; };
  let ferr = 0;
  // v13.2.1 HQ AA Auto resolution: judged every 10 frames against the display refresh (fastest steady frame
  // interval seen, 60 Hz if never faster). With GPU timestamps: rays scaled so the GPU frame fits ~80% of a refresh
  // (down at once, up by at most 20% per window); without: >15% over the refresh -> -30% at once (and that level
  // becomes a ceiling for 20 s), at the refresh for ~2 s -> +12%.
  const drs = { d: [], t: 0, gs: 0, gn: 0, w: 0, ok: 0, ceil: 1e9, ct: 0, P: 16.7 };
  const drsOn = () => !!AA && resv === 'a' && !qs.has('area');
  const drsAA = (ms) => {
    const D = drs.d; D.push(ms); drs.t += ms; if (D.length < 10 && (drs.t < 250 || D.length < 2)) return;   // 10 frames or 1/4 s
    D.sort((a, b) => a - b); const f = D[D.length >> 1], q = D[1], n = D.length; D.length = 0;
    const g = drs.gn ? drs.gs / drs.gn : 0; drs.gs = drs.gn = 0;
    if ((drs.w += drs.t) < 1500) { drs.t = 0; return; } drs.t = 0;   // first 1.5 s: pipeline compile, world upload
    drs.P = Math.max(6.9, Math.min(16.7, Math.min(drs.P, q < 15.5 ? q * 1.02 : 16.7)));
    const P = drs.P, lo = 1e5, hi = aaO(); let A = AREA;
    if ((drs.ct += f * n) > 20000) { drs.ct = 0; drs.ceil *= 1.15; }
    if (g) { const r = P * 0.8 / g; if (r < 0.97) A *= Math.max(0.5, r * 0.95); else if (r > 1.15 && f < P * 1.1) A *= Math.min(1.2, r * 0.92); }
    else if (f > P * 1.15) { drs.ceil = AREA * 0.95; A *= 0.7; drs.ok = 0; }
    else if (f < P * 1.05 && ++drs.ok >= 10) { A = Math.min(A * 1.12, drs.ceil); drs.ok = 0; }
    A = Math.max(lo, Math.min(hi, A));
    if (Math.abs(A - AREA) > AREA * 0.06) { AREA = A; resize(); }
  };
  // v13.1 Info overlay (Inställningar > Info, ?info=1): fps, frame ms, CPU ms (tick), GPU ms (timestamp queries,
  // only when the device has them), GPU memory and internal resolution, 4x per second. Off = nothing measured.
  let tsQ = null, iT = 0, iN = 0, iF = 0, iC = 0;
  const tsInit = () => tsQ ??= dev.features.has('timestamp-query') ? { q: dev.createQuerySet({ type: 'timestamp', count: 2 }), rb: dev.createBuffer({ label: 'timestamps', size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }), mb: dev.createBuffer({ label: 'timestamps', size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), busy: false, ms: 0, n: 0, s: 0 } : false;
  const infoTick = (now, cpu) => {
    if (!iT) iT = now; iN++; iC += cpu;
    if (now - iT < 250) return;
    const sec = (now - iT) / 1000, g = tsQ && tsQ.n ? tsQ.s / tsQ.n : 0, mb = (m7.gpuMem().total / 1048576).toFixed(2);
    iF = iF ? iF * 0.5 + (iN / sec) * 0.5 : iN / sec;
    // same hard-edged pixel text as the nametags: white glyphs thresholded on a translucent black plate
    const L = [`${iF.toFixed(0)} FPS  ${(sec * 1000 / iN).toFixed(1)} ms`, `CPU ${(iC / iN).toFixed(1)} ms${tsQ ? `  GPU ${g.toFixed(1)} ms` : ''}`, `VRAM ${mb} MB`, `${iw}x${ih}${snes ? ' SNES' : ''}${AA ? ` \u2192 ${AA.w}x${AA.h} AA` : ''}`, `Uppl\u00f6sning ${resOn() ? { a: 'Auto', l: 'L\u00e5g', m: 'Medel', h: 'H\u00f6g', n: 'Native' }[resv] : snes ? 'SNES' : 'Pixel'}`];
    const x = infoEl.getContext('2d'), F = '10px ui-monospace,Menlo,monospace'; x.font = F;
    infoEl.width = Math.ceil(Math.max(...L.map((l) => x.measureText(l).width))) + 6; infoEl.height = L.length * 12 + 3;
    x.font = F; x.textBaseline = 'top'; x.fillStyle = '#fff'; L.forEach((l, i) => x.fillText(l, 3, 2 + i * 12));
    const d = x.getImageData(0, 0, infoEl.width, infoEl.height), a = d.data; for (let i = 0; i < a.length; i += 4) { const on = a[i + 3] > 96; a[i] = a[i + 1] = a[i + 2] = on ? 255 : 0; a[i + 3] = on ? 255 : 110; }
    x.putImageData(d, 0, 0);
    iT = now; iN = 0; iC = 0; if (tsQ) tsQ.n = tsQ.s = 0;
  };
  const frame = (now) => {
    const c0 = info ? performance.now() : 0;
    try { tick(now); if (++pf > 3) probe(); ferr = 0; if (info) infoTick(now, performance.now() - c0); }
    catch (e) { console.error(e); warn('Fel i ritningen: ' + e.message); if (++ferr > 60) return fail('Spelet stannade: ' + e.message); }
    requestAnimationFrame(frame);
  };
  const tick = (now) => {
    const rdt = (now - last) / 1000, dt = Math.min(0.05, rdt); last = now;
    let mx = 0, my = 0, jump = jumpQ; jumpQ = false;
    run = keys.has('ShiftLeft') || keys.has('ShiftRight');
    mx += (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    my += (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    for (const g of navigator.getGamepads?.() || []) {
      if (!g || !g.connected) continue;
      const a = g.axes, b = (i) => g.buttons[i]?.pressed, v = (i) => g.buttons[i]?.value || 0;
      const lx = dz(a[0] || 0), ly = dz(a[1] || 0), rx = dz(a[2] || 0), ry = dz(a[3] || 0);
      if (lx || ly || rx || ry || g.buttons.some((x) => x.pressed)) setMode('pad');
      mx += lx; my -= ly; look(rx * 2.6 * dt, ry * 1.6 * dt);
      const pr = (i) => b(i) && !prevBtn[i];
      if (pr(0)) { if (opened()) enter(); else gKey('KeyE'); }
      if (b(1) || b(10)) run = true;
      if (pr(9)) togglePanel();   // Start/Menu: settings; while open the D-pad edits it, B closes
      if (opened()) { if (pr(12)) moveRow(-1); if (pr(13)) moveRow(1); if (pr(14)) stepOpt(-1); if (pr(15)) stepOpt(1); if (pr(1)) togglePanel(); }
      if (v(7) > 0.5 && !trig[0]) gKey('Mouse0'); trig[0] = v(7) > 0.5;
      if (v(6) > 0.5) { if (!trig[1]) gKey('Mouse2'); keys.add('Mouse2'); } else if (trig[1]) keys.delete('Mouse2'); trig[1] = v(6) > 0.5;
      for (let i = 0; i < 16; i++) prevBtn[i] = b(i);
      break;
    }
    mx += stick.x; my += stick.y;
    if (Math.hypot(stick.x, stick.y) > 0.95) run = true;
    [mx, my, jump] = gStep(dt, mx, my, jump);
    X.step(dt, mx, my, yaw, (jump ? 1 : 0) | (run ? 2 : 0));
    gPost(dt);
    cz += (st[2] - cz) * Math.min(1, dt * 10);
    // camera orbiting the player (Mode 7 style); first person = eye height, dist 0
    const V = VIEWS[view], dist = V.dist * zoom;
    const cp = Math.cos(pitch), sp = Math.sin(pitch), fx = Math.cos(yaw), fy = Math.sin(yaw);
    const F = [fx * cp, fy * cp, -sp], R = [fy, -fx, 0], Up = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
    const tx = st[0], ty = st[1], tz = cz + 1.55 + G.cdz;
    const tanV = V.tan * Math.max(1, (ih / iw) * (V.fps ? 0.6 : 0.8));
    const far = (V.fps ? 64 : V.fog ? dist * 3.2 : dist * 6) * SIKT[sikt].m;
    // far field: past tH a block is ~1 art pixel -> 2.5D heightmap march (?hmk scales it; 0 = voxels only)
    const hmk = qs.has('hmk') ? +qs.get('hmk') : 1, tH = hmk ? ih / Math.max(art, 1) / (2 * tanV) / hmk : 1e9;
    // shadow-cache window: centred ahead of the camera, snapped to 16 blocks (re-bakes only when it moves)
    if (WS && WS < N) { const fl = Math.hypot(F[0], F[1]) || 1, k = Math.min(far, 60) * 0.4; wx = Math.max(0, Math.min(N - WS, Math.round((tx + F[0] / fl * k - WS / 2) / 16) * 16)); wy = Math.max(0, Math.min(N - WS, Math.round((ty + F[1] / fl * k - WS / 2) / 16) * 16)); } else wx = wy = 0;
    Object.assign(cam, { o: [tx - F[0] * dist, ty - F[1] * dist, tz - F[2] * dist], F, R, Up, tan: tanV });
    // highlight target: crosshair in FPS, pointer (mouse) or block in front (pad/keys/touch) elsewhere
    hl = gHL();
    // particles
    for (const q of parts) { q.life -= dt; q.v[2] -= 18 * dt; for (let k = 0; k < 3; k++) q.p[k] += q.v[k] * dt; }
    while (parts.length && parts[parts.length - 1].life <= 0) parts.pop();
    const tf0 = now / 1000 + t0; tod = G.tod;
    U.fill(0);
    U.set([iw, ih, now / 1000 + t0, tanV, ...cam.o, V.fog, ...F, far, ...R, iw / ih, ...Up, leafM(), st[0], st[1], st[2], 0, st[4], st[5], st[6], st[7], V.fps ? 1 : 0, 0, 0, 0]);
    U.set([tH, wx, wy, WS, FOGS], 80);   // edge fog over the last 45% of the view distance (?fogs = start fraction, 0.35 = v10)
    if (hl) U.set([...hl.b, 1], 32);
    gFrame(dt, tf0);
    U[39] = edge === 1 && !snes ? -1 : art;
    if (useQ()) {
      // SNES fog colour: the horizon sky (HQ: scaled by daylight, warmed by the sun near the horizon)
      const fc = hq ? (() => { const s = sun(now / 1000 + t0), w = Math.sqrt(s[3]); return [0.761, 0.859, 0.941].map((x, i) => Math.min(1, x * w + s[1][i] * 0.08 * (1 - s[3]))); })() : [0.761, 0.859, 0.941];
      QB.set([snes ? 2 : 1, dith === '1' || (dith === 'auto' && hq) ? 1 : 0, sp, cp, tanV, Math.max(0.5, cam.o[2] - st[2]), far, 0.3, V.fog ? 0.5 : 0, 0, ...fc], 2);
      dev.queue.writeBuffer(PQ.qb, 0, QB);
    }
    if (hq) { const [d, c, sky, w] = sun(tf0); U.set(sky, 29); U.set([...d, 0, ...c, w], 72); sunD = d; }
    // lights: hearth torches in the world (nearest first) + the game's lights (brand, barrow fire)
    if ((lightsT -= dt) <= 0 || !dt) {
      lightsT = 0.5; lights = [];
      const w = W8(); for (let z = 1; z < NZ; z++) for (let y = 120; y < 150; y++) for (let x = 110; x < 150; x++) if (w[(z * N + y) * N + x] === 8) lights.push([x + 0.5, y + 0.5, z + 0.72]);
      lights.sort((a, b) => Math.hypot(a[0] - st[0], a[1] - st[1]) - Math.hypot(b[0] - st[0], b[1] - st[1])).length = Math.min(lights.length, 24);
    }
    const tf = tf0, L = [...lights.map((l, i) => [...l, 0.85 + 0.15 * Math.sin(tf * 13 + i * 1.7) * Math.sin(tf * 7.3 + i)]), ...G.lights];
    U[38] = L.length; L.forEach((l, i) => TLB.set(l, i * 4));
    U[120] = G.props.length / 8; TLB.set(G.props, 128); U[121] = G.amb;
    dev.queue.writeBuffer(tb, 0, TLB);
    if (parts.length) { U.set([partId, 1], 36); parts.forEach((q, i) => U.set([...q.p, q.life > 0 ? 0.07 + 0.08 * Math.min(1, q.life * 2) : 0], 40 + i * 4)); }
    if ((V.fps | 0) !== cross) { cross = V.fps | 0; bset(); }
    dev.queue.writeBuffer(ub, 0, U);
    draw();
    acc += Math.min(rdt, 0.5); frames++;   // real frame time (dt is clamped for physics)
    if (drsOn()) drsAA(rdt * 1000);
    // adaptive resolution, checked every second: below ~45 fps for 2 s (or below ~20 fps at once) steps down;
    // ~55+ fps for 3 s steps up towards the mode's cap, never back above a level that was too slow
    if (acc > 1 && warm++ < 2) { acc = 0; frames = 0; }   // skip the first 2 s (pipeline compile, world upload)
    if (acc > 1) {
      const ft = acc / frames, lo = (hq ? 25000 : 45000) * (edge === 3 ? 4 : 1);
      if (snes || drsOn() || resFix()) { /* SNES-läge: fixed 256x224; HQ AA Auto: drsAA below; fixed Upplösning */ }
      else if (ft > 0.022 && AREA > lo) { fast = 0; if (ft > 0.05 || ++slow >= 2) { if (slow) ceil = AREA * 0.95; AREA = Math.max(lo, AREA * (ft > 0.05 ? 0.6 : 0.75)); resize(); slow = 0; } }
      else if (ft < 0.0185 && !fixedArea && AREA < Math.min(amax(), ceil) * 0.99) { slow = 0; if (++fast >= 3) { AREA = Math.min(AREA * 1.25, amax(), ceil); resize(); fast = 0; } }
      else slow = fast = 0;
      acc = 0; frames = 0;
    }
  };
  window.m7 = { X, bench, setOpt, togglePanel, get area() { return AREA; }, get res() { return resv; }, get aa() { return AA && [AA.w, AA.h, iw, ih]; }, gpuMem: () => { const o = {}; let t = 0; for (const [k, b] of gmem.values()) { o[k] = (o[k] || 0) + b; t += b; } const sw = W * H * 4 * 3; return { total: t, swapchain3: sw, all: t + sw, ...o }; } }; // handy for tests
  gInit();
  $('#l').remove();
  requestAnimationFrame(frame);
})().catch((e) => fail('Kunde inte starta: ' + e.message));
