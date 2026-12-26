"use strict";
/* Uses the phone app at random (songs, albums, sounds, YouTube, the lock screen, hours of sleep, Spotify paused, skipped,
   closed or offline) on a clock that runs fast, and after each step compares the screen with what a make-believe Spotify,
   YouTube and Android player are really doing. Prints the last steps before each disagreement.
     python scripts/build_phone.py && SEED=1 N=6 STEPS=30 node tests/simulate.js      V=1 also lists what Spotify was asked */
const { chromium } = require("playwright"), { spawn } = require("child_process"), fs = require("fs");
const REPO = require("path").resolve(__dirname, ".."), ANDROID = require("./android.js");
const SEED0 = +process.env.SEED || 1, N = +process.env.N || 3, STEPS = +process.env.STEPS || 16, PORT = 8900 + SEED0 % 90, V = !!process.env.V;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const FAKES = () => {
  if (window.top !== window) return;
  const P = window.__player, say = ev => window.fromNative && fromNative(ev); let pos = 0, q = null; const A = window.Android, pl = A.play;
  A.play = (u, t, ...x) => { pos = 0; q = null; pl(u, t, ...x); }; A.queue = (u, t) => { q = u ? { u, t } : null; }; A.position = () => pos * 1000; A.stop = () => { P.playing = false; q = null; };
  setInterval(() => { if (!P.playing) return; pos += 0.5; if (pos < 30) return; pos = 0; if (q) { P.title = q.t; P.url = q.u; q = null; say("advanced"); } else { P.playing = false; say("ended"); } }, 500);
  const st = { on: false, pos: 0 }; window.__yt = st;
  class Player { constructor(d, o) { this.e = o.events; this.id = ""; this.g = 0; setTimeout(() => { this.e.onReady({ target: this }); if (o.videoId) this.loadVideoById(o.videoId); }, 600);
      setInterval(() => { if (!st.on) return; st.pos += 0.5; if (st.pos >= 170) { st.on = false; this.ch(0); } }, 500); window.__ytp = this; }
    ch(s) { this.s = s; this.e.onStateChange({ data: s }); }
    loadVideoById(id) { this.id = id; st.pos = 0; st.on = false; this.go(id.charCodeAt(3) % 9 === 0); } cueVideoById(id) { this.id = id; st.pos = 0; st.on = false; this.g++; }
    go(bad) { const g = ++this.g; this.ch(3); setTimeout(() => { if (g !== this.g) return; if (bad) return this.e.onError({ data: 150 }); st.on = true; this.ch(1); }, 900); }
    playVideo() { if (!st.on && this.id) this.go(false); } pauseVideo() { this.g++; if (st.on) { st.on = false; this.ch(2); } } stopVideo() { this.g++; if (st.on) { st.on = false; this.ch(5); } }
    seekTo(s) { st.pos = s; } setVolume() {} getCurrentTime() { return st.pos; } getDuration() { return 170; } getVideoData() { return { video_id: this.id }; } }
  window.YT = { Player };
};
const EMBED = `<script>window.__on = false; let pos = 0, idx = 0, g = 0; const t = m => parent.postMessage(JSON.stringify(m), "*"), info = s => t({ event: "infoDelivery", info: { playerState: s, currentTime: pos, duration: 900 } }), go = () => { const k = ++g; info(3); setTimeout(() => { if (k !== g) return; __on = true; info(1); }, 900); };
addEventListener("message", e => { let d; try { d = JSON.parse(e.data); } catch { return; } if (d.func === "playVideo" && !__on) go(); if (d.func === "pauseVideo") { g++; __on = false; info(2); } if (d.func === "seekTo") pos = d.args[0]; }); setInterval(() => { if (!__on) return; pos += 0.5; if (pos >= 900) { __on = false; info(0); } else info(1); }, 500); go();</script>`;
async function run(browser, seed) {
  let s = seed * 7919 + 13; const rnd = n => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor(s / 65536) % n; };
  const T0 = Date.parse("2026-12-24T10:00:00Z"); let T = 0, last = 0, down = false; const log = [];
  // Spotify as it really is
  const f = { ghost: "", ghostTo: 0, names: {}, dev: "d1", open: true, src: null, on: false, pos: 0, dur: 170, plays: 0, radio: 0 };
  const song = () => { const x = f.src; if (!x) return null; if (x.t === "uris") return { id: x.list[x.at], name: "S" + x.list[x.at].slice(0, 6), al: "zz" }; if (x.t === "album") return { id: ("A" + x.at + x.id).slice(0, 22), name: "Track " + (x.at + 1), al: x.id }; return { id: ("R" + x.at + "z".repeat(22)).slice(0, 22), name: "Radio " + x.at, al: "rad" }; };
  const fwd = d => { const x = f.src; if (!x) return; f.pos = 0; if (x.t === "uris" && x.at + 1 < x.list.length || x.t === "album" && x.at < 3 || x.t === "radio") { x.at++; return; } if (seed % 3 === 0) { x.at = 0; f.on = false; return; } f.src = { t: "radio", at: ++f.radio * 10 }; };
  const sync = () => { let d = (T - last) / 1000; last = T; if (!f.on || !f.open) return; f.pos += d; while (f.pos >= f.dur && f.on) { const o = f.pos - f.dur; fwd(); if (f.on) f.pos = o; } };
  const routes = ctx => ctx.route(/^https:\/\/api\.spotify\.com\//, async r => {
    if (down) return r.abort(); sync();
    const q = r.request(), u = new URL(q.url()), id = u.searchParams.get("device_id"), json = (status, x) => r.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }, body: x === undefined ? "" : JSON.stringify(x) });
    if (q.method() === "OPTIONS") return json(200);
    if (V && q.method() !== "GET") log.push(`    [${T / 1000}] ${q.method()} ${u.pathname.slice(10)} ${(q.postData() || "").slice(0, 70)}`);
    if (/devices$/.test(u.pathname)) return json(200, { devices: f.open ? [{ id: f.dev, name: "Test Phone", type: "Smartphone", is_active: true }] : T < f.ghostTo ? [{ id: f.ghost, name: "Test Phone", type: "Smartphone", is_active: false }] : [] });
    if (q.method() !== "GET" && /\/me\/player\//.test(u.pathname)) {
      if (!f.open || id && id !== f.dev) return json(404, { error: { status: 404, reason: "NO_ACTIVE_DEVICE" } });
      if (/play$/.test(u.pathname)) { const b = q.postDataJSON(); if (b) { f.plays++; f.src = b.context_uri ? { t: "album", id: b.context_uri.slice(14), at: b.offset && b.offset.uri && b.offset.uri[14] === 'A' ? +b.offset.uri[15] : b.offset && b.offset.position || 0 } : { t: "uris", list: b.uris.map(x => x.slice(14)), at: 0 }; if (/^R\d/.test(f.src.list && f.src.list[0] || '')) f.src = { t: 'radio', at: parseInt(f.src.list[0].slice(1)) }; f.pos = (b.position_ms || 0) / 1000; } else if (f.on) return json(403, { error: { status: 403 } }); if (!f.src) return json(403, { error: { status: 403 } }); f.on = true; }
      if (/pause$/.test(u.pathname)) { if (!f.on) return json(403, { error: { status: 403 } }); f.on = false; }
      if (!f.src && /(next|previous)$/.test(u.pathname)) return json(404, { error: { status: 404, reason: "NO_ACTIVE_DEVICE" } }); if (/next$/.test(u.pathname)) { fwd(); f.on = true; } if (/previous$/.test(u.pathname)) { f.pos = 0; if (f.src && f.src.at) f.src.at--; f.on = true; }
      if (/seek$/.test(u.pathname)) f.pos = +u.searchParams.get("position_ms") / 1000;
      return json(200);
    }
    if (/\/me\/player$/.test(u.pathname)) { let t = f.open && song(); if (!t) return json(204); let by = "Someone"; if (f.src.t === "uris" && t.id.charCodeAt(5) % 3 === 0) { const n = await p.evaluate(id => { const g = __app.playing(), s = g && (g.songs || []).concat(g).find(s => s.track_id === id); return s ? [s.track, s.artist] : null; }, t.id).catch(() => null) || f.names[t.id]; if (n) { f.names[t.id] = n; t = { ...t, id: "L" + t.id.slice(1), name: n[0] + " - 2011 Remaster" }; by = n[1]; } } /* the same song under another id */ return json(200, { is_playing: f.on, progress_ms: Math.round(f.pos * 1000), context: f.src.t === "album" ? { uri: "spotify:album:" + f.src.id } : null, device: { id: f.dev, type: "Smartphone" }, item: { id: t.id, name: t.name, album: { id: t.al, name: "alb" + t.al.slice(0, 4) }, artists: [{ name: by }], track_number: (f.src.at || 0) + 1, duration_ms: f.dur * 1000 } }); }
    return json(200, {});
  });
  const ctx = await browser.newContext({ viewport: { width: 216, height: 432 }, hasTouch: true, serviceWorkers: "block" }), errs = [];
  const SP = { "en-sp-token": { access: "x", refresh: "x", expires: T0 + 9e11, premium: true, scope: "user-modify-playback-state", name: "t" }, "en-sp-play": true, "en-sp-device": "d1" };
  await ctx.addInitScript(o => { if (!localStorage.getItem("en-sp-play")) for (const [k, v] of Object.entries(o)) localStorage.setItem(k, JSON.stringify(v)); }, SP);
  await ctx.addInitScript(ANDROID, ""); await ctx.addInitScript(FAKES); await ctx.exposeFunction("__wake", () => { f.open = true; }); await ctx.addInitScript(() => { Android.wakeSpotify = () => __wake(); });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort()); await routes(ctx); await ctx.route(/^https:\/\/www\.youtube\.com\/embed\//, r => r.fulfill({ contentType: "text/html", body: EMBED }));
  await ctx.route(/^https:\/\/acosmiccake\.github\.io\/every-noise-explorer\/data\//, r => { const F = REPO + new URL(r.request().url()).pathname.replace("/every-noise-explorer", ""); return fs.existsSync(F) ? r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(F) }) : r.abort(); });
  const p = await ctx.newPage(); p.on("pageerror", e => errs.push(e.message)); await p.clock.install({ time: T0 });
  const go = async (sec, step = 500) => { for (let t = 0; t < sec * 1000; t += step) { T += step; await p.clock.runFor(step); await sleep(4); } };
  const load = async () => { await p.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: "load" }); for (let i = 0; i < 40; i++) { await go(0.5); if (await p.evaluate(() => !!window.__app && !document.querySelector("#boot"))) { await p.evaluate(() => { window.__said = []; new MutationObserver(() => { const t = document.querySelector('#toast').textContent; if (t) __said.push(t); }).observe(document.querySelector('#toast'), { childList: true, characterData: true, subtree: true }); }); return; } } throw new Error("no boot"); };
  await load();
  const see = () => p.evaluate(() => { const n = __app.nowIs(), g = __app.playing(); return { on: !!n.on, btn: document.querySelector("#toggle").getAttribute("aria-label"), src: n.idle ? "idle" : n.src, title: n.title, where: n.where, id: g && n.src === "song" ? g.track_id : "", nat: __player.playing, toast: document.querySelector("#toast").textContent, scr: document.querySelector("#sTitle").textContent }; });
  const ytOnEmbed = async () => { for (const fr of p.frames()) if (/youtube\.com\/embed/.test(fr.url()) && await fr.evaluate(() => window.__on).catch(() => false)) return true; return false; };
  const ytOn = async () => { let e = false; for (const fr of p.frames()) if (/youtube\.com\/embed/.test(fr.url())) e = await fr.evaluate(() => window.__on).catch(() => false) || e; return e || await p.evaluate(() => __yt.on); };
  const bad = [];
  const judge = async (what, again) => { // after things settled
    sync(); const v = await see(), y = await ytOn(), nt = v.nat && await p.evaluate(() => __player.title); v.yt = y; const t = f.open && song(), on = f.open && f.on, w = []; 
    if (on + v.nat + y > 1) w.push("two things play at once: " + [on && "spotify", v.nat && "native " + nt, y && "youtube"].filter(Boolean)); v.nat = v.nat || y; if (nt && !on && !y && v.title !== nt) w.push(`plays ${nt}, shown ${v.title}`); if (v.nat && !on && v.btn !== "Pause") w.push("a song plays, the app shows Play");
    if (on && !v.nat && !(v.on && v.btn === "Pause")) w.push("Spotify plays, the app shows Play");
    if (!on && !v.nat && v.on) w.push("nothing plays, the app shows Pause");
    if (on && !v.nat && v.on) { if (v.src === "song" ? v.id !== t.id : v.title !== t.name && !(f.names[t.id] && v.title.startsWith(f.names[t.id][0]))) w.push(`plays ${t.name} (${t.id}), shown ${v.src} ${v.title} (${v.id})`); }
    const N = await p.evaluate(() => ({ yt: __player.yt, sp: __player.following && __player.sp })); // what Android's notification shows
    if (on && !v.nat && !(N.sp && N.sp.on && N.sp.title === v.title)) w.push("Spotify plays " + v.title + ", the notification has " + JSON.stringify(N.sp));
    if (y && !on && !(N.yt && N.yt.on && v.title.includes(N.yt.t))) w.push("YouTube plays " + v.title + ", the notification has " + JSON.stringify(N.yt));
    if (!on && !v.nat && (N.yt && N.yt.on || N.sp && N.sp.on)) w.push("nothing plays, the notification has " + JSON.stringify(N));
    if (nt && !y && N.yt) w.push("a preview plays, the notification has YouTube's " + JSON.stringify(N.yt));
    if (/(ext|sp)-pause$/.test(what) && (what.includes("ext") ? N.yt && N.yt.on : N.sp && N.sp.on)) w.push("Pause on the notification did nothing");
    if (what === "press pause" && (on || v.nat)) w.push("still plays after Pause"); if (/^(press play|next|back|genre|album)/.test(what) && !on && !v.nat) w.push("nothing plays after " + what);
    const said = await p.evaluate(() => __said.splice(0)); if (said.some(t => /didn.t answer|won.t play that/.test(t))) w.push("said: " + said.join(" / "));
    if (w.length && !again) { await sleep(400); await go(3); if (said.length) await p.evaluate(x => __said.push(...x), said); return judge(what, true); } // files load in real time, which the fast clock can outrun: a second look
    if (w.length) bad.push({ seed, what, w, v, truth: { on, open: f.open, t: t && t.name, pos: Math.round(f.pos), src: f.src && f.src.t }, log: log.slice(V ? -40 : -7) });
    return !w.length;
  };
  const A = {
    toggle: async () => { const b = (await see()).btn; await p.evaluate(() => document.querySelector("#toggle").click()); await go(b === "Play" ? 9 : 5); return "press " + b.toLowerCase(); },
    next: async () => { await p.evaluate(() => document.querySelector("#next").click()); await go(9); return "next"; },
    fast: async () => { for (let i = 0; i < 3; i++) { await p.evaluate(() => document.querySelector("#next").click()); await go(0.5, 250); } await go(9); return "next x3"; },
    dbl: async () => { await p.evaluate(() => document.querySelector("#toggle").click()); await go(0.5, 250); await p.evaluate(() => document.querySelector("#toggle").click()); await go(9); return "two taps"; },
    genre: async () => { const v0 = await see(); let k = rnd(60); if (await p.evaluate(k => __app.playing() === __app.G[k], k)) k = 60; await p.evaluate(k => __app.startGenre(__app.G[k]), k); await go(9); return "genre " + k; },
    album: async () => { const g = ["schlager", "shoegaze", "dream-pop", "calypso", "ballet"][rnd(5)]; await p.evaluate(g => { localStorage.setItem("en-last-src", '"rym"'); }, g); await p.evaluate(g => __playRym(g), g); await go(12); return "album " + g; },
    spPause: async () => { sync(); f.on = false; await go(12); return "paused in Spotify"; }, spPlay: async () => { sync(); if (f.src && f.open && !(await see()).nat && !await ytOn()) f.on = true; await go(12); return "resumed in Spotify"; },
    spNext: async () => { sync(); if (f.on) fwd(); await go(12); return "skipped in Spotify"; }, spPick: async () => { sync(); if (await ytOnEmbed()) return "nothing"; f.open = true; f.src = { t: "radio", at: ++f.radio * 10 }; f.pos = 0; f.on = true; await p.evaluate(() => { __player.playing = false; fromNative("state"); if (window.__ytp) __ytp.pauseVideo(); }); await go(14); return "picked in Spotify"; },
    kill: async () => { sync(); f.ghost = f.dev; f.ghostTo = T + 60000; f.open = false; f.on = false; f.src = null; f.dev = "d" + (2 + rnd(90)); await go(14); return "Spotify closed"; },
    dev: async () => { f.dev = "d" + (100 + rnd(900)); await go(6); return "new device id"; },
    play: async () => { await go(20 + rnd(200), 1000); return "listens on"; },
    sleep: async () => { const sec = [20, 200, 1500, 9000][rnd(4)]; await p.evaluate(() => fromNative("hidden")); sync(); const what = rnd(4); if (rnd(3)) await go(3); T += sec * 1000; await p.clock.fastForward(sec * 1000).catch(() => {}); sync(); if (what === 1) f.on = false; if (what === 2) { if (f.on) fwd(); } if (what === 3 && f.open && !(await ytOnEmbed())) { f.src = { t: "radio", at: ++f.radio * 10 }; f.pos = 3; f.on = true; await p.evaluate(() => { __player.playing = false; if (window.__ytp) __ytp.pauseVideo(); }); } await p.evaluate(() => fromNative("shown")); await go(12); return `slept ${sec} s (${["", "paused there", "skipped there", "picked there"][what]})`; },
    reload: async () => { T += 1000 * 60; sync(); await load(); await go(12); return "app closed and opened"; },
    sound: async () => { const n = ["Q395212", "Q78987", "Q5994"][rnd(3)]; await p.evaluate(n => Sounds.playNode("instruments", n), n); await go(9); return "sound " + n; },
    keep: async () => { await p.evaluate(() => document.querySelector("#keep").click()); await go(4); await p.evaluate(() => document.querySelector("#keep").click()); await go(6); return "Keep playing off and on"; },
    forget: async () => { sync(); if (f.on || !f.src) return "nothing"; f.src = null; await go(50); return "Spotify forgot the paused song"; },
    both: async () => { sync(); f.ghost = f.dev; f.ghostTo = T + 90000; f.open = false; f.on = false; f.src = null; f.dev = 'd' + (1000 + rnd(900)); T += 60000; await load(); await go(12); const l = await A.toggle(); await go(6); return 'blocker closed both, then ' + l; },
    burst: async () => { for (let i = 0; i < 4; i++) { const k = rnd(4), b = ['#next', '#prev', '#toggle', '#next'][k]; await p.evaluate(b => document.querySelector(b).click(), b); await go(0.25 * (1 + rnd(8)), 250); } await go(12); return 'burst'; },
    lock: async () => { const e = await p.evaluate(k => { const P = __player, d = k >> 3, m = k & 7; // the buttons there are, by what the notification shows
      const e = P.yt ? [P.yt.on ? "ext-pause" : "ext-play", "next", "prev", "keep", "ext-seek:60000"][m % 5] : P.following && !P.playing ? [P.sp && P.sp.on ? "sp-pause" : "sp-play", "sp-next", "sp-prev", "keep"][m % 4] : ["next", "prev", "keep"][m % 3];
      if (d % 2) fromNative("hidden"); fromNative(e); if (d % 2) setTimeout(() => fromNative("shown"), 6000); return e; }, rnd(16)); await go(9); return "lock screen " + e; },
    back: async () => { await p.evaluate(() => document.querySelector("#prev").click()); await go(9); return "went back"; },
    offline: async () => { down = true; await go(15); down = false; await go(14); return "offline for 15 s"; },
  };
  const names = Object.keys(A), weights = names.flatMap(n => Array({ next: 3, genre: 2, sleep: 3, play: 2, album: 2, toggle: 3, lock: 4 }[n] || 1).fill(n));
  let did = 0;
  try { await A.genre(); for (let i = 0; i < STEPS; i++) { const n = weights[rnd(weights.length)]; log.push(`[${T / 1000}] ${n}…`); const w = await A[n](); did++; const v = await see(); log.push(`[${T / 1000}] ${w} -> ${v.btn === "Pause" ? "on" : "off"} ${v.src} ${v.title} | Spotify ${f.on ? "on" : "off"} ${(f.open && song() || {}).name || "-"}${v.nat ? " | preview" : ""}${v.toast ? " | " + v.toast : ""}`); if (!await judge(w)) break; } }
  catch (e) { bad.push({ seed, what: "crash", w: [String(e.message).slice(0, 200)], log: log.slice(-5) }); }
  if (errs.length) bad.push({ seed, what: "page error", w: [...new Set(errs)], log: log.slice(-5) });
  await ctx.close(); return { bad, did };
}
(async () => {
  let app = fs.readFileSync(REPO + "/android/app/src/main/assets/app.js", "utf8"); // the one thing the page doesn't share: starting an album
  app = app.replace("window.__app = {", "window.__playRym = s => playRym(s, null); window.__app = {");
  const srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: REPO + "/android/app/src/main/assets", stdio: "ignore" }); await sleep(700);
  const browser = await chromium.launch(), nc = browser.newContext.bind(browser); browser.newContext = async o => { const c = await nc(o), r = c.route.bind(c); await r(/\/app\.js/, x => x.fulfill({ contentType: "text/javascript", body: app })); return c; };
  let steps = 0, found = 0; const end = Date.now() + (+process.env.SECS || 50) * 1000;
  for (let i = 0; i < N && Date.now() < end; i++) { const r = await run(browser, SEED0 + i); steps += r.did; found += r.bad.length; for (const b of r.bad) console.log(`#${b.seed} after "${b.what}": ${b.w.join("; ")}\n   ${JSON.stringify(b.truth || "")} toast:${b.v ? b.v.toast : ""}\n   ` + b.log.join("\n   ")); }
  console.log("steps " + steps); await browser.close(); srv.kill(); process.exit(found ? 1 : 0);
})();
