"use strict";
/* The phone app's page in a real browser, at the phone's size, with Android's player, Spotify and the previews faked:
     python scripts/build_phone.py && node tests/phone.test.js
   ONLY="Undo" runs just the checks whose name matches. Any failure ends with exit code 1. */
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const ANDROID = require("./android.js");
const google = require("./google.js");
const ROOT = path.resolve(__dirname, "../android/app/src/main/assets"), PORT = 8811 + Number((process.env.PART || "0").split("/")[0]), BASE = `http://127.0.0.1:${PORT}/`;

let failures = 0, nth = 0;
const [PART, PARTS] = (process.env.PART || "0/1").split("/").map(Number); // PART=0/3 … 2/3: a third of the checks each, to run side by side
async function check(name, fn) {
  if (!new RegExp(process.env.ONLY || "").test(name) || nth++ % PARTS !== PART) return;
  try { await fn(); console.log("ok   " + name); }
  catch (e) { failures++; console.log("FAIL " + name + "\n     " + String(e && e.message || e).split("\n")[0]); }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

async function page(browser, { storage = {}, on = "", paused = false, routes } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 216, height: 432 }, hasTouch: true, serviceWorkers: "block" });
  await ctx.addInitScript(s => { if (!sessionStorage.getItem("seeded")) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); sessionStorage.setItem("seeded", "1"); } }, storage);
  await ctx.addInitScript(ANDROID, on); if (paused) await ctx.addInitScript(() => { __player.playing = false; });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  if (routes) await routes(ctx);
  const p = await ctx.newPage(), errors = [];
  p.on("pageerror", e => { if (!/'sessionStorage' property from 'Window': Access is denied/.test(e.message)) errors.push(e.message); }); // the seeding script above, in a player's frame that was blocked
  await p.goto(BASE, { waitUntil: "load" });
  await p.waitForFunction(() => window.__app && !document.querySelector("#boot"));
  return { p, ctx, errors };
}
const title = p => p.textContent("#sTitle"), isOn = p => p.waitForFunction(() => document.querySelector("#toggle").getAttribute("aria-label") === "Pause", null, { timeout: 5000 });
// a genre with several previews, none of them found ahead on YouTube, so it plays in the phone's own player
const pick = (p, n = 0) => p.evaluate(async n => {
  const list = __app.G.filter(g => g.preview && !g.full); let k = 0;
  for (const g of list) { __app.startGenre(g); await new Promise(r => setTimeout(r, 250)); if ((g.songs || []).filter(s => s.preview && !s.full && !s.yt && !s.want).length > 5 && !g.full && k++ >= n) return { slug: g.slug, genre: g.genre }; }
}, n);
const song = (p, slug) => p.evaluate(slug => { const g = __app.G.find(o => o.slug === slug), s = g.songs.find(s => s.preview && !s.full); return { t: s.track, a: s.artist, p: s.preview, u: "", i: s.track_id, g: slug, v: "" }; }, slug);

(async () => {
  const server = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  try {
    const first = await page(browser), G = await pick(first.p), G2 = await pick(first.p, 1), s1 = await song(first.p, G.slug), s2 = await song(first.p, G2.slug);
    await first.ctx.close();
    const last = { "en-last": { g: s1.g, s: s1 } };

    await check("Next is never grey, and before anything has played it goes on from the last song", async () => {
      const { p, ctx, errors } = await page(browser, { storage: last });
      expect(!(await p.isDisabled("#next")), "Next is grey at the start");
      const was = await title(p); await p.click("#next"); await isOn(p);
      expect(await title(p) !== was, "Next played the same song"); expect((await p.textContent("#gName")) === G.genre, "Next left the genre");
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("a page made new while a song plays on takes it up", async () => {
      const { p, ctx, errors } = await page(browser, { storage: last, on: s1.t });
      await isOn(p); expect(await title(p) === s1.t, "it shows " + await title(p));
      expect(!(await p.evaluate(() => __player.calls)).some(c => /^play/.test(c)), "the song was started again");
      await p.click("#next"); await p.waitForFunction(t => document.querySelector("#sTitle").textContent !== t, s1.t);
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("and one that plays on in Spotify", async () => {
      const calls = [];
      const { p, ctx, errors } = await page(browser, { storage: { ...last, "en-sp-play": true, "en-sp-token": { access: "x", refresh: "x", expires: Date.now() + 9e6, premium: true, scope: "user-modify-playback-state", name: "t" } }, routes: async ctx => {
        await ctx.route(/^https:\/\/api\.spotify\.com\//, r => { calls.push(r.request().method() + " " + r.request().url()); return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ is_playing: true, progress_ms: 60000, device: { id: "d1" }, devices: [], item: { id: s1.i, name: s1.t, duration_ms: 200000 } }) }); });
      } });
      await isOn(p); expect(await title(p) === s1.t, "it shows " + await title(p));
      expect(!calls.some(c => /^PUT.*\/play/.test(c)), "Spotify was told to start again");
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    const h1 = p => p.textContent("#page h1"), genreOn = (p, not) => p.waitForFunction(n => { const h = document.querySelector("#page h1"); return h && !document.querySelector("#page").hidden && h.textContent !== n && h.textContent === __app.playing().genre; }, not, { timeout: 8000 });
    await check("the dice on the Now screen and the small player opens the genre it plays, and Back goes through the ones before", async () => {
      const { p, ctx, errors } = await page(browser, { storage: last });
      await p.click("#toggle"); await isOn(p); await p.click("#dice"); await genreOn(p, G.genre); const one = await h1(p); await isOn(p);
      expect(await p.isVisible("#miniDice"), "no dice on the small player"); await p.click("#miniDice"); await genreOn(p, one); await isOn(p);
      await p.evaluate(() => goBack()); expect(await h1(p) === one, "Back shows " + await h1(p));
      await p.evaluate(() => goBack()); expect(await h1(p) === G.genre, "Back again shows " + await h1(p));
      await p.evaluate(() => goBack()); expect(await p.isHidden("#page") && await p.isVisible("#v-now"), "not home");
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("Surprise me opens each genre it goes on to, but not over the Library when a song ends by itself", async () => {
      const { p, ctx, errors } = await page(browser, { storage: { ...last, "en-next": '"any"' } });
      await p.click("#toggle"); await isOn(p); await p.click("#next"); await genreOn(p, G.genre); const one = await h1(p); await isOn(p);
      for (let i = 0; i < 15; i++) { const was = await h1(p); await p.click("#miniNext"); await genreOn(p, was); }
      let n = 0; while (await p.evaluate(() => goBack())) n++; expect(n <= 12, n + " times Back to get home");
      await p.click("#t-library"); const was = await p.evaluate(() => __app.playing().genre); await p.evaluate(() => fromNative("ended")); await p.waitForFunction(g => __app.playing().genre !== g, was, { timeout: 5000 });
      expect(await p.isHidden("#page"), "a page came up over the Library"); expect(one, ""); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("in Only RYM the dice opens the page of the genre whose album it plays, and Back the one before", async () => {
      const { p, ctx, errors } = await page(browser, { storage: last }); await p.evaluate(() => __app.setMode("rym"));
      const rym = async not => { // the page is the one of the genre whose album plays: Every Noise's, whose name can be spelled otherwise (neo soul, Neo-Soul), when both have it
        const look = n => { const h = document.querySelector("#page h1"), r = window.RYMMode && RYMMode.now(), o = r && EN_GENRES.same({ slug: r.slug }), want = r && (o ? o.genre : r.genre); return { ok: !!h && !!r && h.textContent !== n && h.textContent === want, page: h && h.textContent, want }; };
        for (let i = 0, x; ; i++) { x = await p.evaluate(look, not); if (x.ok) return; expect(i < 75, `the page is ${x.page}, the album's genre ${x.want}`); await p.waitForTimeout(200); }
      };
      await p.click("#t-now"); await p.click("#dice"); await rym(""); const one = await h1(p); await p.click("#miniDice"); await rym(one);
      await p.evaluate(() => goBack()); expect(await h1(p) === one, "Back shows " + await h1(p)); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("a queued genre that already plays goes on to another of its songs, not a pause", async () => {
      const { p, ctx } = await page(browser, { storage: last });
      await p.click("#toggle"); await isOn(p); const was = await title(p);
      await p.evaluate(s => { const g = __app.G.find(o => o.slug === s); __app.queue().push({ title: g.genre, sub: "", run: () => __app.startGenre(g) }); }, G.slug);
      await p.click("#next"); await p.waitForFunction(t => document.querySelector("#sTitle").textContent !== t, was, { timeout: 5000 }); await isOn(p);
      await ctx.close();
    });

    await check("Saved songs go on where they were after something from the queue", async () => {
      const favs = [s1, s2, { ...s1, t: "Third", i: "p:third", p: "third" }];
      const { p, ctx } = await page(browser, { storage: { "en-favS": favs } });
      await p.click("#t-library"); await p.click(`#libBody .hit:has-text("${s1.t.replace(/"/g, "")}")`); await isOn(p); await p.click("#t-now");
      expect(/1 of 3/.test(await p.textContent("#fWhere")), "not playing down the list");
      await p.evaluate(s => { const g = __app.G.find(o => o.slug === s); __app.queue().push({ title: g.genre, sub: "", run: () => __app.startGenre(g) }); }, G2.slug);
      await p.click("#next"); await p.waitForFunction(() => !/of 3/.test(document.querySelector("#fWhere").textContent)); await isOn(p);
      expect((await p.textContent("#upTxt")).includes(s2.t), "the card doesn't say the list goes on: " + await p.textContent("#upTxt"));
      await p.click("#next"); await p.waitForFunction(() => /2 of 3/.test(document.querySelector("#fWhere").textContent), null, { timeout: 5000 });
      await p.click("#next"); await p.waitForFunction(() => /3 of 3/.test(document.querySelector("#fWhere").textContent), null, { timeout: 5000 });
      await p.click("#next"); await p.waitForFunction(() => document.querySelector("#sTitle").textContent !== "Third", null, { timeout: 5000 }); await isOn(p); // past its end: the genre goes on
      await ctx.close();
    });

    await check("a song paused for a moment at the start still gets into History, once", async () => {
      const { p, ctx } = await page(browser, { storage: last });
      await p.click("#toggle"); await isOn(p); await p.waitForTimeout(4200); await p.click("#toggle"); await p.waitForTimeout(1500);
      const n = () => p.evaluate(() => JSON.parse(localStorage.getItem("en-hist") || "[]").length);
      expect(await n() === 0, "logged before five seconds of it"); await p.click("#toggle"); await p.waitForTimeout(3000);
      expect(await n() === 1, "History has " + await n()); await ctx.close();
    });

    await check("Undo puts back a song taken out of the Library", async () => {
      const { p, ctx } = await page(browser, { storage: { ...last, "en-favS": [s1] } });
      await p.click("#toggle"); await isOn(p); await p.click("#like");
      expect(await p.getAttribute("#like", "aria-pressed") === "false", "still kept"); await p.click("#toast button");
      expect(await p.getAttribute("#like", "aria-pressed") === "true", "Undo didn't put it back"); await ctx.close();
    });

    await check("the sleep timer pauses the song at its time", async () => {
      const { p, ctx } = await page(browser, { storage: last });
      await p.click("#toggle"); await isOn(p); await p.click("#upNext"); await p.click("#sheetBody .seg button:text-is('15')");
      expect(/until/.test(await p.textContent("#upHow")), "the card doesn't say when");
      await p.evaluate(() => { const real = Date.now; Date.now = () => real() + 16 * 60000; });
      await p.waitForFunction(() => document.querySelector("#toggle").getAttribute("aria-label") === "Play", null, { timeout: 4000 }); await ctx.close();
    });

    await check("a swipe over what plays is Next, and doesn't open its page", async () => {
      const { p, ctx } = await page(browser, { storage: last });
      await p.click("#toggle"); await isOn(p); const was = await title(p), b = await p.locator("#face").boundingBox();
      await p.mouse.move(b.x + b.width - 20, b.y + b.height / 2); await p.mouse.down(); await p.mouse.move(b.x + 30, b.y + b.height / 2, { steps: 5 }); await p.mouse.up();
      await p.waitForFunction(t => document.querySelector("#sTitle").textContent !== t, was, { timeout: 5000 });
      expect(await p.isHidden("#page"), "the swipe opened the page"); await ctx.close();
    });

    // Spotify as its web API shows it: what it is asked to play, under a device id that can change
    const SP = { "en-sp-token": { access: "x", refresh: "x", expires: Date.now() + 9e6, premium: true, scope: "user-modify-playback-state", name: "t" }, "en-sp-play": true, "en-sp-device": "d1" };
    const spotify = (names = {}) => {
      const f = { open: true, dev: "d1", list: [], album: "", at: 0, on: false, pos: 0, dur: 200, plays: [], foreign: null, asked: 0 };
      f.routes = ctx => ctx.route(/^https:\/\/api\.spotify\.com\//, r => {
        const q = r.request(), u = new URL(q.url()), id = u.searchParams.get("device_id"), json = (status, x) => r.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }, body: x === undefined ? "" : JSON.stringify(x) });
        if (q.method() === "OPTIONS") return json(200);
        if (/devices$/.test(u.pathname)) return json(200, { devices: !f.open ? [] : [{ id: f.dev, name: "Test Phone", type: "Smartphone", is_active: true }] });
        if (q.method() !== "GET" && /\/me\/player\//.test(u.pathname)) {
          if (!f.open || id && id !== f.dev) return json(404, { error: { status: 404, reason: "NO_ACTIVE_DEVICE" } });
          if (/play$/.test(u.pathname)) { const b = q.postDataJSON(); if (b) { f.plays.push(b); f.foreign = null; f.album = b.context_uri || ""; f.list = b.uris ? b.uris.map(x => x.slice(14)) : []; f.at = 0; f.pos = (b.position_ms || 0) / 1000; } if (f.late) setTimeout(() => { f.on = true; }, f.late); else f.on = true; }
          if (/seek$/.test(u.pathname)) f.pos = u.searchParams.get("position_ms") / 1000;
          if (/pause$/.test(u.pathname)) { if (f.late && !f.on) return json(403, { error: { status: 403, reason: "UNKNOWN" } }); f.on = false; }
          return json(200);
        }
        if (/\/me\/player$/.test(u.pathname)) {
          f.asked++; if (f.hang) return; if (!f.open) return json(204); const t = f.foreign || (f.album ? { id: "a".repeat(22), name: "Album song", album: { id: f.album.slice(14), name: "x" } } : { id: f.list[f.at], name: "own", ...((f.other || {})[f.list[f.at]] || {}) });
          return json(200, { is_playing: f.on, progress_ms: f.pos * 1000, context: f.album && !f.foreign ? { uri: f.album } : null, device: { id: f.dev, type: "Smartphone" }, item: { artists: [{ name: "Someone" }], track_number: 1, duration_ms: f.dur * 1000, ...t } });
        }
        return json(200, {});
      });
      return f;
    };
    const RADIO = { id: "z".repeat(22), name: "Radio song", album: { id: "y", name: "Other" } };
    const spGenre = async p => p.evaluate(async () => { // a genre whose songs are on Spotify, from its start
      for (const g of __app.G.slice(0, 40)) { __app.startGenre(g); await new Promise(r => setTimeout(r, 250)); if ((g.songs || []).filter(s => /^[0-9A-Za-z]{22}$/.test(s.track_id || "") && !s.url).length > 8) return g.slug; } });

    await check("Spotify is handed several songs, and the screen follows when it is some songs on", async () => {
      const f = spotify(), { p, ctx, errors } = await page(browser, { storage: SP, routes: c => f.routes(c) });
      await spGenre(p); await p.waitForTimeout(1500); expect(f.list.length > 5, "handed " + f.list.length); const n = f.plays.length, id = f.list[3];
      f.at = 3; await p.waitForFunction(id => __app.playing().track_id === id, id, { timeout: 6000 }); await p.waitForTimeout(500);
      expect(f.plays.length === n, "the song was started over"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("Spotify under a new id is found again, without a message", async () => {
      const f = spotify(), { p, ctx } = await page(browser, { storage: SP, routes: c => f.routes(c) });
      await spGenre(p); await p.waitForTimeout(1800); f.dev = "d2"; await p.click("#toggle"); await p.waitForTimeout(800);
      expect(!f.on, "it wasn't paused"); expect(await p.isHidden("#toast") || !/Spotify/.test(await p.textContent("#toast")), await p.textContent("#toast")); await ctx.close();
    });

    await check("a song chosen in Spotify is shown, pauses, and Next goes back to the app's own", async () => {
      const f = spotify(), { p, ctx, errors } = await page(browser, { storage: SP, routes: c => f.routes(c) });
      await spGenre(p); await p.waitForTimeout(1800); f.foreign = RADIO; f.pos = 5;
      await p.waitForFunction(() => document.querySelector("#sTitle").textContent === "Radio song", null, { timeout: 7000 }); await isOn(p);
      await p.click("#toggle"); await p.waitForTimeout(400); expect(!f.on, "it wasn't paused");
      const n = f.plays.length; await p.click("#next"); await p.waitForFunction(() => document.querySelector("#sTitle").textContent !== "Radio song"); await p.waitForTimeout(600);
      expect(f.plays.length > n && f.on, "Next played nothing"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("when the songs handed over end and Spotify goes on with its radio, the app plays its next", async () => {
      const f = spotify(), { p, ctx } = await page(browser, { storage: { ...SP, "en-next": '"artist"' }, routes: c => f.routes(c) });
      await spGenre(p); await p.waitForTimeout(500); f.pos = f.dur - 1; const n = f.plays.length; await p.waitForTimeout(2500); f.foreign = RADIO; f.pos = 1;
      for (let i = 0; i < 30 && f.plays.length === n; i++) await p.waitForTimeout(200);
      expect(f.plays.length > n, "nothing followed"); await ctx.close();
    });

    await check("an album in Spotify: a pause made there shows, and at its end the next album follows", async () => {
      const f = spotify(), { p, ctx, errors } = await page(browser, { storage: { ...SP, "en-last-src": '"rym"', "en-last-rym": { slug: "schlager", key: null, name: "Schlager" } }, routes: c => f.routes(c) });
      await p.click("#toggle"); for (let i = 0; i < 40 && !f.album; i++) await p.waitForTimeout(200); const first = f.album; expect(first, "no album was started in Spotify");
      await p.waitForFunction(() => document.querySelector("#sTitle").textContent === "Album song", null, { timeout: 8000 });
      f.on = false; await p.waitForFunction(() => document.querySelector("#toggle").getAttribute("aria-label") === "Play", null, { timeout: 7000 });
      f.on = true; await p.waitForFunction(() => document.querySelector("#toggle").getAttribute("aria-label") === "Pause", null, { timeout: 10000 });
      f.pos = f.dur - 6; const seen = f.asked; for (let i = 0; i < 40 && f.asked === seen; i++) await p.waitForTimeout(200); await p.waitForTimeout(3500); f.foreign = RADIO; f.pos = 1;
      for (let i = 0; i < 50 && f.album === first; i++) await p.waitForTimeout(200);
      expect(f.album && f.album !== first, "the next album didn't start"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    // likes: Spotify's library, faked. lib.has: what is in Liked Songs; lib.no: Spotify refuses; lib.found: what its search finds
    const LIB = { ...SP, "en-sp-token": { ...SP["en-sp-token"], scope: "user-library-modify user-library-read user-modify-playback-state" } };
    const library = (lib, f) => async c => {
      if (f) await f.routes(c);
      await c.route(/^https:\/\/api\.spotify\.com\/v1\/(me\/library|search)/, r => {
        const q = r.request(), u = new URL(q.url()), id = (u.searchParams.get("uris") || "").slice(14), json = (status, x) => r.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }, body: x === undefined ? "" : JSON.stringify(x) });
        if (q.method() === "OPTIONS") return json(200);
        if (/search$/.test(u.pathname)) return json(200, { tracks: { items: lib.found || [] } });
        if (/contains$/.test(u.pathname)) return json(200, [lib.has.has(id)]);
        if (lib.no) return json(lib.no, { error: { status: lib.no, message: "Forbidden" } });
        q.method() === "PUT" ? lib.has.add(id) : lib.has.delete(id); return json(200);
      });
    };
    const said = (p, re) => p.waitForFunction(s => new RegExp(s).test(document.querySelector("#toast").textContent), re, { timeout: 5000 }), hearted = p => p.getAttribute("#like", "aria-pressed");

    await check("the heart puts a song in Spotify's Liked Songs, and says so when Spotify refuses", async () => {
      const lib = { has: new Set() }, { p, ctx, errors } = await page(browser, { storage: { ...last, ...LIB, "en-sp-play": false }, routes: library(lib) });
      await p.click("#toggle"); await isOn(p); await p.click("#like"); await said(p, "is in Spotify's Liked Songs"); expect(lib.has.has(s1.i), "not in Liked Songs");
      await p.click("#like"); expect(await hearted(p) === "false" && lib.has.has(s1.i), "taking it out of the Library touched Spotify's list");
      lib.no = 403; await p.click("#like"); await said(p, "didn't go to Spotify's Liked Songs. Spotify refused"); expect(await hearted(p) === "true", "not kept here"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("a song without a Spotify id is looked up there, and only the same song is saved", async () => {
      const x = { ...s1, t: "A song of its own", p: "0".repeat(40), i: "" }, item = (id, name, by) => ({ id: id.repeat(22), name, artists: [{ name: by }] }), lib = { has: new Set(), found: [item("k", x.t + " (Live)", x.a), item("c", x.t, "A Cover Band")] };
      const { p, ctx, errors } = await page(browser, { storage: { "en-last": { g: x.g, s: x }, ...LIB, "en-sp-play": false }, routes: library(lib) });
      const like = () => p.click("#like"); await p.click("#toggle"); await isOn(p); expect(await title(p) === x.t, "it plays " + await title(p));
      await like(); await said(p, "doesn't seem to have"); expect(!lib.has.size, "saved another song: " + [...lib.has]);
      await like(); lib.found.push(item("r", x.t + " - 2011 Remaster", x.a)); await like(); await said(p, "is in Spotify's Liked Songs"); expect([...lib.has].join() === "r".repeat(22), "saved " + [...lib.has]);
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("on an album in Spotify the heart saves the song playing, and then the next one", async () => {
      const lib = { has: new Set() }, f = spotify(), { p, ctx, errors } = await page(browser, { storage: { ...LIB, "en-last-src": '"rym"', "en-last-rym": { slug: "schlager", key: null, name: "Schlager" } }, routes: library(lib, f) });
      const at = t => p.waitForFunction(t => document.querySelector("#sTitle").textContent === t, t, { timeout: 9000 });
      await p.click("#toggle"); await at("Album song"); expect(await hearted(p) === "false", "full before it was pressed");
      await p.click("#like"); await said(p, "Album song” is in Spotify's Liked Songs"); expect(lib.has.has("a".repeat(22)), "the song isn't in Liked Songs"); expect(await hearted(p) === "true", "the heart isn't full");
      f.foreign = { id: "b".repeat(22), name: "Second song", album: { id: f.album.slice(14), name: "x" } }; await at("Second song"); expect(await hearted(p) === "false", "the next song shows as liked");
      await p.click("#like"); await said(p, "Second song” is in Spotify's Liked Songs"); expect(lib.has.has("b".repeat(22)) && await p.evaluate(() => RYMMode.isFav(RYMMode.favKey())), "the second song, or the album, isn't kept");
      f.foreign = RADIO; await at("Radio song"); await p.click("#like"); await said(p, "Radio song” is in Spotify's Liked Songs"); expect(lib.has.has(RADIO.id), "Spotify's own pick isn't in Liked Songs");
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("a like made while Spotify can't be reached goes there later, unless it was taken out", async () => {
      const lib = { has: new Set(), no: 503 }, { p, ctx, errors } = await page(browser, { storage: { ...last, ...LIB, "en-sp-play": false }, routes: library(lib) });
      await p.click("#toggle"); await isOn(p); await p.click("#like"); await said(p, "It will be tried again"); expect(!lib.has.size, "saved anyway");
      lib.no = 0; await p.evaluate(() => dispatchEvent(new Event("online"))); await said(p, "is in Spotify's Liked Songs now"); expect(lib.has.has(s1.i), "not saved later");
      expect((await p.evaluate(() => localStorage.getItem("en-like-later"))) === "[]", "still waiting");
      await p.click("#like"); lib.no = 503; lib.has.clear(); await p.click("#like"); await said(p, "It will be tried again"); await p.click("#like"); lib.no = 0;
      await p.evaluate(() => dispatchEvent(new Event("online"))); await p.waitForTimeout(2200); expect(!lib.has.size, "a song taken out was saved"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("likes that wait survive the link to Spotify expiring", async () => {
      const wait = ["a", "b"].map(c => ({ id: c.repeat(22), title: "Song " + c, artist: "Someone" })), h = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      const { p, ctx } = await page(browser, { storage: { ...last, "en-like-later": wait, "en-sp-play": false, "en-sp-token": { access: "x", refresh: "x", expires: 0, scope: "user-library-modify user-library-read", name: "t" } }, routes: async c => { await c.route(/^https:\/\/accounts\.spotify\.com\//, r => r.fulfill({ status: 400, contentType: "application/json", headers: h, body: '{"error":"invalid_grant"}' })); } });
      await p.evaluate(() => dispatchEvent(new Event("online"))); await p.waitForTimeout(2300); expect((await p.evaluate(() => JSON.parse(localStorage.getItem("en-like-later")).length)) === 2, "likes were forgotten"); await ctx.close();
    });

    await check("Settings puts the songs kept earlier in Liked Songs, only those not there yet", async () => {
      const kept = [s1, { ...s2, i: "k".repeat(22), t: "Another", p: "1".repeat(40) }, { ...s2, i: "", t: "Nowhere to be found", p: "2".repeat(40) }], sent = [];
      const { p, ctx, errors } = await page(browser, { storage: { ...last, ...LIB, "en-sp-play": false, "en-favS": kept }, routes: async c => { await c.route(/^https:\/\/api\.spotify\.com\//, r => {
        const u = new URL(r.request().url()), ids = (u.searchParams.get("uris") || "").split(",").map(x => x.slice(14)), h = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
        if (r.request().method() === "PUT") sent.push(...ids); return r.fulfill({ status: 200, contentType: "application/json", headers: h, body: /contains/.test(u.pathname) ? JSON.stringify(ids.map(i => i === s1.i)) : /search/.test(u.pathname) ? '{"tracks":{"items":[]}}' : "" }); }); } });
      await p.evaluate(() => __app.show("more")); await p.click("#catchUp"); await said(p, "1 song added to Liked Songs. 1 already there. 1 not found on Spotify."); expect(sent.join() === "k".repeat(22), "sent " + sent);
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("sync that GitHub refuses, and a phone with no room left, are said out loud", async () => {
      const { p, ctx } = await page(browser, { storage: { ...last, "en-sync-token": JSON.stringify("ghp_" + "a".repeat(36)), "en-sync-gist": '"abc123"' }, routes: c => c.route(/^https:\/\/api\.github\.com\//, r => r.fulfill({ status: 401, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: "{}" })) });
      await said(p, "Sync has stopped. GitHub didn't accept the token");
      await p.click("#toggle"); await isOn(p); await p.evaluate(() => { const real = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (/sync-room|favS/.test(k)) throw new Error("full"); return real.call(this, k, v); }; });
      await p.click("#like"); await said(p, "no room left"); await ctx.close();
    });

    await check("Sign in with Google on the phone: the website's Library and settings come, the phone's go there, and it doesn't write again and again", async () => {
      let rec; const { p, ctx, errors } = await page(browser, { storage: { ...last, "en-favG": [G2.slug], "en-size": '"s"' }, routes: async c => { rec = await google(c, google.record(4, { genres: [G.slug, "not-a-genre"], songs: [{ ...s1, extra: "site" }], settings: { keepPlaying: false, theme: "dark", moveOnAfter: 10 } })); } });
      await p.evaluate(() => { Android.googleSignIn = () => setTimeout(() => googleBack("", "No Google account was found on this phone."), 30); }); await p.click("#gear"); await p.click("#googleBtn"); await p.waitForFunction(() => /No Google account/.test(document.querySelector("#syncBody").textContent));
      await p.evaluate(() => { Android.googleSignIn = () => setTimeout(() => googleBack("google-token", ""), 30); }); await p.click("#googleBtn"); await p.waitForFunction(() => /pan@example\.com/.test(document.querySelector("#syncBody").textContent)); await p.waitForTimeout(2000);
      const d = rec.doc(); expect(rec.asked[0].includes("google-token"), "Android's token wasn't used"); expect(d.genres.length === 3 && d.genres.includes("not-a-genre") && d.songs[0].extra === "site" && d.settings.theme === "dark" && d.settings.phoneSize === "s", "the record: " + rec.rec.doc);
      expect(!(await p.isChecked("#keep")) && await p.evaluate(() => localStorage.getItem("en-auto-n")) === "10" && (await p.evaluate(() => JSON.parse(localStorage.getItem("en-favG")).length)) === 2, "the website's settings or genres aren't here");
      const n = rec.writes; for (let i = 0; i < 2; i++) { await p.evaluate(() => GistSync.sync()); await p.waitForTimeout(400); } await p.reload({ waitUntil: "load" }); await p.waitForTimeout(3000); expect(rec.writes === n, "it wrote again with nothing new"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    const site = ctx => ctx.route(/^https:\/\/acosmiccake\.github\.io\/every-noise-explorer\/data\//, r => { const f = path.resolve(__dirname, "..", new URL(r.request().url()).pathname.replace("/every-noise-explorer/", "")); return fs.existsSync(f) ? r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(f) }) : r.abort(); });
    await check("a page made new while a sound plays on takes that up too", async () => {
      const a = await page(browser, { routes: site });
      await a.p.evaluate(() => Sounds.playNode("instruments", "Q395212")); await isOn(a.p);
      const [f, t] = await a.p.evaluate(() => [JSON.parse(localStorage.getItem("en-last-sound")), __player.title]); await a.ctx.close();
      const { p, ctx, errors } = await page(browser, { storage: { "en-last-sound": f }, on: t, routes: site });
      await isOn(p); expect(await p.evaluate(() => __app.nowIs().src) === "sound", "not shown as a sound"); expect(await title(p) === (f.title || t), "it shows " + await title(p));
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("an album YouTube won't play doesn't show as playing, and the next one follows", async () => {
      const seen = [], { p, ctx, errors } = await page(browser, { storage: { "en-last-src": '"rym"', "en-last-rym": { slug: "calypso", key: null, name: "Calypso" } }, routes: ctx => ctx.route(/^https:\/\/www\.youtube\.com\/embed\//, r => {
        seen.push(r.request().url()); const bad = seen.length === 1;
        return r.fulfill({ contentType: "text/html", body: `<script>const t = m => parent.postMessage(JSON.stringify(m), "*"); setTimeout(() => ${bad ? 't({ event: "onError", info: 150 })' : 't({ event: "infoDelivery", info: { playerState: 1, currentTime: 1, duration: 900 } })'}, 300);</script>` });
      }) });
      await p.click("#toggle"); await p.waitForFunction(() => document.querySelector("#toggle").getAttribute("aria-label") === "Play" && RYMMode.now(), null, { timeout: 8000 });
      const was = await p.evaluate(() => RYMMode.now().album);
      await p.waitForFunction(a => RYMMode.now().album !== a, was, { timeout: 6000 }); await isOn(p); await p.waitForTimeout(600); await isOn(p);
      expect(seen.length > 1 && !errors.length, errors.join("; ")); await ctx.close();
    });

    await check("the sign-in to Spotify gone while a song plays shows it paused", async () => {
      const f = spotify(), { p, ctx } = await page(browser, { storage: SP, routes: c => f.routes(c) });
      await spGenre(p); await p.waitForTimeout(1500); await isOn(p); await p.evaluate(() => Sp.unlink());
      await p.waitForFunction(() => document.querySelector("#toggle").getAttribute("aria-label") === "Play", null, { timeout: 2000 }); await ctx.close();
    });

    await check("after hours asleep, the app shows what Spotify plays instead of playing its own over it", async () => {
      const f = spotify(), { p, ctx } = await page(browser, { storage: SP, routes: c => f.routes(c) });
      await spGenre(p); await p.waitForTimeout(1800); const n = f.plays.length;
      f.foreign = RADIO; await p.evaluate(() => { const real = Date.now; Date.now = () => real() + 2 * 3600e3; }); await p.waitForFunction(() => document.querySelector("#sTitle").textContent === "Radio song", null, { timeout: 7000 });
      expect(f.plays.length === n, "it played its own song over it"); await ctx.close();
    });

    await check("music started in Spotify while the app sat idle is shown when the app opens again", async () => {
      const f = spotify(), { p, ctx } = await page(browser, { storage: SP, routes: c => f.routes(c) });
      await p.waitForTimeout(600); f.foreign = RADIO; f.on = true; await p.evaluate(() => { fromNative("hidden"); fromNative("shown"); });
      await p.waitForFunction(() => document.querySelector("#sTitle").textContent === "Radio song", null, { timeout: 4000 }); await isOn(p); await ctx.close();
    });

    await check("a next song that isn't on Spotify doesn't leave Spotify with nothing to go on to", async () => {
      const f = spotify(), { p, ctx, errors } = await page(browser, { storage: SP, routes: c => f.routes(c) });
      const isSp = id => /^[0-9A-Za-z]{22}$/.test(id || "");
      const near = await p.evaluate(async () => { const g = __app.G.find(g => g.slug === "shoegaze"); __app.startGenre(g); await new Promise(r => setTimeout(r, 1500)); return g.songs[(g.at + 1) % g.songs.length].track_id; });
      expect(!isSp(near), "this genre's second song is on Spotify now, pick another genre"); expect(f.list.length > 3, "handed " + f.list.length);
      const id = f.list[2]; f.at = 2; await p.waitForFunction(id => __app.playing().track_id === id, id, { timeout: 6000 });
      const left = f.list.slice(3); await p.click("#next"); await p.waitForFunction(id => __app.playing().track_id === id, left[0], { timeout: 4000 });
      expect(await p.evaluate(id => !__app.playing().played.has(id), near), "the song passed over counts as heard"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    const reopen = p => p.evaluate(() => { fromNative("hidden"); fromNative("shown"); }), showsRadio = (p, ms) => p.waitForFunction(() => document.querySelector("#sTitle").textContent === "Radio song", null, { timeout: ms });
    await check("opening the app over a song paused in it shows what Spotify plays, and Next goes on from there", async () => {
      const f = spotify(), { p, ctx, errors } = await page(browser, { storage: { ...SP, ...last }, on: s1.t, routes: c => f.routes(c) });
      await isOn(p); await p.click("#toggle"); await p.waitForTimeout(300); expect(await title(p) === s1.t, "not the paused song");
      f.foreign = RADIO; f.on = true; await reopen(p); await showsRadio(p, 3000); await isOn(p);
      await p.click("#next"); await p.waitForFunction(() => document.querySelector("#sTitle").textContent !== "Radio song", null, { timeout: 4000 }); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("opened before the network is back, the app asks Spotify again by itself", async () => {
      let down = true; const f = spotify(), { p, ctx } = await page(browser, { storage: SP, routes: async c => { await f.routes(c); await c.route(/^https:\/\/api\.spotify\.com\//, r => down ? r.abort() : r.fallback()); } });
      f.foreign = RADIO; f.on = true; await reopen(p); await p.waitForTimeout(700); down = false; await showsRadio(p, 5000); await ctx.close();
    });

    await check("closed by the phone while Spotify went on, it opens on the song Spotify stopped at", async () => {
      const f = spotify(), a = await page(browser, { storage: SP, routes: c => f.routes(c) }); await spGenre(a.p); await a.p.waitForTimeout(1500);
      const kept = await a.p.evaluate(() => ({ "en-last": JSON.parse(localStorage.getItem("en-last")), "en-sp-ahead": JSON.parse(localStorage.getItem("en-sp-ahead")) })); await a.ctx.close();
      f.at = 3; f.on = false; const was = kept["en-last"].s.t, { p, ctx } = await page(browser, { storage: { ...SP, ...kept }, routes: c => f.routes(c) });
      await p.waitForFunction(t => document.querySelector("#sTitle").textContent !== t, was, { timeout: 4000 });
      expect(await p.evaluate(() => JSON.parse(localStorage.getItem("en-last")).s.i) === f.list[3], "another song"); expect(!f.on, "it started playing"); await ctx.close();
    });

    const native = (p, ev) => p.evaluate(ev => fromNative(ev), ev), player = p => p.evaluate(() => JSON.parse(JSON.stringify(__player)));
    await check("the notification while Spotify plays has the song, and its buttons pause, play, go on and keep", async () => {
      const f = spotify(), { p, ctx, errors } = await page(browser, { storage: SP, routes: c => f.routes(c) }); await spGenre(p); await p.waitForTimeout(1500);
      let P = await player(p); expect(P.following && P.sp.on && P.sp.title === await title(p) && P.sp.kept === 0, "it shows " + JSON.stringify(P.sp));
      await native(p, "keep"); await p.waitForFunction(() => __player.sp.kept === 1, null, { timeout: 2000 });
      await native(p, "sp-pause"); await p.waitForFunction(() => !__player.sp.on, null, { timeout: 3000 }); expect(!f.on, "Spotify plays on");
      await native(p, "sp-pause"); await p.waitForTimeout(500); expect(!f.on, "a second Pause started it again");
      await native(p, "sp-play"); await p.waitForFunction(() => __player.sp.on, null, { timeout: 3000 }); await p.waitForTimeout(300); expect(f.on, "Play did nothing");
      const was = await title(p); await native(p, "sp-next"); await p.waitForFunction(t => __player.sp.title !== t && __player.sp.title === document.querySelector("#sTitle").textContent, was, { timeout: 4000 });
      await native(p, "sp-prev"); await p.waitForFunction(t => __player.sp.title === t, was, { timeout: 4000 }); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("the notification while YouTube plays: a loading video counts as on, has its time, and pauses, plays and seeks", async () => {
      const { p, ctx, errors } = await page(browser, {}); await p.evaluate(() => { // YouTube's player, faked: it loads until __yt.go()
        const Y = window.__yt = { at: 0, st: -1, paused: 0, seeks: [], go() { Y.set(1); }, set(s) { Y.st = s; Y.o.events.onStateChange({ data: s }); } };
        window.YT = { Player: function (el, o) { Y.o = o; Object.assign(this, { setVolume() {}, getVideoData: () => ({ video_id: o.videoId }), loadVideoById() { Y.set(3); }, cueVideoById() {}, playVideo() { Y.set(Y.at ? 1 : 3); }, pauseVideo() { Y.paused++; Y.set(2); }, stopVideo() {}, seekTo(s) { Y.at = s; Y.seeks.push(s); }, getCurrentTime: () => Y.at, getDuration: () => Y.at ? 240 : 0 }); setTimeout(() => o.events.onReady({ target: this })); } };
      });
      await p.evaluate(s => { const g = __app.G.find(x => x.slug === s); g.songs = [1, 2].map(i => ({ track: "Video " + i, artist: "Someone", track_id: "v" + i, preview: "", url: "", page: "", via: "", yt: "abcdefghijk" })); Object.assign(g, g.songs[0]); __app.startGenre(g); }, G.slug); await p.waitForFunction(() => window.__yt.st === 3, null, { timeout: 5000 }); await p.waitForTimeout(200);
      let P = await player(p); expect(P.yt && P.yt.on && !P.at.runs, "a loading video shows " + JSON.stringify([P.yt, P.at])); expect(/^#/.test(P.look.color) && P.look.kept === 0, "no colour or heart");
      await native(p, "ext-pause"); await p.waitForFunction(() => __player.yt && !__player.yt.on, null, { timeout: 2000 }); await p.evaluate(() => __yt.go()); await p.waitForTimeout(1200); expect(await p.evaluate(() => __yt.st === 2 && !__player.yt.on), "paused while loading, it started anyway");
      await native(p, "ext-play"); await p.evaluate(() => { __yt.at = 30; __yt.go(); }); await p.waitForFunction(() => __player.yt.on && __player.at.runs && __player.at.ms >= 30000 && __player.at.length === 240000, null, { timeout: 4000 });
      await native(p, "ext-seek:90000"); expect(await p.evaluate(() => __yt.seeks.at(-1)) === 90, "it didn't seek");
      await native(p, "prev"); expect(await p.evaluate(() => __yt.seeks.at(-1)) === 0, "Back with nothing before it isn't from the top"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("with Keep playing off, the notification shows a preview that ended as paused", async () => {
      const { p, ctx } = await page(browser, { storage: { "en-keep": false } }); await pick(p); await isOn(p); await p.evaluate(() => { __player.calls.length = 0; fromNative("ended"); });
      await p.waitForTimeout(300); expect((await player(p)).calls.includes("pause"), "the player wasn't told"); await ctx.close();
    });

    const canWake = async (p, f) => { await p.exposeFunction("wakeUp", () => { f.wakes = (f.wakes || 0) + 1; f.dev = "d9"; f.open = true; }); await p.evaluate(() => { Android.wakeSpotify = () => wakeUp(); }); };
    await check("Spotify paused: a change to what follows doesn't start the music, and Play brings the new songs", async () => {
      const f = spotify(), { p, ctx, errors } = await page(browser, { storage: SP, routes: c => f.routes(c) }); await spGenre(p); await p.waitForTimeout(1500);
      await p.click("#toggle"); await p.waitForTimeout(500); expect(!f.on, "it wasn't paused"); const n = f.plays.length;
      await p.evaluate(() => document.querySelector("#keep").click()); await p.waitForTimeout(700); expect(!f.on && f.plays.length === n, "changing Keep playing started the music");
      await p.click("#toggle"); await p.waitForTimeout(600); expect(f.on && f.list.length === 1, "Play kept the old songs: " + f.list.length); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("Spotify under a new id: the bar still moves the song, and another player still silences it", async () => {
      const f = spotify(), { p, ctx } = await page(browser, { storage: SP, routes: c => f.routes(c) }); await spGenre(p); await p.waitForTimeout(1800);
      f.dev = "d2"; await p.evaluate(() => Sp.player.seek(90)); await p.waitForTimeout(600); expect(f.pos === 90, "it is at " + f.pos);
      f.dev = "d3"; await p.evaluate(() => Sp.player.stop()); await p.waitForTimeout(600); expect(!f.on, "Spotify plays on"); await ctx.close();
    });

    await check("the songs after this one are handed over again when Spotify didn't take them", async () => {
      const f = spotify(), { p, ctx } = await page(browser, { storage: SP, routes: c => f.routes(c) }); await spGenre(p); await p.waitForTimeout(1500);
      let no = 2; await ctx.route(/me\/player\/play/, r => r.request().method() === "PUT" && no-- > 0 ? r.fulfill({ status: 500, headers: { "access-control-allow-origin": "*" }, body: "" }) : r.fallback());
      await p.evaluate(() => document.querySelector("#keep").click()); for (let i = 0; i < 40 && f.list.length > 1; i++) await p.waitForTimeout(200);
      expect(f.list.length === 1 && f.on, "Spotify still has " + f.list.length); await ctx.close();
    });

    await check("paused for so long that Spotify forgot the song: Play goes on where it was", async () => {
      const f = spotify(), { p, ctx } = await page(browser, { storage: SP, routes: c => f.routes(c) }); await canWake(p, f); await spGenre(p); await p.waitForTimeout(500); f.pos = 90; await p.waitForTimeout(2500);
      await p.click("#toggle"); await p.waitForTimeout(500); const id = f.list[0]; Object.assign(f, { open: false, on: false, list: [] }); await p.waitForTimeout(8000);
      await p.click("#toggle"); for (let i = 0; i < 40 && !f.on; i++) await p.waitForTimeout(200); expect(f.on && f.list[0] === id && f.pos >= 89, `it plays ${f.list[0]} from ${f.pos}`); await ctx.close();
    });

    await check("Pause works right after an album in Spotify gave way to a song", async () => {
      const f = spotify(), { p, ctx } = await page(browser, { storage: SP, routes: c => f.routes(c) }); await spGenre(p); await p.waitForTimeout(1500);
      const id = await p.evaluate(async () => { const id = Sp.player.current(); Sp.playAlbum("b".repeat(22)); await new Promise(r => setTimeout(r, 600)); Sp.player.start(id, []); return id; });
      await p.waitForTimeout(1300); expect(f.on && f.list[0] === id, "the song didn't start"); await p.evaluate(() => Sp.player.pause()); await p.waitForTimeout(600); expect(!f.on, "Spotify plays on"); await ctx.close();
    });

    await check("a podcast in Spotify shows, with its show", async () => {
      const f = spotify(), { p, ctx } = await page(browser, { storage: SP, routes: async c => { await f.routes(c); await c.route(/me\/player\?/, r => /episode/.test(r.request().url()) ? r.fallback() : r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: '{"is_playing":true,"item":null}' })); } });
      f.foreign = { id: "e".repeat(22), name: "Episode 5", type: "episode", show: { name: "The Show" }, artists: undefined }; f.on = true; await reopen(p);
      await p.waitForFunction(() => document.querySelector("#sTitle").textContent === "Episode 5" && document.querySelector("#sArtist").textContent === "The Show", null, { timeout: 5000 }); await isOn(p); await ctx.close();
    });

    await check("a page made new over a paused preview takes it up, and Play goes on with it", async () => {
      const { p, ctx } = await page(browser, { storage: last, on: s1.t }); await isOn(p); await ctx.close();
      const b = await page(browser, { storage: last, on: s1.t, paused: true }); await b.p.waitForTimeout(2500); await b.p.click("#toggle"); await b.p.waitForTimeout(500);
      const P = await player(b.p); expect(P.playing && !P.calls.some(c => /^play/.test(c)), "it started over: " + P.calls); await b.ctx.close();
    });

    const btn = (p, label, ms) => p.waitForFunction(l => document.querySelector("#toggle").getAttribute("aria-label") === l, label, { timeout: ms });
    await check("Play after the phone closed Spotify opens it and goes on with the album", async () => {
      const f = spotify(), { p, ctx, errors } = await page(browser, { storage: { ...SP, "en-last-src": '"rym"', "en-last-rym": { slug: "schlager", key: null, name: "Schlager" } }, routes: c => f.routes(c) }); await canWake(p, f);
      await p.click("#toggle"); await p.waitForFunction(() => document.querySelector("#sTitle").textContent === "Album song", null, { timeout: 12000 }); const was = f.album;
      Object.assign(f, { open: false, on: false, album: "" }); await btn(p, "Play", 9000);
      await p.click("#toggle"); for (let i = 0; i < 40 && !f.album; i++) await p.waitForTimeout(200);
      expect(f.wakes && f.album === was, "the album didn't go on: " + f.album); await btn(p, "Pause", 5000); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("Play after the phone closed Spotify plays the song chosen there again", async () => {
      const f = spotify(), { p, ctx } = await page(browser, { storage: SP, routes: c => f.routes(c) }); await canWake(p, f);
      f.foreign = RADIO; f.on = true; await reopen(p); await showsRadio(p, 4000); Object.assign(f, { open: false, on: false, foreign: null }); await btn(p, "Play", 9000);
      await p.click("#toggle"); for (let i = 0; i < 40 && !f.on; i++) await p.waitForTimeout(200); expect(f.on && f.list[0] === RADIO.id, "it plays " + f.list[0]); await ctx.close();
    });

    await check("a preview after an album in Spotify stops the album", async () => {
      const f = spotify(), { p, ctx } = await page(browser, { storage: { ...SP, "en-last-src": '"rym"', "en-last-rym": { slug: "schlager", key: null, name: "Schlager" } }, routes: c => f.routes(c) });
      await p.click("#toggle"); for (let i = 0; i < 40 && !f.on; i++) await p.waitForTimeout(200); expect(f.on, "no album started");
      await p.evaluate(g => { const o = __app.G.find(x => x.slug === g); o.songs = o.songs || [{ track: "Only here", artist: "Someone", track_id: "p:x", preview: "x", url: "", page: "", via: "" }]; __app.startGenre(o); }, G.slug); await p.waitForFunction(() => __player.playing, null, { timeout: 6000 }); await p.waitForTimeout(500);
      expect(!f.on, "the album plays on under it"); await ctx.close();
    });

    await check("a song that Spotify plays under another id is still the app's own, and the next ones follow", async () => {
      const f = spotify(), { p, ctx, errors } = await page(browser, { storage: SP, routes: c => f.routes(c) }); await spGenre(p); await p.waitForTimeout(1500);
      const songs = await p.evaluate(ids => ids.map(id => __app.playing().songs.find(s => s.track_id === id)).map(s => ({ id: s.track_id, t: s.track, a: s.artist })), f.list.slice(0, 3)), n = f.plays.length;
      f.other = Object.fromEntries(songs.map((s, i) => [s.id, { id: "L" + i + "x".repeat(20), name: s.t + (i ? " - 2011 Remaster" : ""), artists: s.a.split(", ").map(name => ({ name })) }]));
      for (const i of [1, 2]) { f.at = i; await p.waitForFunction(id => __app.playing().track_id === id, songs[i].id, { timeout: 6000 }); }
      expect(await p.evaluate(() => __app.nowIs().src) === "song", "shown as a song from outside"); expect(f.plays.length === n, "the song was started over"); await isOn(p); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    for (const [how, name] of [["spelled a little differently", t => t.slice(0, -2) + t.slice(-1) + t.slice(-2, -1)], ["under a quite different title", () => "Something else entirely"]])
      await check("a song Spotify has under another id and " + how + " is followed: a pause there shows, and it isn't started again", async () => {
        const f = spotify(); f.rename = name; const { p, ctx, errors } = await page(browser, { storage: SP, routes: c => f.routes(c) }); await spGenre(p); await p.waitForTimeout(300);
        const id = f.list[0], s = await p.evaluate(id => { const s = __app.playing().songs.find(s => s.track_id === id); return { t: s.track, a: s.artist }; }, id), n = f.plays.length;
        f.other = { [id]: { id: "L".repeat(22), name: name(s.t), artists: s.a.split(", ").map(name => ({ name })) } }; f.pos = 1;
        await p.waitForTimeout(7000); expect(f.plays.length === n, "the song was started again"); await isOn(p);
        f.on = false; await btn(p, "Play", 6000); expect(await p.evaluate(() => __app.nowIs().src) === "song", "shown as a song from outside"); expect(!errors.length, errors.join("; ")); await ctx.close();
      });

    await check("while you type, the small player and the tabs make way, and a page scrolled down keeps Back and its name", async () => {
      const { p, ctx } = await page(browser, { storage: last }); await p.click("#toggle"); await isOn(p); await p.click("#t-explore"); await p.click("#q"); await p.setViewportSize({ width: 216, height: 220 });
      await p.waitForFunction(() => getComputedStyle(document.querySelector("nav")).display === "none" && getComputedStyle(document.querySelector("#mini")).display === "none", null, { timeout: 2000 });
      await p.setViewportSize({ width: 216, height: 432 }); await p.waitForFunction(() => getComputedStyle(document.querySelector("nav")).display !== "none", null, { timeout: 2000 });
      await p.evaluate(s => __app.openPage(__app.G.find(g => g.slug === s)), G.slug); await p.waitForSelector("#page .list li >> nth=8"); await p.evaluate(() => { document.querySelector("#page").scrollTop = 400; });
      await p.waitForSelector(".pBar .iconBtn", { state: "visible" }); expect(await p.textContent(".pBarName") === G.genre, "another name"); await p.click(".pBar .iconBtn"); expect(await p.isHidden("#page"), "Back didn't close it"); await ctx.close();
    });

    await check("with a video, everything that steers it is on the screen of a 3-inch phone", async () => {
      const { p, ctx } = await page(browser, { storage: last }); await p.setViewportSize({ width: 216, height: 360 });
      const low = await p.evaluate(() => { document.querySelector("#v-now").classList.add("ytOn"); document.querySelector("#face").hidden = true; document.querySelector("#ytCard").hidden = false; const h = document.querySelector("nav").getBoundingClientRect().top; return ["gear", "prev", "toggle", "next", "nowMore"].filter(id => document.getElementById(id).getBoundingClientRect().bottom > h + 1); });
      expect(!low.length, "under the edge: " + low.join(", ")); await ctx.close();
    });

    await check("a request that hung while the phone slept doesn't hold up the next look at Spotify", async () => {
      const f = spotify(); f.hang = true; const { p, ctx } = await page(browser, { storage: SP, routes: c => f.routes(c) });
      f.foreign = RADIO; f.on = true; await p.waitForTimeout(3000); f.hang = false; await reopen(p); await showsRadio(p, 5000); await ctx.close();
    });

    await check("while Spotify opens after Play, the button stays on Pause, and Pause meanwhile keeps it quiet", async () => {
      const f = spotify(), { p, ctx } = await page(browser, { storage: SP, routes: c => f.routes(c) });
      await p.exposeFunction("wakeUp", () => { setTimeout(() => { f.dev = "d9"; f.open = true; }, 5000); }); await p.evaluate(() => { Android.wakeSpotify = () => wakeUp(); });
      const shut = () => Object.assign(f, { open: false, on: false, foreign: null }), radio = async () => { f.foreign = RADIO; f.on = true; await reopen(p); await showsRadio(p, 6000); await btn(p, "Pause", 9000); shut(); await btn(p, "Play", 9000); };
      await radio(); await p.evaluate(() => { window.__off = 0; new MutationObserver(() => { if (document.querySelector("#toggle").getAttribute("aria-label") === "Play") __off++; }).observe(document.querySelector("#toggle"), { attributes: true }); });
      await p.click("#toggle"); for (let i = 0; i < 50 && !f.on; i++) await p.waitForTimeout(200); await p.waitForTimeout(1500); expect(f.on, "it never played"); expect(!(await p.evaluate(() => __off)), "the button went back to Play"); await isOn(p);
      shut(); await btn(p, "Play", 9000); await p.click("#toggle"); await btn(p, "Pause", 1000); await p.waitForTimeout(1500); await p.click("#toggle"); await p.waitForTimeout(6500);
      expect(!f.on, "it plays although it was paused"); await btn(p, "Play", 1000); await ctx.close();
    });

    await check("Pause just after Play stays, also when Spotify only starts a moment after taking the play", async () => {
      const f = spotify(), { p, ctx } = await page(browser, { storage: { ...SP, "en-last-src": '"rym"', "en-last-rym": { slug: "schlager", key: null, name: "Schlager" } }, routes: c => f.routes(c) }); await canWake(p, f);
      const quiet = async what => { await p.waitForTimeout(7000); expect(!f.on, what + " plays although it was paused"); await btn(p, "Play", 1000); };
      f.late = 1500; await p.click("#toggle"); for (let i = 0; i < 40 && !f.album; i++) await p.waitForTimeout(100); await btn(p, "Pause", 3000); await p.click("#toggle"); await quiet("a new album");
      await p.click("#toggle"); for (let i = 0; i < 40 && !f.on; i++) await p.waitForTimeout(200); expect(f.on, "Play doesn't go on"); await p.waitForFunction(() => document.querySelector("#sTitle").textContent === "Album song", null, { timeout: 9000 });
      Object.assign(f, { open: false, on: false, album: "" }); await btn(p, "Play", 9000); await p.click("#toggle"); await p.waitForTimeout(700); await p.click("#toggle"); await quiet("the album"); await ctx.close();
    });

    const hits = async (p, q) => { await p.fill("#q", q); await p.waitForFunction(() => !document.querySelector("#hits").hidden && !/Searching/.test(document.querySelector("#hits").textContent)); await p.waitForTimeout(600); return p.$$eval("#hits .hit b", l => l.map(b => b.textContent)); };
    await check("the search finds names however they are spaced and dotted, and an artist with an album", async () => {
      const { p, ctx, errors } = await page(browser); await p.click("#t-explore");
      for (const [q, want] of [["hiphop", "hip hop"], ["lofi", "lo-fi"], ["drum & bass", "drum and bass"], ["rnb", "r&b"], ["shoe gaze", "shoegaze"], ["acdc", "AC/DC"], ["guns n roses", "Guns N' Roses"], ["radiohead ok computer", "OK Computer"]]) { const l = await hits(p, q); expect(l.includes(want), `${q}: ${l.slice(0, 5).join(", ")}`); }
      expect((await hits(p, "hip hop"))[0] === "hip hop", "the exact name isn't first");
      await p.evaluate(() => __app.setMode("rym")); await p.waitForTimeout(1500); await hits(p, "acdc"); await p.click("#hits .btn:has-text('Look in all genres')"); await p.waitForFunction(() => [...document.querySelectorAll("#hits .hit b")].some(b => b.textContent === "AC/DC"), null, { timeout: 4000 }); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("a slip in a name gets Did you mean, and the last searches come back with an empty box", async () => {
      const { p, ctx, errors } = await page(browser); await p.click("#t-explore");
      const l = await hits(p, "radiohaed"); expect(/Did you mean/.test(await p.textContent("#hits")) && l.includes("Radiohead"), "no Radiohead: " + l.join(", ")); expect((await hits(p, "shoegazze"))[0] === "shoegaze", "no shoegaze"); expect((await hits(p, "icelnad"))[0] === "Iceland", "no Iceland");
      await p.evaluate(() => __app.setMode("rym")); await p.waitForTimeout(1500); expect((await hits(p, "radiohaed"))[0] === "Radiohead" && await p.locator("#hits .btn:has-text('Look in all genres')").count(), "Only RYM: no Radiohead"); expect((await hits(p, "ok computr"))[0] === "OK Computer", "no OK Computer");
      expect(!(await hits(p, "various")).some(t => /\d\.\d\d /.test(t)), "a rating in an artist's name"); await p.evaluate(() => __app.setMode("explore")); await p.waitForTimeout(300); await hits(p, "shoegazze");
      await p.click("#hits .hit >> nth=0"); await p.waitForSelector("#page:not([hidden])"); await p.evaluate(() => __app.show("explore")); await p.click("#q");
      expect(/Your last searches/.test(await p.textContent("#hits")), "no last searches"); await p.click("#hits .hit >> nth=0"); await p.waitForFunction(() => /shoegaze/.test([...document.querySelectorAll("#hits .hit b")].map(b => b.textContent).join()));
      await p.fill("#q", ""); await p.click("#hits .link"); expect(await p.isHidden("#hits"), "they stay after Forget them"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("a part folded out in the filters stays open when something in it is pressed off again", async () => {
      const { p, ctx } = await page(browser, { storage: { "en-view": '"list"' } }); await p.click("#t-explore"); await p.click("#filterBtn");
      const d = "#sheetBody details", open = () => p.$eval(d, x => x.open); await p.click(d + " summary"); for (let i = 0; i < 3; i++) await p.click(d + " .pills button >> nth=0");
      expect(await open(), "it folded shut"); expect(await p.isHidden("#chips"), "a filter is left"); await ctx.close();
    });

    await check("filters of All genres don't show, or hide a genre on the map, under another lens", async () => {
      const { p, ctx, errors } = await page(browser); await p.click("#t-explore");
      await p.evaluate(() => { const { S, G } = __app; S.fam.add("Jazz"); S.artist = { n: "Somebody", set: new Set([1]) }; __app.setMode("weird"); }); await p.waitForFunction(() => /weirdest/.test(__app.S.count));
      expect(await p.isHidden("#chips"), "a chip of All genres shows: " + await p.textContent("#chips"));
      const name = await p.evaluate(() => { const r = new Set(__app.results()), g = __app.G.find(g => !r.has(g) && !g.fam.has("Jazz")); __app.openPage(g); return g.genre; });
      await p.click("#page [aria-label='Show it on the map']"); expect(await p.evaluate(n => __app.results().some(g => g.genre === n), name), name + " isn't on the map");
      await p.evaluate(() => __app.setMode("rym")); await p.waitForTimeout(1500); const both = await p.evaluate(() => { const g = __app.G.find(g => g.genre === "shoegaze"); __app.openPage(g); return g.genre; });
      await p.click("#page [aria-label='Show it on the map']"); await p.waitForTimeout(500);
      expect(await p.evaluate(() => __app.S.mode === "rym" && !!__app.MAP.sel.r && isFinite(__app.MAP.x)), both + " isn't picked on RYM's map"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("Not this can be undone, and Clear the history forgets which genres were heard", async () => {
      const { p, ctx } = await page(browser, { storage: { "en-heard": [G.slug, G2.slug], "en-hist": [{ ...s1, at: Date.now() }] } });
      await p.click("#t-explore"); await p.evaluate(() => __app.setMode("weird")); await p.waitForFunction(() => /weirdest/.test(__app.S.count)); const was = await p.evaluate(() => __app.S.count);
      await p.evaluate(() => __app.openPage(__app.results()[0])); await p.click("#page .pActs [aria-label=More]"); await p.click("#sheetBody .opt:has-text('Not this')"); expect(await p.evaluate(() => __app.S.count) !== was, "nothing was hidden");
      await p.click("#toast button"); expect(await p.evaluate(() => __app.S.count) === was, "Undo didn't bring them back");
      await p.click("#t-library"); await p.click("#lib-history"); await p.click("#libBody .link:has-text('Clear')"); await p.click("#sheetBody .btn.primary"); expect(await p.evaluate(() => localStorage.getItem("en-heard")) === "[]", "still remembered"); await ctx.close();
    });
  } finally { await browser.close(); server.kill(); }
  console.log(failures ? `${failures} failed` : "all passed"); process.exit(failures ? 1 : 0);
})();
