  // ---------- Grettirs mörker, kapitel 1: Kárrs hög (Grettis saga kap. 18) ----------
  // Phases: title -> night (Vindheimr, the fire on the ness) -> dig (the barrow, day) -> down (rope) -> below
  // (the chamber, brand + darkness) -> fight (wrestling Kárr) -> behead -> out (rope, climb by hand) -> end
  const BX = 128, BY = 178, FX = 128, FY = 134, HX = 104, HY = 100;
  const G = { ph: 'title', tod: 23.4, amb: 0.08, fear: 0, fmin: 0, fuel: 0, lit: false, lights: [], props: [], q: [], qt: 0, cdz: 0, flags: {}, au: null, ka: null, rope: null, got: 0, dug: 0, cool: 0 };
  const nar = $('#nar'), prE = $('#pr'), fd = $('#fd'), vg = $('#vg'), hud = $('#hud');
  const blk = (x, y, z) => X.get_block(x, y, z);
  const topZ = (x, y) => { for (let z = NZ - 1; z >= 0; z--) { const b = blk(x, y, z); if (b && b !== 8) return z + 1; } return 0; };
  const once = (k) => !G.flags[k] && (G.flags[k] = 1);
  // narration: lines [speaker, text, quote?]; E / click skips, otherwise ~reading time each
  const say = (lines, then) => { G.q.push(...lines.map((l) => (typeof l === 'string' ? ['', l, 0] : l))); if (then) G.q.push(then); if (!G.cur) nextLine(); };
  // ---- read-aloud (Web Speech API, no audio files): a Swedish voice reads each narration line ----
  // The line stays up until the speech has ended + a short pause; E skips (cancels). No sv voice -> text only.
  const SS = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
  const tts = { on: localStorage.getItem('grm-tts') !== '0', v: null, id: 0, q: [] };
  const pickVoice = () => {
    let vs = []; try { vs = SS ? SS.getVoices() || [] : []; } catch {}
    const sc = (v) => (/alva/i.test(v.name) ? 100 : /klara/i.test(v.name) ? 95 : /google/i.test(v.name) ? 90 : /natural|neural/i.test(v.name) ? 85 : 10) +
      (/premium|enhanced|f\u00f6rb\u00e4ttrad/i.test(v.name) ? 20 : 0) + (v.localService ? 2 : 0) + (/^sv[-_]se/i.test(v.lang) ? 3 : 0);
    const sv = vs.filter((v) => /^sv([-_]|$)/i.test(v.lang || '')).sort((a, b) => sc(b) - sc(a));
    const had = tts.v; tts.v = sv[0] || null;
    if (!had && tts.v && G.cur && !tts.busy && G.t - (G.t0 || 0) < 3) speak(G.cur);   // voices arrived late (Chrome): read the line on screen
  };
  const hush = () => { tts.id++; tts.busy = false; tts.q.length = 0; try { if (SS && (SS.speaking || SS.pending)) SS.cancel(); } catch {} };   // Safari can drop a speak() right after an idle cancel()
  // split into sentences (Chrome cuts long utterances after ~15 s); very long ones also at commas
  const chunks = (t) => (t.match(/[^.!?\u2026]+[.!?\u2026]*["\u201d\u00bb]?\s*/g) || [t]).flatMap((s) => {
    if (s.length < 170) return [s];
    const o = ['']; for (const p of s.replace(/([,;:])\s+/g, '$1\n').split('\n')) { if (o[o.length - 1].length + p.length > 150) o.push(''); o[o.length - 1] += p + ' '; } return o;
  }).map((s) => s.trim()).filter(Boolean);
  const speak = (l) => {
    hush();
    if (!SS || !tts.on || mute || !tts.v || G.done) return false;
    const id = tts.id, txt = l[1].replace(/\s*\(?Grettis saga[^)]*\)?\s*$/i, '').replace(/<[^>]+>/g, ''), parts = chunks(txt);
    const pitch = { Grettir: 0.9, Au\u00f0unn: 0.95, '\u00deorfinnr': 0.75 }[l[0]] ?? 0.82;
    try {
      parts.forEach((s, i) => {
        const u = new SpeechSynthesisUtterance(s); u.voice = tts.v; u.lang = tts.v.lang || 'sv-SE'; u.rate = 0.86; u.pitch = pitch; u.volume = 1;
        const end = () => { if (id === tts.id && i === parts.length - 1) { tts.busy = false; if (G.cur === l) G.qt = 0.9; } };
        u.onend = end; u.onerror = end; tts.q.push(u);   // keep references: Chrome drops callbacks of GC'd utterances
        SS.speak(u);
      });
    } catch { hush(); return false; }
    tts.busy = true; G.qt = 12 + txt.length * 0.16;   // safety net if onend never fires
    return true;
  };
  const ttsSet = (on) => { tts.on = on; localStorage.setItem('grm-tts', on ? '1' : '0'); if (!on) { if (tts.busy && G.cur) G.qt = 2.4 + G.cur[1].length * 0.055; hush(); } else if (G.cur) speak(G.cur); const pv = hint.textContent, msg = on ? 'Uppl\u00e4sning p\u00e5' : 'Uppl\u00e4sning av'; tip(msg); setTimeout(() => { if (hint.textContent === msg) tip(pv); }, 1600); };
  if (SS) { addEventListener('pagehide', hush); pickVoice(); try { SS.addEventListener ? SS.addEventListener('voiceschanged', pickVoice) : (SS.onvoiceschanged = pickVoice); } catch {} }
  const nextLine = () => {
    const l = G.q.shift(); G.cur = null; hush();
    if (typeof l === 'function') { l(); if (!G.cur) nextLine(); return; }
    if (!l) { nar.style.opacity = 0; return; }
    G.cur = l; G.qt = 2.4 + l[1].length * 0.055; G.t0 = G.t || 0; speak(l);
    nar.innerHTML = (l[0] ? `<b>${l[0]}:</b> ` : '') + l[1] + (l[2] ? '<em>Grettis saga kap. 18, fri \u00f6vers\u00e4ttning</em>' : '');
    nar.style.opacity = 1;
  };
  const tip = (t) => { hint.textContent = t; };
  const toast = tip;
  const setMode = (m) => { if (m === mode) return; mode = m; $('#t').style.display = m === 'touch' ? 'block' : 'none'; };
  const fadeTo = (a) => { fd.style.opacity = a; };
  const npc = (kind, x, y, z, fx, fy) => ({ k: kind, p: [x, y, z], f: [fx, fy], w: 0, sw: 0, to: null });
  const face = (n, x, y) => { const d = Math.hypot(x - n.p[0], y - n.p[1]) || 1; n.f = [(x - n.p[0]) / d, (y - n.p[1]) / d]; };
  const drawSword = () => { G.sw = { m: 'draw', t0: G.t }; noise(5000, 0.5, 0.12, 'highpass'); tone(2100, 1500, 0.55, 0.04, 'triangle'); };
  // Þorfinnr's hall: master in the middle of the north bench, household on the benches, Grettir standing at the table
  const hallIn = () => {
    G.hall = 1; G.gold = G.sax = 0; place(HX + 0.5, HY - 0.85, 6); lookAt(HX + 0.5, HY + 2.6, 7.2);
    G.npcs = [npc(3 | 4, HX + 0.5, HY + 2.62, 6.075, 0, -1), npc(3 | 4 | 64, HX - 2.5, HY + 2.62, 6.075, 0, -1), npc(3 | 4 | 64, HX + 3.5, HY + 2.62, 6.075, 0, -1), npc(3 | 4 | 64, HX + 1.5, HY - 1.6, 6.075, 0, 1)];
  };
  const lookAt = (x, y, z) => { const d = [x - st[0], y - st[1], z - cz - 1.55]; yaw = Math.atan2(d[1], d[0]); pitch = -Math.atan2(d[2], Math.hypot(d[0], d[1])); };
  const place = (x, y, z) => { st[0] = x; st[1] = y; st[2] = z ?? topZ(Math.floor(x), Math.floor(y)); st[3] = 0; cz = st[2]; };
  // ---- procedural audio (WebAudio, no files) ----
  let AC = null, AM = null, NB = null, WG = null, mute = false;
  const audio = () => {
    if (AC) return; try {
      AC = new AudioContext(); AM = AC.createGain(); AM.connect(AC.destination);
      NB = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate); const d = NB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const w = AC.createBufferSource(), f = AC.createBiquadFilter(); w.buffer = NB; w.loop = true; f.type = 'lowpass'; f.frequency.value = 380; WG = AC.createGain(); WG.gain.value = 0;
      w.connect(f).connect(WG).connect(AM); w.start();
    } catch { AC = null; }
  };
  const env = (g, v, dur, t = AC.currentTime) => { g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); };
  const noise = (freq, dur, vol, type = 'lowpass', dt = 0) => {
    if (!AC || mute) return; const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(), t = AC.currentTime + dt;
    s.buffer = NB; s.playbackRate.value = 0.5 + Math.random(); f.type = type; f.frequency.value = freq; env(g, vol, dur, t); s.connect(f).connect(g).connect(AM); s.start(t, Math.random()); s.stop(t + dur);
  };
  const tone = (f0, f1, dur, vol, type = 'sine', dt = 0) => {
    if (!AC || mute) return; const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + dt;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); env(g, vol, dur, t); o.connect(g).connect(AM); o.start(t); o.stop(t + dur);
  };
  const thud = (v = 0.5) => { noise(260, 0.22, v); tone(90, 40, 0.2, v * 0.8); };
  const growl = () => { tone(72, 48, 1.4, 0.35, 'sawtooth'); tone(75, 50, 1.4, 0.25, 'sawtooth', 0.05); noise(500, 1.2, 0.3, 'bandpass'); };
  // ---- phases ----
  const go = (ph) => {
    G.ph = ph; G.t = 0; prE.textContent = ''; G.look = null;
    if (ph === 'night') {
      place(FX + 0.5, FY + 6.5); lookAt(BX + 0.5, BY + 0.5, 10); G.tod = 23.4; G.amb = 0.08;
      G.au = npc(1, FX + 1.8, FY + 4.4, 6, 0, 1); face(G.au, st[0], st[1]);
      say([
        'Nu \u00e4r att ber\u00e4tta om Grettir \u00c1smundarson. Han var kvar hos \u00deorfinnr p\u00e5 Haramsey och l\u00e4t inte mycket h\u00f6ras om sig.',
        ['', 'Grettir gick varje dag till Au\u00f0unn p\u00e5 Vindheimr och satt d\u00e4r l\u00e5ngt fram p\u00e5 dagen. En kv\u00e4ll mycket sent, n\u00e4r han gjorde sig redo att g\u00e5 hem, s\u00e5g han en stor eld flamma upp p\u00e5 n\u00e4set nedanf\u00f6r Au\u00f0unns g\u00e5rd.', 1],
      ], () => tip('Se mot elden p\u00e5 n\u00e4set. G\u00e5 fram till Au\u00f0unn och tryck E.'));
    }
    if (ph === 'dig') {
      fadeTo(1); G.lock = 1;
      setTimeout(() => {
        place(BX + 0.5, BY - 11.5); lookAt(BX + 0.5, BY + 0.5, 8); G.tod = 8; G.amb = 1; G.au = npc(1, BX - 2.5, BY - 9.5, 6, 0, 1); G.lock = 0; fadeTo(0);
        say([['', 'Nu gick natten. Grettir kom dit tidigt, och d\u00e5 var gr\u00e4vredskapen redo. Bonden gick med honom till h\u00f6gen.', 1]], () => tip('V\u00e4nsterklick: gr\u00e4v. Bryt upp h\u00f6gen tills du n\u00e5r takvirket.'));
      }, 900);
    }
    if (ph === 'down') { G.lit = true; G.fuel = 1; G.under = 1; G.tod = 21; tip(''); }
    if (ph === 'below') {
      G.under = 1; G.lit = G.fuel > 0; G.fmin = 5; if (!G.lit) { G.lit = true; G.fuel = 1; }
      say([['', 'Grettir gick in i h\u00f6gen. D\u00e4r var m\u00f6rkt och inte v\u00e4lluktande. Han trevade sig nu fram f\u00f6r att se hur det var st\u00e4llt.', 1]], () => tip('Branden brinner ner. Leta dig fram i h\u00f6gen.'));
    }
    if (ph === 'fight') {
      // he lets go of the treasure, and the brand too: it lies burning on the floor and lights the wrestling
      if (G.lit && G.fuel > 0) { G.brandAt = [BX - 1.4, BY + 0.35]; G.fuel = Math.max(G.fuel, 0.3); noise(1200, 0.3, 0.2); }
      G.ka = npc(2, BX - 0.5, BY + 1.8, 1, 0, -1); place(BX - 0.5, BY + 0.6, 1); yaw = Math.PI / 2; pitch = -0.05; G.lock = 1;
      G.bal = 0; G.pt = 0; G.win = 0; G.stage = 1; G.knee = 0; G.kneeT = 0; G.riseQ = 0; G.falls = 0; G.grace = 1; G.push = 0; G.mx = 0; G.fear = Math.min(100, G.fear + 35); G.heap = 1;
      growl(); thud(0.8); fd.style.transition = 'none'; fadeTo(0.85); setTimeout(() => { fd.style.transition = ''; fadeTo(0); }, 60);
      say([['', 'Grettir tog allt godset och bar det till repet. Men n\u00e4r han gick ut\u00e5t genom h\u00f6gen grep n\u00e5gon tag i honom h\u00e5rt. D\u00e5 sl\u00e4ppte han godset och gick emot honom.', 1],
        ['', 'H\u00f6gbon gick p\u00e5 med kraft, och allt som kom i v\u00e4gen slets upp. Grettir vek undan l\u00e4nge.', 1]]);
      tip('H\u00e5ll balansen: A / D (eller musen \u00e5t sidan) mot hans tryck.');
    }
    if (ph === 'behead') {
      G.ka.k = 2 | 16; G.ka.p[2] = 1; G.ka.sw = 0; G.lock = 1; G.cdz = 0; tip(''); yaw = Math.PI / 2; pitch = 0.62; G.look = [G.ka.p[0], G.ka.p[1] + 0.8, 1.05]; thud(1); noise(150, 1.2, 0.6);
      for (let i = 0; i < 8; i++) parts.push({ p: [G.ka.p[0], G.ka.p[1] + 0.6, 1.2], v: [(Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, Math.random() * 3 + 1], life: 0.7 }); partId = 2;
      say([['', 'S\u00e5 slutade det att h\u00f6gbon f\u00f6ll bakl\u00e4nges, och det blev ett v\u00e4ldigt brak av det.', 1], ['', 'D\u00e5 sprang Au\u00f0unn fr\u00e5n repet och trodde att Grettir var d\u00f6d.', 1]],
        () => { G.au = null; drawSword(); say([['', 'Grettir drog nu sv\u00e4rdet J\u00f6kulsnautr', 1]], () => { G.cut = 1; G.cutAt = G.t; }); });
    }
    if (ph === 'out') { G.lock = 0; tip('G\u00e5 till repet med godset.'); }
    if (ph === 'climb') { G.lock = 1; place(G.rope[0], G.rope[1] - 0.35, st[2]); tip('H\u00e5ll W (eller pinnen fram\u00e5t): kl\u00e4ttra upp f\u00f6r repet med h\u00e4nderna.'); }
    if (ph === 'end') {
      // home to Þorfinnr's farm: first outside the hall in the night, then inside at the table
      G.lock = 1; tip(''); hud.style.display = 'none'; G.au = G.ka = null; G.brandAt = null; G.lit = false; G.under = 0; G.sw = null;
      fd.style.transition = 'opacity .8s'; fadeTo(1);
      setTimeout(() => {
        place(HX - 15.5, HY + 0.5); lookAt(HX - 8, HY + 0.5, 7.2); G.tod = 20.9; G.amb = 0.08; G.hall = 0; fadeTo(0);
        say([['', 'Grettir hade blivit mycket stel efter mellanhavandet med K\u00e1rr. Han gick nu hem till \u00deorfinnrs g\u00e5rd med godset. D\u00e5 hade allt folk satt sig till bords.', 1]], () => {
          fadeTo(1);
          setTimeout(() => {
            hallIn(); fadeTo(0);
            say([['\u00deorfinnr', 'Vad hade du f\u00f6r br\u00e5dskande \u00e4renden, att du inte kunde h\u00e5lla m\u00e5ltid med andra m\u00e4n?', 1], ['Grettir', 'Mycket sm\u00e5tt h\u00e4nder sena kv\u00e4llar.', 1], () => { G.gold = 1; G.look = [HX + 0.6, HY + 1.85, 6.8]; thud(0.25); noise(3000, 0.4, 0.12, 'highpass'); }, ['', 'Han lade fram p\u00e5 bordet allt gods han hade tagit ur h\u00f6gen. Ett f\u00f6rem\u00e5l hade han mest \u00f6gonen p\u00e5: en sax, ett s\u00e5 gott vapen att han sade sig aldrig ha sett b\u00e4ttre. Den lade han fram sist.', 1],
              () => { G.sax = 1; tone(1500, 1100, 0.6, 0.05, 'triangle'); }, ['', '\u00deorfinnr ljusnade n\u00e4r han s\u00e5g godset och saxen, ty det var en sl\u00e4ktklenod som aldrig hade g\u00e5tt ur \u00e4tten.', 1], () => { G.look = [HX + 0.5, HY + 2.6, 7.3]; }, ['\u00deorfinnr', 'Det gods \u00e4r illa f\u00f6rvarat som g\u00f6mts i jorden eller burits i h\u00f6g. D\u00e4rf\u00f6r ger jag dig ingen skuld f\u00f6r detta, eftersom du f\u00f6rde det till mig.', 1], ['', '\u00deorfinnr tog emot godset och f\u00f6rvarade saxen vid sin s\u00e4ng. S\u00e5 led vintern fram mot jul.', 1],
              () => { fd.style.transition = 'opacity 1.2s'; fadeTo(1); setTimeout(fin, 1300); }]);
          }, 900);
        });
      }, 850);
      const fin = () => { nar.style.opacity = 0; const s = $('#st'); s.innerHTML = '<div><h1>Grettirs m\u00f6rker</h1><p class="k">Slut p\u00e5 kapitel 1 \u00b7 K\u00e1rrs h\u00f6g</p><p class="c">Efter Grettis saga kap. 18. Citaten \u00e4r fria \u00f6vers\u00e4ttningar fr\u00e5n den isl\u00e4ndska texten.<br>N\u00e4sta kapitel: Jul p\u00e5 Haramsey.</p><i id="go2">Spela igen</i></div>'; s.style.display = 'flex'; $('#go2').onclick = () => location.reload(); document.exitPointerLock?.(); G.done = 1; };
    }
  };
  // ---- debug skip (?k=dig|rafters|below|fight|behead|out|end) and test API ----
  const shaft = () => { for (let z = 4; z < NZ; z++) for (const [dx, dy] of [[0, 0], [0, -1]]) { const b = blk(BX + dx, BY + dy, z); if (b && (z > 4 || dx === 0 && dy === 0)) { X.break_block(BX + dx, BY + dy, z); touch1(BX + dx, BY + dy, z, 0); } } };
  const ropeAt = (x, y) => { let t = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) t = Math.max(t, topZ(x + i, y + j)); G.rope = [x + 0.5, y + 0.5, t + 0.6]; };
  const skip = (k) => {
    const S = ['dig', 'rafters', 'below', 'fight', 'behead', 'out', 'end'], n = S.indexOf(k); if (n < 0) return;
    G.au = npc(1, BX + 0.5, BY - 2.5, 0, 0, 1); G.tod = 20; G.amb = 0.5;
    if (n === 0) return go('dig');
    shaft(); G.exposed = 1; G.au.p = [BX + 0.5, BY - 1.6, topZ(BX, BY - 2)]; G.au.f = [0, 1];
    if (n === 1) { X.set_block(BX, BY, 4, 11); touch1(BX, BY, 4, 11); place(BX + 0.5, BY - 0.5); G.ph = 'dig'; G.tod = 19.6; return; }
    ropeAt(BX, BY); G.tod = 21; G.amb = 0.08; G.flags.bones = G.flags.chair = 1;
    if (n === 2) { place(BX + 0.5, BY - 0.6, 1); go('below'); G.ka = npc(2 | 4, BX + 0.5, BY + 2.5, 1.625, 0, -1); return; }
    for (const [x, y, z] of [[BX - 2, BY + 2], [BX + 2, BY + 2], [BX - 2, BY + 3], [BX + 2, BY + 3], [BX, BY + 1]]) { X.break_block(x, y, 1); touch1(x, y, 1, 0); }
    G.got = 5; G.under = 1; G.lit = true; G.fuel = 0.7;
    go('fight'); G.q.length = 0; nextLine();
    if (n >= 4) { G.ka.p[1] = BY - 0.4; place(BX + 0.5, BY - 1.25, 1); go('behead'); G.q.length = 0; nextLine(); G.au = null; G.cut = 1; G.sw = { m: 'idle', t0: 0 }; }
    if (n >= 5) { G.ka.k |= 8 | 32; G.cut = 0; G.sw = null; go('out'); }
    if (n >= 6) go('end');
  };
  // ---- input ----
  const gKey = (c) => {
    if (c === 'KeyM') { mute = !mute; if (AM) AM.gain.value = mute ? 0 : 1; if (mute && tts.busy) { hush(); if (G.cur) G.qt = 2.4 + G.cur[1].length * 0.055; } return; }
    if (c === 'KeyT') { ttsSet(!tts.on); syncPanel(); return; }
    if (G.ph === 'title' || G.done) return;
    const act0 = c === 'Mouse0' || c === 'Space', e = c === 'KeyE' || c === 'Enter';
    if (G.ph === 'fight' && (act0 || e)) { if (G.knee > 0 || act0) { mash(); return; } }
    if (G.cur && (e || (act0 && G.lock && G.ph !== 'fight'))) { nextLine(); return; }
    if (G.ph === 'night' && e && G.near && !G.talked) {
      G.talked = 1; tip('');
      say([['Grettir', 'Vad kan detta vara f\u00f6r nytt?', 1], ['', 'Au\u00f0unn sade att han inte beh\u00f6vde ha br\u00e5ttom att f\u00e5 veta det.', 1],
        ['Grettir', 'Det skulle s\u00e4gas, om s\u00e5dant s\u00e5gs i v\u00e5rt land, att d\u00e4r brann eld \u00f6ver f\u00e4.', 1],
        ['Au\u00f0unn', 'Den ensam r\u00e5der f\u00f6r den elden som det inte lönar sig att snoka efter.', 1],
        ['Grettir', '\u00c4nd\u00e5 vill jag veta det.', 1],
        ['Au\u00f0unn', 'P\u00e5 n\u00e4set st\u00e5r en h\u00f6g. D\u00e4r lades K\u00e1rr den gamle, \u00deorfinnrs far. Sedan K\u00e1rr dog har han g\u00e5tt igen, s\u00e5 att han har f\u00f6rdrivit alla bönder som \u00e4gde jord h\u00e4r, och nu \u00e4ger \u00deorfinnr ensam hela \u00f6n.', 1],
        ['Grettir', 'Du har ber\u00e4ttat v\u00e4l. Jag kommer hit i morgon, och l\u00e5t d\u00e5 gr\u00e4vredskap vara redo.', 1],
        ['Au\u00f0unn', 'Jag avr\u00e5der dig fr\u00e5n att ge dig i kast med det, f\u00f6r jag vet att \u00deorfinnr kommer att bli din fiende.', 1],
        ['', 'Grettir sade att han skulle v\u00e5ga det.', 1]], () => go('dig'));
      return;
    }
    if (G.ph === 'dig' && act0 && G.cool <= 0) {
      const t = target('center'); if (t && canDig(t.b) && act(t)) { G.cool = 0.2; G.dug++; thud(0.35); afterDig(t.b); }
      return;
    }
    if (G.ph === 'dig' && e && G.rope && Math.hypot(st[0] - G.rope[0], st[1] - G.rope[1]) < 1.6) { go('down'); return; }
    if (G.ph === 'below' && e) {
      const t = target('center'), id = t && blk(...t.b);
      if (t && (id === 10 || id === 12) && Math.hypot(t.b[0] + 0.5 - st[0], t.b[1] + 0.5 - st[1]) < 2.6) {
        act(t); G.got++; noise(3000, 0.25, 0.15, 'highpass');
        tip(G.got < 5 ? `Gods: ${G.got} av 5` : 'B\u00e4r godset till repet.');
      }
      return;
    }
    if (G.ph === 'behead' && G.cut === 1 && (act0 || e) && G.t - (G.cutAt || 0) > 0.6) {
      // the swing: raise, strike at the neck (hit at 0.42 s, handled per frame), follow through
      G.cut = 2; G.sw = { m: 'cut', t0: G.t }; G.hit = 0; noise(700, 0.35, 0.3, 'bandpass', 0.2);
      return;
    }
    if (G.ph === 'behead' && G.cut === 3 && (e || act0) && G.t - (G.cutAt || 0) > 0.6) {
      // he lays the head at the thigh: the view goes down to it, then it is there
      G.cut = 4; G.lay = G.t; G.fear = Math.max(G.fmin, G.fear - 30); const K = G.ka.p; G.look = [K[0] - 0.5, K[1] + 0.7, K[2] + 0.2];
      say([['', 'Han satte det vid hans l\u00e5r.', 1]], () => { G.ka.k = (G.ka.k | 32) & ~128; go('out'); });
      return;
    }
    if (G.ph === 'out' && e && Math.hypot(st[0] - G.rope[0], st[1] - G.rope[1]) < 1.6) {
      if (!G.tied) { G.tied = 1; say([['', 'Grettir gick sedan till repet med godset, och Au\u00f0unn var helt borta. D\u00e5 m\u00e5ste han ta sig upp f\u00f6r repet med handkraft.', 1], ['', 'Han hade knutit godset vid en lina.', 1]]); }
      go('climb'); return;
    }
    if (G.ph === 'top' && e) { G.haul = G.t; prE.textContent = ''; say([['', 'Och linan med godset drog han upp efter\u00e5t.', 1]], () => setTimeout(() => go('end'), Math.max(0, 2.8 - (G.t - G.haul)) * 1000)); G.ph = 'end0'; noise(400, 1.5, 0.2); }
  };
  // fight: mouse sideways = counter the push
  const gLook = (dx) => { if (G.ph !== 'fight') return false; G.mx += dx; return true; };
  const canDig = ([x, y, z]) => {
    const dx = x - BX, dy = y - BY, inC = Math.abs(dx) <= 3 && Math.abs(dy) <= 3;
    if (z >= 6) return dx * dx + dy * dy <= 56;
    if (z === 5) return inC;
    return z === 4 && inC && G.exposed && blk(x, y, z) === 11;
  };
  const afterDig = ([x, y, z]) => {
    if (!G.exposed) for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (!G.exposed && blk(BX + i, BY + j, 5) === 0 && blk(BX + i, BY + j, 4) === 11) {
      G.exposed = 1; say([['', 'Grettir br\u00f6t upp h\u00f6gen och tog h\u00e5rt i, och han slutade inte f\u00f6rr\u00e4n han kom till takvirket. D\u00e5 var dagen l\u00e5ngt liden.', 1]], () => tip('Riv upp takvirket.'));
    }
    if (z === 4 && !G.rope) {
      ropeAt(x, y); G.au.to = [x + 0.5, y - 1.6]; tip('');
      say([['', 'Sedan rev han upp virket. Au\u00f0unn avr\u00e5dde honom d\u00e5 str\u00e4ngt fr\u00e5n att g\u00e5 in i h\u00f6gen.', 1], ['Grettir', 'H\u00e5ll du i repet, s\u00e5 ska jag ta reda p\u00e5 vad som bor h\u00e4r inne.', 1]],
        () => tip('St\u00e4ll dig vid repet och tryck E f\u00f6r att g\u00e5 ner.'));
    }
  };
  const gHL = () => {
    const t = (G.ph === 'dig' || G.ph === 'below') && !G.lock ? target('center') : null;
    if (!t) return null; const id = blk(...t.b);
    return (G.ph === 'dig' ? canDig(t.b) : (id === 10 || id === 12)) ? t : null;
  };
  // ---- per frame: movement gate, then state after physics ----
  const gStep = (dt, mx, my, jump) => {
    G.cool -= dt;
    if (G.cur && (G.qt -= dt) <= 0) nextLine();
    if (G.ph === 'title' || G.lock || G.ph === 'down' || G.ph === 'climb' || G.ph === 'top' || G.ph === 'end0') return [0, 0, false];
    return [mx, my, jump];
  };
  const gPost = (dt) => {
    G.t += dt; const P = G.ph;
    if (P === 'night') {
      const d = Math.hypot(st[0] - FX - 0.5, st[1] - FY - 4);
      if (d > 18) { const k = 18 / d; st[0] = FX + 0.5 + (st[0] - FX - 0.5) * k; st[1] = FY + 4 + (st[1] - FY - 4) * k; tip('Grettir gick inte ut p\u00e5 n\u00e4set den natten.'); }
      const F = cam.F, v = [BX + 0.5 - cam.o[0], BY + 0.5 - cam.o[1], 10.5 - cam.o[2]], l = Math.hypot(...v);
      if ((F[0] * v[0] + F[1] * v[1] + F[2] * v[2]) / l > 0.96) G.seen = 1;
      G.near = Math.hypot(st[0] - G.au.p[0], st[1] - G.au.p[1]) < 3;
      prE.textContent = G.near && !G.talked && !G.cur ? 'E \u2013 tala med Au\u00f0unn' : '';
    }
    if (P === 'dig') {
      const k = G.exposed ? (G.rope ? 20.2 : 19.6) : 8 + 11.4 * Math.min(1, G.dug / 24);
      G.tod += (k - G.tod) * Math.min(1, dt * 0.8); G.amb = Math.max(0.08, Math.min(1, (20.3 - G.tod) / 2.5));
      if (Math.hypot(st[0] - BX - 0.5, st[1] - BY - 0.5) > 26) { tip('Gr\u00e4v i h\u00f6gen p\u00e5 n\u00e4set.'); }
      const nr = G.rope && Math.hypot(st[0] - G.rope[0], st[1] - G.rope[1]) < 1.6;
      prE.textContent = nr && !G.cur ? 'E \u2013 kl\u00e4ttra ner f\u00f6r repet' : '';
      // fell into the chamber through the hole: he is in the barrow all the same
      if (st[2] < 3.5 && Math.abs(st[0] - BX - 0.5) < 3.6 && Math.abs(st[1] - BY - 0.5) < 3.6) { if (!G.rope) ropeAt(Math.floor(st[0]), Math.floor(st[1])); G.lit = true; G.fuel = 1; go('below'); }
    }
    if (P === 'down') {
      st[0] = G.rope[0]; st[1] = G.rope[1] - 0.35; st[2] = Math.max(1, (G.dz ??= st[2]) - G.t * 1.5); st[3] = 0;
      if (st[2] <= 1) { G.dz = null; G.ka = npc(2 | 4, BX + 0.5, BY + 2.5, 1.625, 0, -1); go('below'); }
    }
    if (P === 'below') {
      const c = [Math.floor(st[0]), Math.floor(st[1])];
      if (blk(c[0], c[1], 0) === 9 && once('bones')) say([['', 'F\u00f6rst fann han h\u00e4stben.', 1]]);
      if (Math.hypot(st[0] - BX - 0.5, st[1] - BY - 2.5) < 2 && once('chair')) {
        G.fear += 15; tone(110, 90, 1.5, 0.12, 'triangle');
        say([['', 'Sedan st\u00f6tte han emot stolsbr\u00e4dden och k\u00e4nde att d\u00e4r satt en man p\u00e5 stolen.', 1], ['', 'D\u00e4r l\u00e5g mycket gods i guld och silver, samlat i h\u00f6g, och en liten kista full av silver stod under hans f\u00f6tter.', 1]],
          () => tip('E: ta godset (5 st). B\u00e4r det till repet.'));
      }
      const t = !G.cur && target('center'), id = t && blk(...t.b);
      prE.textContent = t && (id === 10 || id === 12) ? 'E \u2013 ta godset' : '';
      if (G.got >= 5 && Math.hypot(st[0] - G.rope[0], st[1] - G.rope[1]) < 1.7) go('fight');
    }
    if (P === 'fight') fight(dt);
    if (P === 'behead' && G.sw?.m === 'cut' && !G.hit && G.t - G.sw.t0 >= 0.42) {
      G.hit = 1; G.ka.k |= 8 | 128; thud(0.9); noise(900, 0.5, 0.8, 'bandpass'); fd.style.transition = 'none'; fadeTo(0.7); setTimeout(() => { fd.style.transition = 'opacity 1.2s'; fadeTo(0); }, 90);
      for (let i = 0; i < 8; i++) parts.push({ p: [G.ka.p[0], G.ka.p[1] + 1.3, 1.25], v: [(Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, Math.random() * 2 + 0.5], life: 0.6 }); partId = 27;
      say([['', 'och h\u00f6gg h\u00f6gbon i halsen s\u00e5 att huvudet gick av.', 1]], () => { G.cut = 3; G.cutAt = G.t; G.sw = { m: 'down', t0: G.t }; });
    }
    if (P === 'behead' && G.cut === 4 && G.t - G.lay > 0.7 && !(G.ka.k & 32)) { G.ka.k = (G.ka.k | 32) & ~128; thud(0.35); }
    if (G.look) {
      const d = [G.look[0] - st[0], G.look[1] - st[1], G.look[2] - cz - 1.55], ty = Math.atan2(d[1], d[0]), tp = -Math.atan2(d[2], Math.hypot(d[0], d[1])), k = Math.min(1, dt * 2.5);
      yaw += Math.atan2(Math.sin(ty - yaw), Math.cos(ty - yaw)) * k; pitch += (tp - pitch) * k;
    }
    if (P === 'behead') { prE.textContent = G.cut === 1 && !G.cur ? 'V\u00e4nsterklick eller E \u2013 hugg med J\u00f6kulsnautr' : G.cut === 3 && !G.cur ? 'E \u2013 l\u00e4gg huvudet vid hans l\u00e5r' : ''; }
    if (P === 'out') prE.textContent = Math.hypot(st[0] - G.rope[0], st[1] - G.rope[1]) < 1.6 ? 'E \u2013 kl\u00e4ttra upp f\u00f6r repet' : '';
    if (P === 'climb') {
      const up = keys.has('KeyW') || keys.has('ArrowUp') || stick.y > 0.5 || G.auto;
      st[0] = G.rope[0]; st[1] = G.rope[1] - 0.35; st[3] = 0;
      G.cz ??= st[2]; if (up) { G.cz += dt * (0.8 + 0.25 * Math.sin(G.t * 9)); G.cdz = Math.sin(G.t * 9) * 0.04; } st[2] = G.cz;   // kinematic: hands on the rope, no gravity
      prE.textContent = 'H\u00e5ll W \u2013 kl\u00e4ttra';
      if (st[2] > G.rope[2] - 0.8) {
        // step onto the rim: the nearest standable column around the hole
        let best = null;
        for (let r = 1; r < 5 && !best; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const x = Math.floor(G.rope[0]) + i, y = Math.floor(G.rope[1]) + j, z = topZ(x, y); if (!best && z >= 6 && !blk(x, y, z) && !blk(x, y, z + 1)) best = [x + 0.5, y + 0.5, z]; }
        place(...best); lookAt(G.rope[0], G.rope[1], G.rope[2] - 0.8); G.cz = null; G.cdz = 0; G.ph = 'top'; G.under = 0; G.lit = false; prE.textContent = 'E \u2013 dra upp linan med godset'; tip(''); G.tod = 19.4; G.amb = 0.35;
      }
    }
    if (P === 'top') prE.textContent = G.cur ? '' : 'E \u2013 dra upp linan med godset';
    if (G.au?.to) { const a = G.au, d = [a.to[0] - a.p[0], a.to[1] - a.p[1]], l = Math.hypot(...d); if (l < 0.05) { a.to = null; a.w = 0; face(a, BX + 0.5, BY + 0.5); } else { const s = Math.min(l, dt * 2.5); a.p[0] += d[0] / l * s; a.p[1] += d[1] / l * s; a.f = [d[0] / l, d[1] / l]; a.w += s * 3.2; a.p[2] = topZ(Math.floor(a.p[0]), Math.floor(a.p[1])); } }
  };
  // wrestling (kap. 18): stage 1 Grettir gives way for a long time, stage 2 he spares himself no longer
  const fight = (dt) => {
    // mouse sideways is clamped per frame so a twitch of a real mouse cannot throw him over by itself
    const K = G.ka, inp = ((keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + stick.x) * dt * 2.4 + Math.max(-0.2, Math.min(0.2, G.mx * 1.2)); G.mx = 0;
    G.grace -= dt;
    if (G.knee > 0) {
      // on his knee: balance is frozen; he gets up on a press (after a short beat) or by himself after 4 s
      G.cdz = -0.7; G.kneeT += dt; prE.textContent = riseTxt();
      if (G.kneeT >= 4 || (G.riseQ && G.kneeT >= 0.35)) rise();
    } else {
      if ((G.pt -= dt) <= 0) { G.push = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * (G.stage === 1 ? 0.6 : 0.9)) / (1 + 0.15 * G.falls); G.pt = 0.8 + Math.random() * 1.2; }
      G.bal += G.push * dt * 0.9 * (G.grace > 0 ? 0.3 : 1) + inp; G.bal *= 1 - dt * 0.15;
      if (Math.abs(G.bal) > 1 && G.grace <= 0) { G.knee = 1; G.kneeT = 0; G.riseQ = 0; G.falls++; G.fear = Math.min(100, G.fear + 8); thud(0.6); prE.textContent = riseTxt(); }
      else if (Math.abs(G.bal) > 1) G.bal = Math.sign(G.bal);
    }
    K.w += dt * 5; K.sw = 1; K.p[2] = 1 - (G.kk > 0 ? 0.35 : 0); G.kk -= dt;
    if (G.stage === 1) {
      const y = BY + 0.6 - Math.min(1, G.t / 16) * 1.85; st[1] = y; K.p[1] = y + 1.2;
      if (G.t > 16) {
        G.stage = 2; G.t = 0;
        say([['', 'Till sist kom det d\u00e4rtill att han s\u00e5g att det inte dugde att skona sig. Nu sparade ingen av dem den andre. De kom dit d\u00e4r h\u00e4stbenen l\u00e5g.', 1]]);
        tip('H\u00e5ll h\u00f6gerklick eller Shift: ta i av all kraft. H\u00e5ll balansen med A / D. V\u00e4nsterklick: brottas.');
      }
    } else {
      const strong = keys.has('Mouse2') || keys.has('ShiftLeft') || keys.has('ShiftRight') || G.auto;
      if (G.knee <= 0 && strong && Math.abs(G.bal) < 0.65) G.win += dt * 0.07; else G.win = Math.max(0, G.win - dt * 0.012);
      if (G.t > 40 && G.knee <= 0) G.win += dt * 0.03;   // never endless: in the long run Grettir's strength wins out
      if (G.win > 0.34 && once('kk')) { G.kk = 1.2; thud(0.5); say([['', 'De ryckte och slet d\u00e4r l\u00e4nge, och \u00e4n f\u00f6ll den ene, \u00e4n den andre p\u00e5 kn\u00e4.', 1]]); }
      if (G.win > 0.7 && once('kk2')) { G.kk = 1; thud(0.5); }
      if (G.win >= 1) { G.cdz = 0; go('behead'); return; }
    }
    st[0] = K.p[0] + Math.sin(G.t * 3.1) * 0.05 * G.bal; st[3] = 0;
    yaw = Math.PI / 2 + G.bal * 0.25 + Math.sin(G.t * 23) * 0.012; pitch = -0.06 + Math.sin(G.t * 17) * 0.01 + (G.knee > 0 ? -0.35 : 0);
    if (Math.random() < dt * 0.8) growl();
    if (Math.random() < dt * 2) noise(200, 0.15, 0.25);
    hud.style.display = 'block';
  };
  // a mash (left click / space) helps: during a fall to the knee it gets him up sooner, in stage 2 it adds a little
  const riseTxt = () => mode === 'touch' ? 'Grettir f\u00f6ll p\u00e5 kn\u00e4 \u2013 tryck \u25cf f\u00f6r att resa dig' : 'Grettir f\u00f6ll p\u00e5 kn\u00e4 \u2013 v\u00e4nsterklick, E eller mellanslag (handkontroll: A) f\u00f6r att resa dig';
  const rise = () => { G.knee = 0; G.kneeT = 0; G.riseQ = 0; G.cdz = 0; G.bal = 0; G.push = 0; G.pt = 0.6; G.grace = 1.5; prE.textContent = ''; thud(0.3); };
  // fight presses (left click, Space, E, touch \u25cf, pad A/RT): on the knee they get him up, standing they add a little in stage 2
  const mash = () => { if (G.ph !== 'fight') return; if (G.knee > 0) G.riseQ = 1; else if (G.stage === 2) G.win += 0.02; noise(300, 0.08, 0.2); };
  const lightAt = () => {
    const day = G.tod > 6 && G.tod < 20.5 ? Math.min(1, (20.5 - G.tod) / 1.5, (G.tod - 6) / 1.5) : 0;
    let l = G.under ? 0 : Math.max(0.22, day);
    if (G.lit && G.fuel > 0) l = Math.max(l, 0.35 + 0.65 * G.fuel);
    for (const t of lights) l = Math.max(l, 1 - Math.hypot(t[0] - st[0], t[1] - st[1], t[2] - st[2] - 1.5) / 7);
    if (G.ph === 'night' || G.ph === 'title') l = Math.max(l, 1 - Math.hypot(BX + 0.5 - st[0], BY + 0.5 - st[1]) / 18);
    return l;
  };
  const gFrame = (dt, tf) => {
    const L = [], Pr = [], fl = (a) => 0.8 + 0.2 * Math.sin(tf * 11 + a) * Math.sin(tf * 6.7 + a * 2);
    const box = (x0, y0, z0, x1, y1, z1, id) => Pr.push(x0, y0, z0, id, x1, y1, z1, 0);
    // the barrow fire (night)
    if (G.ph === 'title' || G.ph === 'night') {
      const c = [BX + 0.5, BY + 0.5, topZ(BX, BY)];
      for (let i = 0; i < 5; i++) { const a = i * 1.26, r = i ? 0.42 : 0, s = i ? 0.2 : 0.34, h = (i ? 0.9 : 1.9) * fl(i * 3.1) + 0.2 * Math.sin(tf * 9 + i); box(c[0] + Math.cos(a) * r - s, c[1] + Math.sin(a) * r - s, c[2], c[0] + Math.cos(a) * r + s, c[1] + Math.sin(a) * r + s, c[2] + h, 31); }
      L.push([c[0], c[1], c[2] + 1.2, 240 + 1.6 * fl(0)]);
    }
    // the rope
    if (G.rope && G.ph !== 'end') box(G.rope[0] - 0.035, G.rope[1] - 0.035, 1, G.rope[0] + 0.035, G.rope[1] + 0.035, G.rope[2], 30);
    if (G.heap && G.ph !== 'end') {   // the treasure at the rope; tied to the line it is hauled up at the end
      const hz = G.haul != null ? (G.rope[2] - 1.6) * Math.min(1, (G.t - G.haul) / 1.8) : 0, ox = G.haul != null ? 0.15 : 0;
      box(G.rope[0] - 0.3 + ox, G.rope[1] - 0.75 + ox * 2, 1 + hz, G.rope[0] + 0.25 - ox, G.rope[1] - 0.3 + ox, 1.22 + hz, 10);
    }
    // Jökulsnautr in his right hand: a blade of small steel cubes, guard, grip (camera space poses, eased)
    if (G.sw) {
      const s = G.sw, t = G.t - s.t0, I = [[0.5, 0.27, -0.3], [0.32, -0.1, 0.94]], Up_ = [[0.36, 0.3, 0.06], [0.15, -0.12, 0.98]], H = [[0.46, 0.12, -0.2], [0.94, -0.28, -0.18]], Lo = [[0.4, 0.32, -0.9], [0.32, -0.1, 0.94]];
      let A = I, B = I, k = 0;
      if (s.m === 'draw') { A = Lo; B = I; k = t / 0.6; }
      else if (s.m === 'cut') { if (t < 0.25) { A = I; B = Up_; k = t / 0.25; } else if (t < 0.45) { A = Up_; B = H; k = (t - 0.25) / 0.2; } else { A = H; B = I; k = Math.max(0, t - 1.2) / 0.6; } }
      else if (s.m === 'down') { A = I; B = Lo; k = t / 0.5; if (k >= 1) G.sw = null; }
      k = Math.min(1, Math.max(0, k)); k = k * k * (3 - 2 * k);
      const mix = (a, b) => a.map((v, i) => v + (b[i] - v) * k), h = mix(A[0], B[0]), dd = mix(A[1], B[1]), dl = Math.hypot(...dd), d = dd.map((v) => v / dl);
      const W = (v) => [0, 1, 2].map((i) => cam.o[i] + cam.F[i] * v[0] + cam.R[i] * v[1] + cam.Up[i] * v[2]);
      const hw = W(h), dw = [0, 1, 2].map((i) => cam.F[i] * d[0] + cam.R[i] * d[1] + cam.Up[i] * d[2]);
      const cube = (c, r, id) => box(c[0] - r, c[1] - r, c[2] - r, c[0] + r, c[1] + r, c[2] + r, id), at = (u) => hw.map((v, i) => v + dw[i] * u);
      if (G.sw) { cube(at(-0.05), 0.022, 11); cube(at(0.025), 0.034, 32); for (let i = 0; i < 9; i++) cube(at(0.08 + i * 0.062), i === 8 ? 0.017 : 0.026, 33); }
    }
    // Þorfinnr's hall: benches, the long table on trestles, then the treasure and the sax laid on it
    if (G.hall) {
      box(HX - 6.8, HY + 2.3, 6, HX + 7.8, HY + 2.98, 6.45, 11); box(HX - 6.8, HY - 1.98, 6, HX + 7.8, HY - 1.3, 6.45, 11);
      box(HX - 5, HY + 1.55, 6.62, HX + 6, HY + 2.18, 6.72, 11); for (const x of [HX - 4.5, HX + 0.4, HX + 5.3]) box(x, HY + 1.65, 6, x + 0.12, HY + 2.08, 6.62, 11);
      if (G.gold) { box(HX + 0.05, HY + 1.68, 6.72, HX + 0.4, HY + 1.95, 6.86, 10); box(HX + 0.5, HY + 1.74, 6.72, HX + 0.75, HY + 2.02, 6.82, 10); box(HX - 0.5, HY + 1.7, 6.72, HX - 0.1, HY + 2.05, 6.98, 12); box(HX + 0.85, HY + 1.66, 6.72, HX + 1.1, HY + 1.9, 6.8, 10); }
      if (G.sax) { box(HX + 1.32, HY + 1.8, 6.72, HX + 1.9, HY + 1.86, 6.745, 33); box(HX + 1.16, HY + 1.79, 6.72, HX + 1.32, HY + 1.87, 6.76, 32); }
    }
    // the brand in his right hand: a charred stick and its flame; light radius shrinks with the fuel
    if (G.brandAt && G.ph !== 'end') {
      // the brand dropped in the fight: stuck in the earth floor, burning slowly, lighting the chamber
      const b = G.brandAt, f = fl(1), r = 3 + 5.5 * G.fuel;
      box(b[0] - 0.025, b[1] - 0.025, 1, b[0] + 0.025, b[1] + 0.025, 1.3, 32);
      box(b[0] - 0.03, b[1] - 0.03, 1.3, b[0] + 0.03, b[1] + 0.03, 1.3 + (0.03 + 0.05 * G.fuel) * f, 31);
      L.push([b[0], b[1], 1.42, Math.round(r) * 10 + (0.55 + 0.6 * G.fuel) * f]);
    } else if (G.lit && (G.under || G.ph === 'down')) {
      if (G.ph !== 'fight') G.fuel -= dt / 125;
      if (G.fuel <= 0) { G.lit = false; G.fuel = 0; say([['', 'Branden slocknade.', 0]]); tip('Treva dig fram i m\u00f6rkret.'); }
      const F = cam.F, R = cam.R, Up = cam.Up, o = cam.o, k = G.ph === 'climb' ? -0.25 : 0, p = [0, 1, 2].map((i) => o[i] + F[i] * 0.62 + R[i] * (0.3 + k) - Up[i] * 0.26);
      const f = G.fuel < 0.15 ? 0.4 + 0.6 * Math.random() : fl(1), r = 3 + 5.5 * G.fuel;
      box(p[0] - 0.025, p[1] - 0.025, p[2] - 0.3, p[0] + 0.025, p[1] + 0.025, p[2], 32);
      box(p[0] - 0.03, p[1] - 0.03, p[2], p[0] + 0.03, p[1] + 0.03, p[2] + (0.03 + 0.05 * G.fuel) * f, 31);
      L.push([p[0], p[1], p[2] + 0.08, Math.round(r) * 10 + (0.55 + 0.6 * G.fuel) * f]);
      if (Math.random() < dt * 4) noise(2500, 0.05, 0.03 + 0.05 * G.fuel, 'highpass');
    } else if (G.under) L.push([cam.o[0] + cam.F[0] * 0.6, cam.o[1] + cam.F[1] * 0.6, cam.o[2] - 0.2, 20 + 0.12]);   // groping in the dark: only what is within arm's reach
    G.lights = L.slice(0, 8); G.props = Pr.slice(0, 128);
    // avatars: Auðunn and Kárr (shader slots 0..3)
    let n = 0; for (const a of G.npcs || [G.au, G.ka]) if (a) { U.set([...a.p, a.k, ...a.f, a.w, a.sw], 88 + n * 8); n++; }
    U[85] = n;
    // fear (early form): darkness raises it, light lowers it; heartbeat, vignette and a little shake
    if (G.ph !== 'title' && !G.done) {
      const li = lightAt();
      G.fear += dt * (li < 0.3 ? (0.3 - li) * (G.under ? 22 : 9) : -(li - 0.3) * 10) + (G.under ? dt * 0.4 : 0);
      G.fear = G.ph === 'end' ? 0 : Math.max(G.fmin, Math.min(100, G.fear));
      if (G.fear > 15 && G.ph === 'below' && once('fearTip')) tip('R\u00e4dslan v\u00e4xer i m\u00f6rkret. Ljus lugnar.');
      hud.style.display = G.ph === 'end' ? 'none' : 'block'; $('#fb').style.width = G.fear + '%';
      const showB = G.under || G.ph === 'down'; $('#bl').style.display = $('#bu').style.display = showB ? 'block' : 'none'; $('#bb').style.width = G.fuel * 100 + '%';
      vg.style.opacity = Math.min(0.9, G.fear / 90);
      if (G.fear > 28 && (G.hb = (G.hb ?? 0) - dt) <= 0) { G.hb = 60 / (50 + G.fear); tone(60, 40, 0.12, 0.1 + G.fear / 400); tone(55, 38, 0.1, 0.07 + G.fear / 500, 'sine', 0.18); }
      if (WG) WG.gain.value = mute ? 0 : G.under || G.hall ? 0.02 : 0.12;
    }
  };
  const gInit = () => {
    tip(''); nar.style.opacity = 0;
    // title: the night scene behind the start screen
    place(FX + 0.5, FY + 6.5); lookAt(BX + 0.5, BY + 0.5, 10); G.au = npc(1, FX + 1.8, FY + 4.4, 6, 0, 1); face(G.au, st[0], st[1]);
    const start = () => { $('#st').style.display = 'none'; audio(); cv.requestPointerLock?.()?.catch?.(() => {}); go('night'); if (qs.get('k')) { G.q.length = 0; nextLine(); skip(qs.get('k')); } };
    $('#go').onclick = start;
    if (qs.has('autostart')) start();
    // test hook
    window.g = { G, tts, go, skip, say, nextLine, gKey, place, lookAt, get st() { return [...st.slice(0, 4)]; }, get yaw() { return yaw; }, set yaw(v) { yaw = v; }, set pitch(v) { pitch = v; }, target };
  };
