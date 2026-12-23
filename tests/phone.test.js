"use strict";
/* The phone app's page in a real browser, at the phone's size, with Android's player, Spotify and the previews faked:
     python scripts/build_phone.py && node tests/phone.test.js
   ONLY="Undo" runs just the checks whose name matches. Any failure ends with exit code 1. */
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const ROOT = path.resolve(__dirname, "../android/app/src/main/assets"), PORT = 8811, BASE = `http://127.0.0.1:${PORT}/`;

let failures = 0;
async function check(name, fn) {
  if (!new RegExp(process.env.ONLY || "").test(name)) return;
  try { await fn(); console.log("ok   " + name); }
  catch (e) { failures++; console.log("FAIL " + name + "\n     " + String(e && e.message || e).split("\n")[0]); }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

// Android's side of the app: a player that "plays" whatever it is given. on: what already plays when the page starts
const ANDROID = on => {
  const P = window.__player = { url: on ? "x" : "", title: on || "", playing: !!on, calls: [] }, say = ev => setTimeout(() => window.fromNative && fromNative(ev), 30), kv = {};
  window.Android = {
    play(url, title) { P.calls.push("play " + title); Object.assign(P, { url, title, playing: false }); setTimeout(() => { P.playing = true; say("playing"); }, 60); },
    queue() {}, toggle() { P.playing = !P.playing; say("state"); }, pause() { P.playing = false; P.calls.push("pause"); say("state"); }, stop() { P.playing = false; }, seek() {},
    isPlaying: () => P.playing, nowTitle: () => P.title, position: () => 1000, duration: () => 30000, openUrl() {}, wakeSpotify() {}, model: () => "Test Phone", version: () => "test",
    ytNow() {}, ytEnd() {}, load: k => kv[k] || null, save: (k, v) => { kv[k] = v; }, rymFetch() {}, rymFetchChart() {},
  };
};

async function page(browser, { storage = {}, on = "", routes } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 216, height: 432 }, hasTouch: true, serviceWorkers: "block" });
  await ctx.addInitScript(s => { if (!sessionStorage.getItem("seeded")) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); sessionStorage.setItem("seeded", "1"); } }, storage);
  await ctx.addInitScript(ANDROID, on);
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  if (routes) await routes(ctx);
  const p = await ctx.newPage(), errors = [];
  p.on("pageerror", e => errors.push(e.message));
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
  } finally { await browser.close(); server.kill(); }
  console.log(failures ? `${failures} failed` : "all passed"); process.exit(failures ? 1 : 0);
})();
