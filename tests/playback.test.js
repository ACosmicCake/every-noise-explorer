"use strict";
/* Playback checks in a real browser, with Spotify, YouTube and the preview servers faked, so they run anywhere and
   never touch the real services:   node tests/playback.test.js
   Needs Playwright (npm i playwright; npx playwright install chromium) and Python, for a local server. Each check
   says what it looks at; any failure ends with exit code 1. */
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const google = require("./google.js");

const [PART, PARTS] = (process.env.PART || "0/1").split("/").map(Number); // PART=0/4 … 3/4: a quarter of the checks each, to run side by side
const ROOT = path.resolve(__dirname, ".."), PORT = 8799 + PART, BASE = `http://127.0.0.1:${PORT}/`;

function wav(seconds = 40) { // a quiet tone, so the audio element really plays
  const rate = 8000, n = rate * seconds, b = Buffer.alloc(44 + n);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(4 * Math.sin(i / 10));
  return b;
}
const AUDIO = wav();

let failures = 0, nth = 0;
async function check(name, fn) {
  if (!new RegExp(process.env.ONLY || "").test(name) || nth++ % PARTS !== PART) return; // ONLY="Back": just the checks whose name matches
  try { await fn(); console.log("ok   " + name); }
  catch (e) { failures++; console.log("FAIL " + name + "\n     " + String(e && e.message || e).split("\n")[0] + " " + (/playback\.test\.js:\d+/g.exec(String(e && e.stack).split("\n").filter(l => /playback\.test/.test(l)).join()) || [""])[0]); }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

const IPHONE = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
async function page(browser, { storage = {}, spotify = "fail", as = {}, home = false } = {}) { // as: another device; home: opened from an iPhone's home screen
  const ctx = await browser.newContext({ serviceWorkers: "block", ...as });
  if (home) await ctx.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await ctx.addInitScript(s => { if (!sessionStorage.getItem("seeded")) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.setItem("seeded", "1"); } }, storage);
  await ctx.route(/^https:\/\/(p\.scdn\.co|audio-ssl\.itunes\.apple\.com)\//, r => r.fulfill({ status: 200, contentType: "audio/wav", body: AUDIO }));
  await ctx.route(/^https:\/\/open\.spotify\.com\/embed\/iframe-api/, r => spotify === "fail" ? r.abort() : r.fulfill({ status: 200, contentType: "text/javascript", body: spotify }));
  await ctx.route(/^https:\/\/(www\.youtube\.com|sdk\.scdn\.co|api\.spotify\.com|accounts\.spotify\.com|www\.googleapis\.com|api\.github\.com|itunes\.apple\.com|labs\.api\.listenbrainz\.org|archive\.org)\//, r => r.abort());
  const p = await ctx.newPage(), errors = [];
  p.on("pageerror", e => { if (!/'sessionStorage' property from 'Window': Access is denied/.test(e.message)) errors.push(e.message); }); // the seeding script above, in a player's frame that was blocked
  await p.goto(BASE, { waitUntil: "load" });
  await p.waitForFunction(() => window.SpotifyLink && /genres/.test(document.querySelector("#count").textContent));
  return { p, ctx, errors };
}
// a genre whose first song Spotify could play (a Spotify id and a preview, no video found ahead), the only result of
// its search, so these checks don't depend on which genre Shuffle picks
const playSpotifySong = async p => { await p.goto(BASE + "#q=madchester", { waitUntil: "load" }); await p.waitForFunction(() => window.SpotifyLink); await p.keyboard.press("n"); await p.waitForFunction(() => document.querySelector("#dGenre").textContent === "madchester", null, { timeout: 5000 }); };
const playing = p => p.evaluate(() => [...document.querySelectorAll("audio")].length || true).then(() => p.evaluate(() => !document.querySelector("#dPlay").getAttribute("aria-label").startsWith("Play")));

(async () => {
  const server = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  try {
    await check("the page loads without script errors, and the Play from menu is gone", async () => {
      const { p, ctx, errors } = await page(browser);
      expect(!(await p.$("#pfBtn")), "the Play from button is still there");
      await p.waitForTimeout(500); expect(!errors.length, errors.join("; "));
      await ctx.close();
    });

    await check("Shuffle plays a genre from the results, as a preview, and says how to get whole songs", async () => {
      const { p, ctx, errors } = await page(browser);
      await playSpotifySong(p); // one known genre: a random one may have a video found ahead, which plays from YouTube instead
      await p.waitForFunction(() => document.querySelector("#dPlay").getAttribute("aria-label") === "Pause", null, { timeout: 8000 });
      const why = await p.textContent("#dWhy");
      expect(/turn on Spotify or YouTube/.test(why), "no hint about whole songs: " + why);
      expect(!errors.length, errors.join("; "));
      await ctx.close();
    });

    await check("in Weird, what plays next goes weirder by itself, and back in All genres it stays in the genre", async () => {
      const { p, ctx } = await page(browser);
      await p.keyboard.press("w"); await p.keyboard.press("n");
      await p.waitForFunction(() => /weirder/i.test(document.querySelector("#upHow").textContent), null, { timeout: 5000 });
      await p.keyboard.press("w");
      await p.waitForFunction(() => /Staying in/.test(document.querySelector("#upHow").textContent), null, { timeout: 5000 });
      await ctx.close();
    });

    await check("with Spotify on but not loading, the preview plays at once and the bar says why", async () => {
      const silent = `window.onSpotifyIframeApiReady && window.onSpotifyIframeApiReady({ createController(el, o, cb) { const f = document.createElement("iframe"); el.replaceWith(f); const L = {};
        const c = { addListener: (k, fn) => (L[k] = fn), loadUri() {}, play() {}, resume() {}, pause() {}, togglePlay() {}, seek() {}, destroy() {} }; cb(c); setTimeout(() => L.ready && L.ready(), 50); } });`; // loads, but never plays
      const { p, ctx } = await page(browser, { storage: { "en-sp-embed": "1" }, spotify: silent });
      await playSpotifySong(p);
      await p.waitForFunction(() => /preview while Spotify/.test(document.querySelector("#dWhy").textContent), null, { timeout: 5000 });
      expect(await p.evaluate(() => document.querySelector("#dPlay").getAttribute("aria-label") === "Pause"), "the bar doesn't show it playing");
      await p.waitForFunction(() => /Press play on the Spotify card/.test(document.querySelector("#dWhy").textContent), null, { timeout: 20000 }); // the browser wants a click on Spotify's own button
      expect(await p.evaluate(() => document.querySelector("#dPlay").getAttribute("aria-label") === "Pause"), "the preview stopped while Spotify waits for a click");
      await ctx.close();
    });

    await check("when Spotify's player can't load, the bar says so and the preview plays", async () => {
      const { p, ctx } = await page(browser, { storage: { "en-sp-embed": "1" } });
      await playSpotifySong(p);
      await p.waitForFunction(() => /Spotify couldn't play this one here.*preview/.test(document.querySelector("#dWhy").textContent), null, { timeout: 20000 });
      await p.waitForFunction(() => document.querySelector("#dPlay").getAttribute("aria-label") === "Pause", null, { timeout: 5000 });
      await ctx.close();
    });

    await check("a song that can't load shows Play, not Pause, and Play tries it again", async () => {
      const { p, ctx, errors } = await page(browser);
      let asked = 0;
      await ctx.route(/^https:\/\/p\.scdn\.co\//, r => { asked++; return r.fulfill({ status: 404, body: "" }); }); // later routes win: the preview is gone
      await playSpotifySong(p);
      await p.waitForFunction(() => /can't be played/.test(document.querySelector("#dTrack").textContent), null, { timeout: 8000 });
      expect(await p.getAttribute("#dPlay", "aria-label") === "Play", "the bar shows Pause for a song that failed");
      const before = asked; await p.click("#dPlay"); await p.waitForTimeout(800);
      expect(asked > before, "Play didn't try the song again");
      expect(!errors.length, errors.join("; "));
      await ctx.close();
    });

    await check("sync keeps a genre starred while GitHub was answering", async () => {
      const remote = { v: 1, at: 1, genres: ["rock"], songs: [], sounds: [], rym: [], rymAdded: [] };
      const { p, ctx, errors } = await page(browser, { storage: { "en-sync-token": JSON.stringify("ghp_" + "a".repeat(36)), "en-sync-gist": JSON.stringify("abc123"), "en-fav-genres": JSON.stringify(["jazz"]),
        "en-fav-pages": JSON.stringify([{ k: "who|radiohead", n: "Radiohead" }]), "en-sync-base": JSON.stringify({ genres: [], pages: ["who|radiohead"] }) } }); // an older phone app wrote the gist last, and doesn't know artists
      await ctx.route(/^https:\/\/api\.github\.com\/gists\/abc123/, async r => {
        if (r.request().method() === "PATCH") { // a slow answer: the star goes on meanwhile
          Object.assign(remote, JSON.parse(JSON.parse(r.request().postData()).files["every-noise-favorites.json"].content));
          await new Promise(ok => setTimeout(ok, 1500)); return r.fulfill({ status: 200, contentType: "application/json", body: "{}" });
        }
        return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ files: { "every-noise-favorites.json": { content: JSON.stringify(remote) } } }) });
      });
      await p.goto(BASE + "#q=madchester", { waitUntil: "load" }); await p.waitForFunction(() => window.GistSync);
      await p.evaluate(() => { GistSync.sync(); }); await p.waitForTimeout(400); // writing rock and jazz to the gist, slowly
      await p.keyboard.press("n"); await p.waitForSelector("#gFav"); await p.click("#gFav"); // a star pressed meanwhile
      await p.waitForFunction(() => !GistSync.status().busy, null, { timeout: 10000 }); await p.waitForTimeout(2500); // and the sync after it
      await p.waitForFunction(() => !GistSync.status().busy, null, { timeout: 10000 });
      const here = await p.evaluate(() => JSON.parse(localStorage.getItem("en-fav-genres") || "[]"));
      expect(["madchester", "rock", "jazz"].every(k => here.includes(k)), "favorites here after sync: " + JSON.stringify(here));
      expect((await p.evaluate(() => localStorage.getItem("en-fav-pages"))).includes("Radiohead") && remote.pages.length === 1, "sync lost the artist kept here");
      expect(["madchester", "rock", "jazz"].every(k => remote.genres.includes(k)), "favorites in the gist: " + JSON.stringify(remote.genres));
      expect(!errors.length, errors.join("; "));
      await ctx.close();
    });

    // GitHub, faked: a gist with its earlier versions
    const FILE = "every-noise-favorites.json", gist = (ctx, revs, hook = {}) => ctx.route(/^https:\/\/api\.github\.com\/gists\/abc123/, async r => {
      const at = r.request().url().match(/abc123\/v(\d+)/), json = n => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ files: { [FILE]: { content: revs[n] } }, history: revs.slice(0, n + 1).map((_, i) => ({ version: "v" + i })).reverse() }) });
      if (at) return json(+at[1]);
      if (r.request().method() === "PATCH") { if (hook.before) { const x = hook.before; hook.before = null; revs.push(x); } revs.push(JSON.parse(r.request().postData()).files[FILE].content); }
      return json(revs.length - 1);
    });
    const SYNCED = keys => ({ "en-sync-token": JSON.stringify("ghp_" + "a".repeat(36)), "en-sync-gist": JSON.stringify("abc123"), "en-fav-genres": JSON.stringify(keys), "en-sync-base": JSON.stringify({ genres: keys }) });
    const doc = genres => JSON.stringify({ v: 1, at: 1, genres, songs: [], sounds: [], rym: [], rymAdded: [] }), syncNow = async p => { await p.waitForFunction(() => window.GistSync && !GistSync.status().busy); await p.evaluate(() => GistSync.sync()); await p.waitForFunction(() => !GistSync.status().busy, null, { timeout: 8000 }); return p.evaluate(() => JSON.parse(localStorage.getItem("en-fav-genres") || "[]")); };
    await check("sync with a file on GitHub that can't be read keeps every favorite", async () => {
      const revs = ['{"v":1,"genres":["rock","ja'], { p, ctx } = await page(browser, { storage: SYNCED(["rock", "jazz"]) }); await gist(ctx, revs);
      const here = await syncNow(p); expect(here.length === 2, "left here: " + here); expect(revs.length === 1, "it wrote over the file"); expect(/couldn.t be read/.test(await p.evaluate(() => GistSync.status().error)), "it says nothing"); await ctx.close();
    });
    await check("sync takes in what the other device wrote in the same moment", async () => {
      const revs = [doc(["rock"])], { p, ctx } = await page(browser, { storage: SYNCED(["rock"]) }); await gist(ctx, revs, { before: doc(["rock", "polka"]) });
      await p.evaluate(() => { localStorage.setItem("en-sync-base", JSON.stringify({ genres: [] })); }); revs[0] = doc([]);
      const here = await syncNow(p), there = JSON.parse(revs.at(-1)).genres; expect(here.includes("polka") && here.includes("rock") && there.includes("polka") && there.includes("rock"), `here ${here}, on GitHub ${there}`); await ctx.close();
    });

    // signed in with Google (tests/google.js plays Google): the Library and the settings, the same on every device
    const settle = async p => { await p.waitForFunction(() => !GistSync.status().busy, null, { timeout: 8000 }); await p.waitForTimeout(1800); await p.waitForFunction(() => !GistSync.status().busy, null, { timeout: 8000 }); };
    const ls = (p, k) => p.evaluate(k => JSON.parse(localStorage.getItem(k)), k);
    await check("Sign in with Google brings the Library and settings here, adds what was here, and then leaves the record alone", async () => {
      const { p, ctx, errors } = await page(browser, { storage: { "en-fav-genres": JSON.stringify(["jazz", "rock"]), "en-auto-n": "2" } });
      const G = await google(ctx, google.record(7, { genres: ["polka", "rock"], songs: [{ t: "One", a: "Someone", i: "s".repeat(22), g: "rock", p: "", u: "", x: "kept" }], settings: { theme: "dark", moveOnAfter: 5, phoneSize: "l" } }));
      await p.click("#spBtn"); expect(await p.evaluate(() => { const d = document.querySelector("#spDialog"); return d.scrollWidth <= d.clientWidth; }), "Settings scrolls sideways"); await p.evaluate(() => { window.closeGoogle = true; }); await p.click("#googleBtn"); await p.waitForFunction(() => /^Sign in with Google/.test(document.querySelector("#googleBtn").textContent) && !document.querySelector("#syncBox .err"));
      await p.evaluate(() => { window.closeGoogle = false; }); await p.click("#googleBtn"); await p.waitForFunction(() => /Signed in as pan@example\.com/.test(document.querySelector("#syncBox").textContent)); await settle(p);
      const fav = await ls(p, "en-fav-genres"); expect(["jazz", "rock", "polka"].every(k => fav.includes(k)) && fav.length === 3, "genres here: " + fav); expect((await ls(p, "en-fav-songs"))[0].track === "One", "the song didn't come");
      expect(await p.evaluate(() => document.documentElement.dataset.theme) === "dark" && await ls(p, "en-auto-n") === 5, "the account's settings aren't used here");
      const d = G.doc(); expect(d.genres.length === 3 && d.songs[0].x === "kept" && d.settings.phoneSize === "l" && d.settings.moveOnAfter === 5, "the record: " + G.rec.doc);
      const n = G.writes; for (let i = 0; i < 3; i++) { await p.evaluate(() => GistSync.sync()); await settle(p); } expect(G.writes === n, "it wrote again with nothing new"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });
    const IN = (keys, more = {}) => ({ "en-sync-google": google.ME, "en-fav-genres": JSON.stringify(keys), "en-keep": "1", "en-sync-base": JSON.stringify({ genres: keys, settings: { keepPlaying: true, theme: "dark" } }), "en-theme": "dark", ...more });
    await check("signed in: what was taken out or changed on either device goes to the other, also when both write at once", async () => {
      const { p, ctx, errors } = await page(browser, { storage: IN(["rock", "jazz"]) }), set = { keepPlaying: true, theme: "dark" };
      const G = await google(ctx, google.record(3, { genres: ["rock", "jazz"], settings: set }), { before: google.record(4, { genres: ["rock", "polka"], settings: { ...set, moveOnAfter: 10 } }) }); // meanwhile the phone took jazz out and kept polka
      await p.evaluate(() => GistSync.sync()); await settle(p); await p.click("#spBtn"); await p.click("#theme"); await settle(p); // dark to light, here
      const fav = await ls(p, "en-fav-genres"), d = G.doc(); expect(fav.slice().sort().join() === "polka,rock" && d.genres.slice().sort().join() === "polka,rock", `here ${fav}, there ${d.genres}`);
      expect(d.settings.theme === "light" && d.settings.moveOnAfter === 10 && await ls(p, "en-auto-n") === 10, "settings there: " + JSON.stringify(d.settings)); expect(!errors.length, errors.join("; ")); await ctx.close();
    });
    await check("signed in: a record that can't be read, or Google signing the device out, keeps everything here and says so", async () => {
      const hook = {}, { p, ctx } = await page(browser, { storage: IN(["rock", "jazz"]) }), G = await google(ctx, { rev: 2, at: 1, doc: '{"genres":["ro' }, hook);
      await p.evaluate(() => GistSync.sync()); await settle(p); expect(/couldn.t be read/.test(await p.evaluate(() => GistSync.status().error)) && G.rec.rev === 2, "it wrote over the record or says nothing");
      hook.out = true; await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => /Sync has stopped\. Google signed this device out/.test(document.body.textContent), null, { timeout: 8000 });
      expect((await ls(p, "en-fav-genres")).length === 2, "favorites went"); await p.click("#spBtn"); hook.out = false; G.rec = google.record(5, { genres: ["rock"] });
      await p.click("#googleBtn"); await p.waitForFunction(() => /Signed in as/.test(document.querySelector("#syncBox").textContent)); await settle(p); expect((await ls(p, "en-fav-genres")).join() === "rock", "signed in again, jazz taken out elsewhere came back"); await ctx.close();
    });
    await check("signing in brings along what the gist holds, and the gist stays", async () => {
      const revs = [doc(["rock", "polka"])], { p, ctx } = await page(browser, { storage: SYNCED(["rock"]) }), G = await google(ctx); await gist(ctx, revs);
      await p.click("#spBtn"); await p.click("#googleBtn"); await p.waitForFunction(() => /Signed in as/.test(document.querySelector("#syncBox").textContent)); await settle(p);
      expect(G.doc().genres.slice().sort().join() === "polka,rock" && !(await ls(p, "en-sync-token")) && JSON.parse(revs.at(-1)).genres.length === 2, "the record: " + (G.rec && G.rec.doc));
      p.on("dialog", d => d.accept()); await p.click("text=Delete the online copy"); await p.waitForFunction(() => !GistSync.status().linked); expect(!G.rec && (await ls(p, "en-fav-genres")).length === 2, "the online copy is still there, or the Library here went"); await ctx.close();
    });

    // RYM mode: Spotify's album player drops play() until the album has loaded, and its + can't save when it isn't logged
    // in here, so the bar asks again until the album starts, and its heart saves through the linked account or keeps
    // the album in the favorites. The player names only the album (playingURI), so the song is told by its length.
    const TRACK = "spotify:track:1111111111111111111111";
    const albumPlayer = dur => `window.onSpotifyIframeApiReady && window.onSpotifyIframeApiReady({ createController(el, o, cb) { const f = document.createElement("iframe"); el.replaceWith(f); const L = window.__L = {}; let n = 0;
      let on = false; const c = { addListener: (k, fn) => (L[k] = fn), loadUri() {}, resume() {}, pause() {}, seek() {}, destroy() {},
        togglePlay() { on = !on; L.playback_update({ data: { isPaused: !on, position: 5000, duration: ${dur}, playingURI: o.uri } }); },
        play() { on = true; if (++n < 3) return L.error && L.error({ data: { message: "no list was loaded" } });
          L.playback_started({ data: { playingURI: o.uri } }); L.playback_update({ data: { isPaused: false, position: 1000, duration: ${dur}, playingURI: o.uri } }); } };
      cb(c); setTimeout(() => { L.playback_update({ data: { isPaused: true, position: 0, duration: 0 } }); L.ready(); }, 50); } });`;
    const rymAlbum = async (linked) => {
      const storage = { "en-sp-embed": "1" };
      if (linked) storage["en-sp-token"] = JSON.stringify({ access: "x", refresh: "y", expires: Date.now() + 3600e3, id: "0".repeat(32), scope: "user-library-modify user-library-read" });
      const { p, ctx, errors } = await page(browser, { storage, spotify: albumPlayer(linked ? 200000 : 30000) });
      const puts = [];
      await ctx.route(/^https:\/\/api\.spotify\.com\//, r => { const u = decodeURIComponent(r.request().url()); if (r.request().method() === "PUT") { puts.push(u); return r.fulfill({ status: 200, body: "" }); } if (/\/albums\/\w+\/tracks/.test(u)) return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [{ id: TRACK.slice(14), name: "One", duration_ms: 200300 }], next: null }) });
        return r.fulfill({ status: 200, contentType: "application/json", body: /contains/.test(u) ? "[false]" : "{}" }); });
      await p.goto(BASE + "#mode=rym", { waitUntil: "load" });
      await p.waitForFunction(() => window.RYMMode && RYMMode.loaded(), null, { timeout: 30000 });
      await p.evaluate(async () => { // the first genre with an album on Spotify; a genre's albums load when they are asked for
        for (const g of RYMMode.list()) { if (!g.n) continue; await RYMMode.full(g.slug); if (g.albums.some(a => a.spotify && a.spotify.id && a.spotify_playable !== false)) return RYMMode.select(g.slug); }
      });
      await p.click(".rymAlbum .btn.primary");
      await p.waitForFunction(() => document.querySelector("#dPlay").getAttribute("aria-label") === "Pause" && !/Starting|Press play/.test(document.querySelector("#dWhy").textContent), null, { timeout: 10000 });
      expect(await p.isVisible("#dSave"), "no heart in the RYM bar");
      await p.click("#dSave");
      await p.waitForFunction(() => document.querySelector("#dSave").getAttribute("aria-pressed") === "true", null, { timeout: 5000 });
      expect(!errors.length, errors.join("; "));
      return { p, ctx, puts };
    };
    await check("RYM: a Spotify album starts after Spotify drops the first play(), and the heart saves the song playing to Liked Songs", async () => {
      const { ctx, puts } = await rymAlbum(true);
      expect(puts.some(u => u.includes("/me/library?uris=" + TRACK)), "the song playing wasn't saved: " + puts.join(", "));
      await ctx.close();
    });
    await check("RYM: on an album already kept, the next song can be liked too", async () => {
      const { p, ctx, puts } = await rymAlbum(true), two = "2".repeat(22);
      expect(await p.evaluate(() => JSON.parse(localStorage.getItem("en-rym-favs")).length) === 1, "the album isn't kept"); puts.length = 0;
      await p.evaluate(u => __L.playback_started({ data: { playingURI: u } }), "spotify:track:" + two);
      await p.waitForFunction(() => document.querySelector("#dSave").getAttribute("aria-pressed") === "false", null, { timeout: 5000 });
      await p.click("#dSave"); await p.waitForFunction(() => document.querySelector("#dSave").getAttribute("aria-pressed") === "true", null, { timeout: 5000 });
      expect(puts.some(u => u.includes(two)), "the second song wasn't saved: " + puts); expect(await p.evaluate(() => JSON.parse(localStorage.getItem("en-rym-favs")).length) === 1, "the album was taken out"); await ctx.close();
    });
    await check("the heart puts a song in Spotify's Liked Songs, from the bar or a Library row, and looks up one without an id", async () => {
      const { p, ctx, errors } = await page(browser, { storage: { "en-history": JSON.stringify([{ g: "madchester", genre: "madchester", track: "Heard song", artist: "Someone", track_id: "h".repeat(22), t: Date.now() }]), "en-sp-token": JSON.stringify({ access: "x", refresh: "y", expires: Date.now() + 3600e3, id: "0".repeat(32), scope: "user-library-modify user-library-read" }) } });
      const puts = [], found = []; let no = false;
      await ctx.route(/^https:\/\/api\.spotify\.com\//, r => { const u = decodeURIComponent(r.request().url()), json = (status, x) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(x) });
        if (r.request().method() === "PUT") { if (no) return json(403, {}); puts.push(u.slice(-22)); return r.fulfill({ status: 200, body: "" }); } return json(200, /contains/.test(u) ? [false] : /search/.test(u) ? { tracks: { items: found } } : {}); });
      const said = re => p.waitForFunction(s => new RegExp(s).test(document.querySelector("#toast").textContent), re, { timeout: 5000 });
      await playSpotifySong(p); await p.click("#dSave"); await said("Spotify's Liked Songs$"); expect(puts.length === 1, "saved " + puts);
      const g = { track: "Own song", artist: "Own band", track_id: "" }, item = (c, name, by) => ({ id: c.repeat(22), name, artists: [{ name: by }] });
      found.push(item("k", "Own song (Live)", "Own band"), item("c", "Own song", "Cover band")); await p.evaluate(g => SpotifyLink.like(g), g); await said("doesn't seem to have"); expect(puts.length === 1, "saved another song");
      found.push(item("r", "Own Song - 2011 Remaster", "Own Band")); await p.evaluate(g => SpotifyLink.like(g), g); await said("Own song” is in"); expect(puts[1] === "r".repeat(22), "saved " + puts);
      no = true; await p.evaluate(() => SpotifyLink.like({ track: "No", artist: "x", track_id: "n".repeat(22) })); await said("didn't go to Spotify's Liked Songs. Spotify refused"); no = false;
      await p.evaluate(() => EN_FAVS.show("songs")); const h = p.locator("#favList .hrow button[aria-pressed]").first(); await h.click(); await p.waitForTimeout(300); expect(puts.length === 2, "taking it out saved it");
      await p.evaluate(() => document.querySelector("#histBtn").click()); await p.locator("#histBody .hrow", { hasText: "Heard song" }).locator("button[aria-pressed]").click(); await said("Heard song” is in"); expect(puts[2] === "h".repeat(22), "a row's heart saved " + puts);
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });
    await check("a like Spotify misses is tried again, kept songs can be put in Liked Songs, and an expired link says so", async () => {
      const kept = ["k", "h"].map(c => ({ id: c.repeat(22), track: "Song " + c, artist: "Someone", track_id: c.repeat(22), g: "madchester", genre: "madchester" }));
      const { p, ctx, errors } = await page(browser, { storage: { "en-fav-songs": JSON.stringify(kept), "en-sp-token": JSON.stringify({ access: "x", refresh: "y", expires: Date.now() + 3600e3, id: "0".repeat(32), scope: "user-library-modify user-library-read" }) } });
      const puts = []; let no = 503, dead = false; const json = (r, status, x) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(x) });
      await ctx.route(/^https:\/\/accounts\.spotify\.com\//, r => json(r, 400, { error: "invalid_grant" }));
      await ctx.route(/^https:\/\/api\.spotify\.com\//, r => { const u = decodeURIComponent(r.request().url()), ids = (u.split("uris=")[1] || "").split(",").map(x => x.slice(14)); if (dead) return json(r, 401, {});
        if (r.request().method() === "PUT") { if (no) return json(r, no, {}); puts.push(...ids); return r.fulfill({ status: 200, body: "" }); } return json(r, 200, /contains/.test(u) ? ids.map(i => i[0] === "h") : {}); });
      const said = re => p.waitForFunction(s => new RegExp(s).test(document.querySelector("#toast").textContent), re, { timeout: 5000 });
      await playSpotifySong(p); await p.click("#dSave"); await said("It will be tried again"); no = 0; await p.evaluate(() => dispatchEvent(new Event("online"))); await said("is in Spotify's Liked Songs now"); expect(puts.length === 1, "saved " + puts);
      await p.evaluate(() => SpotifyLink.open()); await p.click("#catchUp"); await said("added to Liked Songs"); expect(puts.includes("k".repeat(22)) && !puts.includes("h".repeat(22)), "sent " + puts);
      dead = true; await p.evaluate(() => SpotifyLink.like({ track: "x", artist: "y", track_id: "n".repeat(22) })); await p.waitForFunction(() => !SpotifyLink.linked());
      expect(await p.evaluate(() => localStorage.getItem("en-like-later").includes("n".repeat(22))), "a like made as the link expired was forgotten");
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });
    await check("likes that wait survive the link to Spotify expiring, and go when it is made again", async () => {
      const wait = ["a", "b", "c"].map(c => ({ id: c.repeat(22), title: "Song " + c, artist: "Someone" })), tok = { access: "x", refresh: "y", expires: 0, id: "0".repeat(32), scope: "user-library-modify user-library-read" };
      const { p, ctx, errors } = await page(browser, { storage: { "en-like-later": JSON.stringify(wait), "en-sp-token": JSON.stringify(tok) } }), puts = [], left = () => p.evaluate(() => JSON.parse(localStorage.getItem("en-like-later")).length); let how = [503, {}];
      const json = (r, status, x) => r.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(x) }), again = () => p.evaluate(() => dispatchEvent(new Event("online")));
      await ctx.route(/^https:\/\/accounts\.spotify\.com\//, r => json(r, ...how)); await ctx.route(/^https:\/\/api\.spotify\.com\//, r => { if (r.request().method() === "PUT") puts.push(r.request().url()); return json(r, 200, {}); });
      await again(); await p.waitForTimeout(2200); expect(await left() === 3, "Spotify's sign-in was busy: " + await left() + " of 3 likes left");
      how = [400, { error: "invalid_grant" }]; await again(); await p.waitForFunction(() => !SpotifyLink.linked(), null, { timeout: 5000 }); await p.waitForTimeout(300); expect(await left() === 3, "the link expired: " + await left() + " of 3 likes left");
      await p.evaluate(t => localStorage.setItem("en-sp-token", JSON.stringify({ ...t, expires: Date.now() + 36e5 })), tok); await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => window.SpotifyLink); await again(); await p.waitForFunction(() => localStorage.getItem("en-like-later") === "[]", null, { timeout: 9000 });
      expect(puts.length === 3, "saved " + puts.length); expect(!errors.length, errors.join("; ")); await ctx.close();
    });
    await check("RYM: without a linked account the heart keeps the album and says why Spotify's + can't save", async () => {
      const { p, ctx } = await rymAlbum(false);
      expect(/previews.*\+ can't save/.test(await p.textContent("#toast")), "the toast doesn't explain the previews");
      expect(await p.evaluate(() => JSON.parse(localStorage.getItem("en-rym-favs")).some(f => f.album != null)), "the album isn't in the favorites");
      await p.keyboard.press("s"); await p.waitForTimeout(200);
      expect(await p.evaluate(() => JSON.parse(localStorage.getItem("en-rym-favs")).some(f => f.album != null)), "S took the album out again");
      await ctx.close();
    });

    await check("RYM: a Spotify album whose time stops moving stops saying it plays, and play makes a new card", async () => {
      const { p, ctx } = await rymAlbum(true); // the fake card says it plays once, then its time never moves
      await p.waitForFunction(() => document.querySelector("#dPlay").getAttribute("aria-label") === "Play" && /Spotify stopped/.test(document.querySelector("#dWhy").textContent), null, { timeout: 16000 });
      const old = await p.evaluate(() => (window.__oldL = __L, true));
      expect(old, "no player");
      await p.keyboard.press("Space");
      await p.waitForFunction(() => window.__L !== window.__oldL && document.querySelector("#dPlay").getAttribute("aria-label") === "Pause", null, { timeout: 10000 });
      await ctx.close();
    });
    await check("RYM: a Spotify album whose time moves keeps playing", async () => {
      const { p, ctx } = await rymAlbum(true);
      await p.evaluate(() => { let pos = 1000; setInterval(() => __L.playback_update({ data: { isPaused: false, position: pos += 1000, duration: 200000, playingURI: "spotify:album:x" } }), 1000); });
      await p.waitForTimeout(14000);
      expect(await p.getAttribute("#dPlay", "aria-label") === "Pause", "a playing album was taken for stuck");
      await ctx.close();
    });

    await check("RYM: when a Spotify album ends, the genre's next album follows, and Keep playing shows in the bar", async () => {
      const { p, ctx } = await rymAlbum(true);
      await p.waitForFunction(() => /^Next: \S/.test(document.querySelector("#upTxt").textContent) && /Staying in/.test(document.querySelector("#upHow").textContent), null, { timeout: 5000 });
      const first = await p.evaluate(() => RYMMode.now().album);
      const more = await p.evaluate(() => RYMMode.now().next);
      await p.evaluate(() => { __L.playback_update({ data: { isPaused: false, position: 199500, duration: 200000 } }); __L.playback_update({ data: { isPaused: true, position: 0, duration: 200000 } }); });
      if (more) await p.waitForFunction(f => RYMMode.now().album !== f, first, { timeout: 5000 });
      await ctx.close();
    });

    await check("RYM: Space pauses and plays the album, and in Every Noise J steps to the next album", async () => {
      const { p, ctx } = await rymAlbum(true);
      const label = () => p.getAttribute("#dPlay", "aria-label");
      await p.keyboard.press("Space"); await p.waitForTimeout(200);
      expect(await label() === "Play", "Space didn't pause: " + await label());
      await p.keyboard.press("Space"); await p.waitForTimeout(200);
      expect(await label() === "Pause", "Space didn't play again: " + await label());
      const first = await p.evaluate(() => RYMMode.now().album), more = await p.evaluate(() => RYMMode.now().next);
      await p.evaluate(() => document.querySelector("#mRym").click()); await p.waitForTimeout(500);
      if (more) {
        await p.keyboard.press("j");
        await p.waitForFunction(f => RYMMode.now() && RYMMode.now().album !== f && RYMMode.onAir(), first, { timeout: 5000 });
      }
      await ctx.close();
    });

    await check("the browser's media controls know the song", async () => {
      const { p, ctx } = await page(browser);
      await p.keyboard.press("n");
      await p.waitForFunction(() => navigator.mediaSession.metadata && navigator.mediaSession.metadata.title && navigator.mediaSession.playbackState === "playing", null, { timeout: 8000 });
      await ctx.close();
    });

    await check("For you lists unheard genres that sound like a starred one", async () => {
      const { p, ctx } = await page(browser, { storage: { "en-fav-genres": JSON.stringify(["shoegaze", "dream-pop"]) } });
      await p.evaluate(() => document.querySelector("#forBtn").click());
      const n = await p.$$eval("#forBody .hrow", x => x.length);
      expect(n >= 10, `only ${n} suggestions`);
      expect(/Sounds like/.test(await p.textContent("#forBody")), "no reasons given");
      await ctx.close();
    });

    await check("the bar's heart, Keep playing and volume are on screen before RYM mode is opened", async () => {
      const { p, ctx } = await page(browser);
      await p.setViewportSize({ width: 1440, height: 900 });
      await p.waitForTimeout(300);
      const [keep, dock] = await p.evaluate(() => [document.querySelector("#upNext").getBoundingClientRect().bottom, document.querySelector("#dock").getBoundingClientRect().bottom]);
      expect(keep <= dock, `What plays next is below the bar (${keep} > ${dock})`);
      await ctx.close();
    });

    await check("search suggests the genre, and Enter opens it", async () => {
      const { p, ctx } = await page(browser);
      await p.click("#q"); await p.keyboard.type("shoegaze");
      await p.waitForFunction(() => !document.querySelector("#hits").hidden && /Genres/.test(document.querySelector("#hits").textContent), null, { timeout: 5000 });
      expect((await p.textContent("#hits strong")) === "shoegaze", "the first suggestion isn't the genre");
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => !document.querySelector("#detail").hidden && /shoegaze/.test(document.querySelector("#detail h2").textContent), null, { timeout: 5000 });
      await ctx.close();
    });

    await check("search finds an artist whose name is no genre", async () => {
      const { p, ctx } = await page(browser);
      await p.click("#q"); await p.keyboard.type("slowdive");
      await p.waitForFunction(() => !document.querySelector("#hits").hidden && /Artists/.test(document.querySelector("#hits").textContent), null, { timeout: 8000 });
      expect((await p.textContent("#hits strong")) === "Slowdive", "Slowdive isn't the first suggestion");
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => /Slowdive/.test(document.querySelector("#detail").textContent), null, { timeout: 8000 });
      await ctx.close();
    });

    await check("a genre's list marks the artist whose song the bar names", async () => {
      const { p, ctx } = await page(browser);
      await p.goto(BASE + "#genre=shoegaze", { waitUntil: "load" });
      await p.click("#playBtn");
      await p.waitForFunction(() => { const on = document.querySelector("#songs .arow.on strong"); return on && on.textContent === document.querySelector("#dArtist").textContent; }, null, { timeout: 5000 });
      await ctx.close();
    });

    await check("the search finds albums and sounds too, and its play buttons play without leaving the page", async () => {
      const { p, ctx, errors } = await page(browser);
      await ctx.route(/^https:/, r => r.request().resourceType() === "media" ? r.fulfill({ status: 200, contentType: "audio/wav", headers: { "access-control-allow-origin": "*" }, body: AUDIO }) : r.fallback());
      await p.goto(BASE + "#genre=shoegaze", { waitUntil: "load" });
      await p.click("#q"); await p.keyboard.type("whale");
      const row = t => p.locator("#hits .hrow", { hasText: t }).first();
      await row("Songs of the Humpback Whale").waitFor({ timeout: 8000 });
      await p.click('#hits [aria-label="Play Blue Whale"]');
      await p.waitForFunction(() => document.body.dataset.bar === "sound" && /Blue Whale/.test(document.querySelector("#rNow").textContent), null, { timeout: 8000 });
      expect(await p.evaluate(() => /genre=shoegaze/.test(location.hash) && !document.body.dataset.realm), "playing a sound left the genre: " + await p.evaluate(() => location.hash));
      await row("Songs of the Humpback Whale").locator(".hit").click();
      await p.waitForFunction(() => /album=Songs\+of\+the\+Humpback/.test(location.hash) && /Humpback Whale/.test(document.querySelector("#detail h2").textContent) && !!document.querySelector("#detail .rymAbout"), null, { timeout: 15000 });
      expect(!errors.length, errors.join("; "));
      await ctx.close();
    });

    await check("RYM's Filters badge doesn't count Every Noise's search", async () => {
      const { p, ctx } = await page(browser);
      await p.goto(BASE + "#q=shoegaze", { waitUntil: "load" }); await p.waitForTimeout(500);
      expect(!(await p.$eval("#fCount", e => e.hidden)), "no badge for the search in Every Noise");
      await p.goto(BASE + "#mode=rym", { waitUntil: "load" });
      await p.waitForFunction(() => document.body.dataset.mode === "rym", null, { timeout: 8000 });
      expect(await p.$eval("#fCount", e => e.hidden), "the badge still counts Every Noise's search");
      await ctx.close();
    });

    await check("the top bar opens the Library and Settings, and Show holds the lenses", async () => {
      const { p, ctx, errors } = await page(browser);
      await p.setViewportSize({ width: 1440, height: 900 });
      await p.click("#showBtn");
      expect(!(await p.evaluate(() => document.body.dataset.filters)), "Filters is open before it was asked for");
      await p.click("#mode");
      await p.waitForFunction(() => document.body.dataset.mode === "weird" && document.body.dataset.filters === "open", null, { timeout: 5000 });
      await p.click("#favBtn");
      expect(await p.evaluate(() => !document.querySelector("#libWrap").hidden && !document.querySelector("#favBody").hidden), "the Library didn't open on Saved");
      await p.click("#histBtn");
      expect(await p.evaluate(() => document.querySelector("#favBody").hidden && !document.querySelector("#histBody").hidden), "History didn't show");
      await p.click("#favBtn"); expect(await p.isHidden("#libWrap"), "the Library button did not close it"); await p.click("#spBtn");
      expect(/Sign in with Google/.test(await p.textContent("#syncHost")), "sync isn't in Settings");
      expect(!errors.length, errors.join("; "));
      await ctx.close();
    });

    await check("the worlds are in the top bar, and fold into one menu in a narrow window", async () => {
      const { p, ctx, errors } = await page(browser);
      await p.setViewportSize({ width: 390, height: 800 });
      await p.click("#realmBtn"); expect(await p.isVisible("[data-realm=earth]"), "the menu didn't open");
      await p.keyboard.press("Escape"); expect(!(await p.isVisible("[data-realm=earth]")), "Escape didn't close the menu");
      await p.setViewportSize({ width: 1440, height: 900 });
      await p.click("[data-realm=instruments]");
      await p.waitForFunction(() => document.body.dataset.realm === "instruments", null, { timeout: 8000 });
      expect(await p.isVisible("#rDock"), "the realm's player isn't showing");
      expect(!errors.length, errors.join("; "));
      await ctx.close();
    });

    await check("one page a genre: its songs, RYM's albums and RYM's words, and Only RYM keeps it open; the heart keeps its song", async () => {
      const { p, ctx, errors } = await page(browser);
      await p.goto(BASE + "#genre=shoegaze", { waitUntil: "load" });
      await p.waitForSelector("#tab-albums", { timeout: 8000 });
      await p.click("#dSave");
      await p.waitForFunction(() => document.querySelector("#dSave").getAttribute("aria-pressed") === "true" && /When the Sun Hits/.test(localStorage.getItem("en-fav-songs")), null, { timeout: 5000 });
      await p.click("#tab-albums");
      await p.waitForSelector("#pane-albums .rymAlbum", { timeout: 10000 });
      expect(/RateYourMusic's chart.*archived/.test(await p.textContent("#pane-albums .rymWhence")), "the albums don't say whose list it is");
      await p.click("#tab-story");
      expect(/From RateYourMusic/.test(await p.textContent("#rymStory")), "RYM's words aren't in the Story");
      await p.keyboard.press("y");
      await p.waitForFunction(() => document.body.dataset.mode === "rym" && /rym=shoegaze/.test(location.hash) && !!document.querySelector("#rymPane-albums"), null, { timeout: 10000 });
      expect(!(await p.locator("#detail .tabs button", { hasText: "Songs" }).count()), "a Songs tab in Only RYM");
      await p.keyboard.press("y");
      await p.waitForFunction(() => document.body.dataset.mode === "explore" && /genre=shoegaze/.test(location.hash) && !!document.querySelector("#tab-listen"), null, { timeout: 8000 });
      expect(!errors.length, errors.join("; "));
      await ctx.close();
    });

    await check("the genres only RYM has are on the map, in search and in the list, with a page of their own that Back and Escape close", async () => {
      const { p, ctx, errors } = await page(browser);
      await p.goto(BASE, { waitUntil: "load" });
      await p.waitForFunction(() => /^8,0\d\d genres$/.test(document.querySelector("#count").textContent), null, { timeout: 15000 });
      expect(/Albums only/.test(await p.textContent("#legend")), "the legend doesn't explain the rings");
      await p.fill("#q", "afro-jazz"); await p.locator("#hits").getByText("Afro-Jazz", { exact: true }).first().click();
      await p.waitForSelector("#rymPane-albums .rymAlbum", { timeout: 10000 });
      expect(await p.evaluate(() => document.body.dataset.mode === "explore" && location.hash === "#rym=afro-jazz"), "it left the map of everything: " + await p.evaluate(() => location.hash));
      await p.click("#rymTab-similar"); await p.click("#rymPane-similar .pills:last-of-type button");
      await p.waitForFunction(() => /genre=/.test(location.hash), null, { timeout: 5000 });
      await p.goBack(); await p.waitForFunction(() => location.hash === "#rym=afro-jazz" && document.querySelector("#detail").dataset.rym === "afro-jazz", null, { timeout: 5000 });
      await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press("Escape");
      await p.waitForFunction(() => document.querySelector("#detail").hidden && !location.hash.includes("rym"), null, { timeout: 5000 });
      await p.fill("#q", ""); await p.click("#vList"); await p.click("#toggleFilters"); await p.fill("#qf", "afro-jazz");
      await p.waitForFunction(() => /Afro-Jazz/.test(document.querySelector("#listWrap").textContent), null, { timeout: 5000 });
      expect(!errors.length, errors.join("; "));
      await ctx.close();
    });

    await check("artists, albums and places have pages that link to each other, and Back, a reload and Only RYM keep them", async () => {
      const { p, ctx, errors } = await page(browser), h2 = t => p.waitForFunction(t => (document.querySelector("#detail h2") || {}).textContent === t && !document.querySelector("#detail").hidden, t, { timeout: 8000 });
      const has = t => p.waitForFunction(t => [...document.querySelectorAll("#detail h3")].some(x => x.textContent === t), t, { timeout: 12000 });
      await p.goto(BASE + "#who=Radiohead", { waitUntil: "load" });
      await h2("Radiohead"); await has("Albums"); await has("Genres");
      await p.locator("#detail .hit", { hasText: "OK Computer" }).first().click();
      await h2("OK Computer"); await has("Where it ranks on RYM"); await p.waitForSelector("#detail .rymAbout", { timeout: 8000 });
      await p.click("#detail .born .link"); await h2("Radiohead");
      await p.goBack(); await h2("OK Computer");
      await p.goto(BASE + "#genre=reggae", { waitUntil: "load" }); await h2("reggae");
      await p.click("#detail .born .link"); await h2("Jamaica"); await has("Genres that began here"); await has("On the radio"); await has("Albums from those genres");
      await p.reload(); await h2("Jamaica"); await has("Albums from those genres");
      await p.click("#vPlace"); await p.waitForSelector("#placeWrap .spot.on", { timeout: 8000 });
      await p.keyboard.press("y"); await p.waitForFunction(() => document.body.dataset.mode === "rym", null, { timeout: 8000 }); await h2("Jamaica"); await has("Albums from those genres");
      expect(!/On the radio/.test(await p.textContent("#detail")), "Only RYM shows the radio");
      await p.keyboard.press("y"); await p.waitForFunction(() => document.body.dataset.mode === "explore", null, { timeout: 8000 }); await h2("Jamaica"); await has("On the radio");
      await p.keyboard.press("Escape"); expect(await p.isHidden("#detail") && !/in=/.test(await p.evaluate(() => location.hash)), "Escape didn't close it");
      expect(!errors.length, errors.join("; "));
      await ctx.close();
    });

    await check("the Library holds every kind of thing under one heart, opens pages beside it, and plays it all", async () => {
      const { p, ctx, errors } = await page(browser, { storage: { "en-fav-genres": JSON.stringify(["shoegaze"]),
        "en-fav-songs": JSON.stringify([{ id: "x1", track: "Alison", artist: "Slowdive", track_id: "x1", url: "", preview: "https://p.scdn.co/mp3-preview/x", g: "shoegaze", genre: "shoegaze" }]),
        "en-rym-favs": JSON.stringify([{ k: "g|shoegaze", slug: "shoegaze", name: "Shoegaze" }, { k: "a|shoegaze|my bloody valentine|loveless", slug: "shoegaze", name: "Shoegaze", album: "Loveless", artist: "My Bloody Valentine", year: 1991 }]),
        "en-realm-favs": JSON.stringify([{ k: "n|animals|caves", r: "animals", node: "caves", title: "Birds" }]) } });
      await p.goto(BASE + "#in=Jamaica", { waitUntil: "load" }); await p.click("#detail .acts .fav");
      await p.goto(BASE + "#who=Radiohead", { waitUntil: "load" }); await p.waitForFunction(() => /Radiohead/.test(document.querySelector("#detail h2").textContent)); await p.click("#detail .acts .fav");
      await p.click("#favBtn");
      await p.waitForFunction(() => document.querySelectorAll("#favList .hrow").length === 6, null, { timeout: 10000 }); // shoegaze once, though it was kept twice
      const kinds = await p.$$eval("#favKinds button", x => x.map(b => b.textContent).join());
      expect(kinds === "Everything6,Songs1,Genres1,Albums1,Artists1,Sounds1,Places1", "the kinds are " + kinds);
      await p.locator("#favList .hit", { hasText: "Loveless" }).click();
      await p.waitForFunction(() => document.querySelector("#detail h2").textContent === "Loveless" && !document.querySelector("#libWrap").hidden && /library=saved/.test(location.hash), null, { timeout: 8000 });
      expect(await p.getAttribute("#detail .acts .fav", "aria-pressed") === "true", "the album's page doesn't show it is kept");
      await p.click("#detail .acts .fav"); await p.waitForFunction(() => document.querySelectorAll("#favList .hrow").length === 5, null, { timeout: 5000 });
      await p.click("#favPlay");
      await p.waitForFunction(() => /in the queue/.test(document.querySelector("#upHow").textContent) || document.body.dataset.bar === "sound", null, { timeout: 8000 });
      await p.reload(); await p.waitForFunction(() => !document.querySelector("#libWrap").hidden && document.querySelectorAll("#favList .hrow").length === 5, null, { timeout: 8000 });
      await p.click("#nHome"); expect(await p.isHidden("#libWrap") && !/library/.test(await p.evaluate(() => location.hash)), "the logo didn't leave the Library");
      expect(!errors.length, errors.join("; "));
      await ctx.close();
    });

    await check("one bar everywhere: a song plays on in RYM and in Sounds, a sound plays on over the music map, and Space acts on it", async () => {
      const { p, ctx, errors } = await page(browser);
      await ctx.route(/^https:/, r => r.request().resourceType() === "media" ? r.fulfill({ status: 200, contentType: "audio/wav", headers: { "access-control-allow-origin": "*" }, body: AUDIO }) : r.fallback());
      const bar = () => p.evaluate(() => [document.body.dataset.bar, document.querySelector("#dPlay").getAttribute("aria-label"), document.querySelector("#rPlay") ? document.querySelector("#rPlay").getAttribute("aria-label") : ""].join(" "));
      await p.goto(BASE + "#genre=shoegaze", { waitUntil: "load" });
      await p.click("#playBtn");
      await p.waitForFunction(() => document.querySelector("#dPlay").getAttribute("aria-label") === "Pause", null, { timeout: 5000 });
      await p.click("#showBtn"); await p.click("#mRym");
      await p.waitForFunction(() => /rym=shoegaze/.test(location.hash) && !document.querySelector("#detail").hidden, null, { timeout: 15000 });
      expect(await bar() === "song Pause ", "opening RYM stopped the song or took its bar: " + await bar());
      await p.click("[data-realm=earth]");
      await p.waitForFunction(() => /realm=earth/.test(location.hash), null, { timeout: 8000 });
      expect(await p.isVisible("#dock") && await bar() === "song Pause Play", "Sounds hides the bar of the song playing: " + await bar());
      await p.keyboard.press("x");
      await p.waitForFunction(() => document.body.dataset.bar === "sound" && document.querySelector("#rPlay").getAttribute("aria-label") === "Pause", null, { timeout: 8000 });
      expect(!(await p.isVisible("#dock")) && /Play$/.test((await bar()).replace(/ \w+$/, "")), "the song plays on under the sound");
      await p.click("#nExplore");
      expect(await p.isVisible("#rDock"), "the sound's bar is gone on the music map");
      await p.keyboard.press("Space");
      await p.waitForFunction(() => document.querySelector("#rPlay").getAttribute("aria-label") === "Play", null, { timeout: 3000 });
      expect(!errors.length, errors.join("; "));
      await ctx.close();
    });

    await check("the browser's Back goes back a genre at a time, then out of Sounds, and the song plays on", async () => {
      const { p, ctx, errors } = await page(browser);
      const at = h => p.waitForFunction(h => location.hash === h, h, { timeout: 8000 });
      for (const q of ["shoegaze", "dream pop"]) { await p.fill("#q", q); await p.waitForTimeout(200); await p.press("#q", "Enter"); await p.waitForFunction(q => document.querySelector("#detail h2") && document.querySelector("#detail h2").textContent === q, q, { timeout: 5000 }); }
      const here = await p.evaluate(() => location.hash);
      await p.click("#playBtn");
      await p.click("[data-realm=instruments]");
      await p.waitForFunction(() => /realm=instruments/.test(location.hash), null, { timeout: 8000 });
      await p.goBack(); await at(here);
      expect(!(await p.evaluate(() => document.body.dataset.realm)), "Back didn't leave Sounds");
      await p.goBack(); await p.waitForFunction(() => document.querySelector("#detail h2").textContent === "shoegaze", null, { timeout: 5000 });
      expect(await p.evaluate(() => document.querySelector("#dGenre").textContent) === "dream pop", "Back changed what plays");
      await p.goForward(); await at(here);
      expect(!errors.length, errors.join("; "));
      await ctx.close();
    });

    await check("history keeps RYM albums and sounds beside the songs", async () => {
      const row = (kind, o) => ({ t: Date.now(), kind, k: kind, name: "Shoegaze", ...o });
      const { p, ctx } = await page(browser, { storage: { "en-history": JSON.stringify([row("rym", { slug: "shoegaze", album: "Loveless", artist: "My Bloody Valentine" }), row("sound", { r: "earth", node: "x", play: "url:x", title: "Rain on a roof", by: "Someone" }), { t: Date.now(), track: "Alison", artist: "Slowdive", track_id: "x", g: "shoegaze", genre: "shoegaze" }]) } });
      await p.click("#favBtn"); await p.click("#histBtn");
      const rows = await p.$$eval("#histBody .hit strong", x => x.map(e => e.textContent));
      expect(rows.join() === "Loveless,Rain on a roof,Alison", "history shows " + rows.join());
      await ctx.close();
    });

    await check("the bar says what plays next, and its menu changes it", async () => {
      const { p, ctx } = await page(browser);
      await p.setViewportSize({ width: 1440, height: 900 });
      await playSpotifySong(p);
      await p.waitForFunction(() => !document.querySelector("#upNext").hidden && document.querySelector("#upTxt").textContent.length > 3, null, { timeout: 8000 });
      await p.click("#upNext"); await p.waitForSelector("#nextMenu [role=menuitemradio]");
      await p.click("#nextMenu [data-k=similar]"); await p.waitForFunction(() => /Drifting/.test(document.querySelector("#upHow").textContent), null, { timeout: 3000 });
      await p.click("#nextMenu [data-k=off]"); await p.waitForFunction(() => /Nothing/.test(document.querySelector("#upTxt").textContent) && /Stopping/.test(document.querySelector("#upHow").textContent), null, { timeout: 3000 });
      await p.click("#nextMenu [data-k=genre]"); await p.waitForFunction(() => /Staying in madchester/.test(document.querySelector("#upHow").textContent), null, { timeout: 3000 });
      await p.keyboard.press("Escape"); expect(await p.isHidden("#nextMenu"), "Escape didn't close the menu");
      await ctx.close();
    });

    const shown = (p, not) => p.waitForFunction(n => { const h = document.querySelector("#detail h2"), d = document.querySelector("#dGenre").textContent; return h && !document.querySelector("#detail").hidden && h.textContent !== n && h.textContent.toLowerCase() === d.toLowerCase(); }, not, { timeout: 12000 }), h2 = p => p.textContent("#detail h2"), heading = (p, t) => p.waitForFunction(t => (document.querySelector("#detail h2") || {}).textContent === t, t, { timeout: 5000 });
    await check("the bar's dice plays a random genre and opens its page, from the Library too, and the browser's Back goes through the ones before", async () => {
      const { p, ctx, errors } = await page(browser);
      await p.goto(BASE, { waitUntil: "load" }); await p.waitForFunction(() => window.SpotifyLink); await p.click("#dDice"); await shown(p, ""); const one = await h2(p);
      await p.click("#dDice"); await shown(p, one); const two = await h2(p); await p.goBack(); await heading(p, one); await p.goForward(); await heading(p, two);
      await p.click("#pClose"); await p.click("#favBtn"); await p.click("#dDice"); await shown(p, two); expect(await p.isHidden("#libWrap"), "the Library covers it");
      await p.goBack(); await heading(p, two); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("Surprise me opens the page of each genre it goes on to by itself, a step for Back, but not over the Library", async () => {
      const { p, ctx, errors } = await page(browser, { storage: { "en-next": "any" } });
      await ctx.addInitScript(() => { const A = window.Audio; window.Audio = function (...a) { return window.__audio = new A(...a); }; });
      await p.goto(BASE + "#genre=madchester"); await p.reload({ waitUntil: "load" }); await p.waitForSelector("#playBtn"); await p.click("#playBtn");
      const over = async () => { const was = await p.textContent("#dGenre"); await p.evaluate(() => document.activeElement.blur()); for (let i = 0; i < 20 && await p.textContent("#dGenre") === was; i++) { await p.evaluate(() => __audio.dispatchEvent(new Event("ended"))); await p.waitForTimeout(400); } expect(await p.textContent("#dGenre") !== was, "it stayed in " + was); }; // the song ends
      await p.waitForFunction(() => document.querySelector("#dPlay").getAttribute("aria-label") === "Pause", null, { timeout: 8000 });
      await over(); await shown(p, "madchester"); const one = await h2(p); await over(); await shown(p, one);
      await p.evaluate(() => history.back()); await heading(p, one); await p.evaluate(() => history.back()); await heading(p, "madchester");
      await p.click("#favBtn"); await over();
      expect(await p.isVisible("#libWrap"), "it closed the Library"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("in Only RYM the dice opens the genre whose album it plays, and Back the one before", async () => {
      const { p, ctx, errors } = await page(browser); await p.goto(BASE, { waitUntil: "load" }); await p.waitForFunction(() => !document.querySelector("#mRym").hidden); await p.evaluate(() => document.querySelector("#mRym").click()); await p.waitForFunction(() => /Only RYM/.test(document.querySelector("#showLbl").textContent) && window.RYMMode && RYMMode.loaded());
      await p.click("#dDice"); await shown(p, ""); const one = await h2(p); await p.click("#dDice"); await shown(p, one); await p.goBack(); await heading(p, one);
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("the service worker and manifest are served", async () => {
      const ctx = await browser.newContext(), p = await ctx.newPage();
      await p.goto(BASE, { waitUntil: "load" });
      const ok = await p.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
      expect(ok, "no active service worker");
      const m = await (await p.request.get(BASE + "manifest.webmanifest")).json();
      expect(m.icons && m.icons.length, "manifest without icons");
      await ctx.close();
    });

    await check("a queued genre that already plays goes on to another of its songs, and Stop after this one still names the queue", async () => {
      const { p, ctx, errors } = await page(browser);
      await playSpotifySong(p); await p.waitForFunction(() => document.querySelector("#dPlay").getAttribute("aria-label") === "Pause", null, { timeout: 8000 });
      const was = await p.textContent("#dTrack");
      await p.evaluate(() => [...document.querySelectorAll("#detail button")].find(b => b.textContent === "Add to the queue").click());
      await p.keyboard.press("r"); expect(/Next: madchester/i.test(await p.textContent("#upTxt")), "the card says " + await p.textContent("#upTxt"));
      await p.keyboard.press("j"); await p.waitForFunction(t => document.querySelector("#dTrack").textContent !== t, was, { timeout: 5000 });
      await p.waitForFunction(() => document.querySelector("#dPlay").getAttribute("aria-label") === "Pause", null, { timeout: 5000 });
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("the sleep timer pauses the song, and M mutes and brings the sound back", async () => {
      const { p, ctx, errors } = await page(browser);
      await playSpotifySong(p); await p.waitForFunction(() => document.querySelector("#dPlay").getAttribute("aria-label") === "Pause", null, { timeout: 8000 });
      const v = await p.inputValue("#vol"); await p.keyboard.press("m"); expect(await p.inputValue("#vol") === "0", "M didn't mute");
      await p.keyboard.press("m"); expect(await p.inputValue("#vol") === v, "M didn't bring the sound back");
      await p.click("#upNext"); await p.selectOption('#nextMenu select[aria-label="Sleep timer"]', "15");
      expect(/Pausing at/.test(await p.textContent("#nextMenu")), "the menu doesn't say when");
      await p.evaluate(() => { const real = Date.now; Date.now = () => real() + 16 * 60000; });
      await p.waitForFunction(() => document.querySelector("#dPlay").getAttribute("aria-label") === "Play", null, { timeout: 4000 });
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("Undo puts back a genre taken out of the Library", async () => {
      const { p, ctx, errors } = await page(browser, { storage: { "en-favorites": "[]" } });
      await playSpotifySong(p); await p.click("#detail .face .fav"); await p.click("#detail .face .fav");
      expect(await p.getAttribute("#detail .face .fav", "aria-pressed") === "false", "still kept"); await p.click("#toast button");
      expect(await p.getAttribute("#detail .face .fav", "aria-pressed") === "true", "Undo didn't put it back");
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("the search forgives spacing, dots and slips, and offers the last searches", async () => {
      const { p, ctx, errors } = await page(browser);
      const found = async (q, want) => { await p.fill("#q", ""); await p.click("#q"); await p.keyboard.type(q); await p.waitForFunction(w => [...document.querySelectorAll("#hits .hit strong")].some(b => b.textContent === w), want, { timeout: 8000 }).catch(() => { throw new Error(q + " doesn't find " + want); }); };
      for (const x of [["hiphop", "hip hop"], ["acdc", "AC/DC"], ["drum & bass", "drum and bass"], ["radiohead ok computer", "OK Computer"], ["radiohaed", "Radiohead"]]) await found(...x);
      await p.keyboard.press("Enter"); await p.waitForFunction(() => /Radiohead/.test(document.querySelector("#detail").textContent));
      await p.fill("#q", ""); await p.click("#q"); await p.waitForFunction(() => /Your last searches/.test(document.querySelector("#hits").textContent)); await p.click("#hits .hit >> nth=0");
      await p.waitForFunction(() => /Did you mean/.test(document.querySelector("#hits").textContent)); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("Only RYM's search has artists, also for a slip in their name", async () => {
      const { p, ctx, errors } = await page(browser); await p.evaluate(() => document.querySelector("#mRym").click()); await p.waitForFunction(() => /Only RYM/.test(document.querySelector("#showLbl").textContent));
      await p.click("#q"); await p.keyboard.type("radiohaed"); await p.waitForFunction(() => /Did you mean/.test(document.querySelector("#hits").textContent) && document.querySelector("#hits .hit strong").textContent === "Radiohead", null, { timeout: 8000 });
      expect(await p.locator("#hits .link:has-text('Look in all genres')").count(), "no way to all genres"); await p.keyboard.press("Enter"); await p.waitForFunction(() => /OK Computer/.test(document.querySelector("#detail").textContent), null, { timeout: 8000 });
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("nothing on screen says null: Only RYM's Tune panel, and a sound map under the mouse", async () => {
      const { p, ctx, errors } = await page(browser); await p.evaluate(() => document.querySelector("#mRym").click()); await p.waitForSelector("#rymPanel h3", { state: "attached" }); await p.waitForTimeout(500);
      expect(!/null/.test(await p.textContent("#rymPanel")), "in Tune"); await p.click("#realmMenu [data-realm=earth]"); await p.waitForTimeout(2500); let tips = 0; const { width: w, height: h } = p.viewportSize();
      for (let x = .25; x < .8; x += .06) for (let y = .25; y < .75; y += .1) { await p.mouse.move(w * x, h * y); const s = await p.evaluate(() => (() => { const t = document.querySelector("#rTip"); return t && !t.hidden ? t.textContent : ""; })()); if (s) tips++; expect(!/null/.test(s), "a label says " + s); }
      expect(tips, "no label came up"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("two tabs keep one Library: a heart in one doesn't write over the other's", async () => {
      const { p, ctx, errors } = await page(browser), q = await ctx.newPage(); q.on("pageerror", e => errors.push(e.message));
      await p.goto(BASE + "#genre=shoegaze"); await p.waitForSelector("#gFav"); await q.goto(BASE + "#genre=slowcore"); await q.waitForSelector("#gFav");
      await p.click("#gFav"); await q.waitForTimeout(300); await q.click("#gFav"); await p.waitForTimeout(300);
      const l = await p.evaluate(() => JSON.parse(localStorage.getItem("en-fav-genres"))); expect(l.length === 2, "kept: " + l); await p.click("#favBtn"); await p.waitForFunction(() => /slowcore/.test(document.querySelector("#favList").textContent) && /shoegaze/.test(document.querySelector("#favList").textContent), null, { timeout: 4000 });
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("the arrow keys go 10 seconds back or on, and ? shows the keys", async () => {
      const { p, ctx, errors } = await page(browser);
      await ctx.route(/^https:\/\/(p\.scdn\.co|audio-ssl\.itunes\.apple\.com)\//, r => { const from = +(/bytes=(\d+)/.exec(r.request().headers().range || "") || [0, 0])[1]; r.fulfill({ status: 206, contentType: "audio/wav", headers: { "accept-ranges": "bytes", "content-range": `bytes ${from}-${AUDIO.length - 1}/${AUDIO.length}`, "access-control-allow-origin": "*" }, body: AUDIO.subarray(from) }); }); // a server that can be asked for a later part
      await playSpotifySong(p); await p.waitForFunction(() => /^0:0[1-9]/.test(document.querySelector("#tPos").textContent), null, { timeout: 8000 }); await p.evaluate(() => document.activeElement.blur());
      await p.keyboard.press("ArrowRight"); await p.waitForFunction(() => /^0:1\d/.test(document.querySelector("#tPos").textContent), null, { timeout: 3000 }); await p.keyboard.press("ArrowLeft"); await p.waitForFunction(() => /^0:0\d/.test(document.querySelector("#tPos").textContent), null, { timeout: 3000 });
      await p.keyboard.press("?"); expect(await p.isVisible("#aboutDialog"), "no help"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("the bar offers the song you left off at, and plays it", async () => {
      const seed = await page(browser); await playSpotifySong(seed.p);
      await seed.p.waitForFunction(() => JSON.parse(localStorage.getItem("en-history") || "[]").length > 0, null, { timeout: 15000 }); const h = await seed.p.evaluate(() => localStorage.getItem("en-history")), t = JSON.parse(h)[0].track; await seed.ctx.close();
      const { p, ctx, errors } = await page(browser, { storage: { "en-history": h } });
      expect(await p.textContent("#dTrack") === t, "the bar says " + await p.textContent("#dTrack")); expect(!(await p.isDisabled("#skip")), "Next is grey");
      await p.click("#dPlay"); await p.waitForFunction(() => document.querySelector("#dPlay").getAttribute("aria-label") === "Pause", null, { timeout: 8000 }); expect(await p.textContent("#dTrack") === t, "another song plays"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    // the RYM helper, faked: answers each fetch with a small genre page or chart, 200 ms later (window.rymSays: "closed" or "check" instead)
    const HELPER = () => {
      window.asks = []; const say = (n, d) => dispatchEvent(new CustomEvent("en-rym-ext:" + n, { detail: JSON.stringify(d) }));
      addEventListener("en-rym-ext:ping", () => say("ready", { version: "1.11", run: true })); addEventListener("en-rym-ext:stop", () => window.asks.push("stop"));
      window.rymPage = d => say("page", { enRym: 1, slug: d.slug, kind: d.kind || "page", genre: true, url: "https://rateyourmusic.com/", html: d.kind === "chart"
        ? '<title>Best ' + d.slug + ' albums of all time</title><div id="page_charts_section_charts"><div id="pos1"><a class="page_charts_section_charts_item_link" href="/release/album/new-act/new-top/">New Top</a><div class="page_charts_section_charts_item_credited_links_primary"><a class="artist">New Act</a></div><div data-links=\'{"youtube":{"abcdefghijk":{"default":true}}}\'></div></div></div>'
        : '<title>' + d.slug + ' - Music genre</title><div class="page_genre_description"><div id="page_genre_description_short">About it.</div></div>' });
      addEventListener("en-rym-ext:fetch", e => { const d = JSON.parse(e.detail); window.asks.push([d.slug, d.kind || "page", !!d.run].join(" ")); setTimeout(() => { say("opened", { slug: d.slug, ok: true });
        if (window.rymSays) say(window.rymSays, { slug: d.slug, run: true }); else window.rymPage(d); }, 200); });
    };
    const withHelper = async (storage) => { const o = await page(browser, { storage }); await o.ctx.addInitScript(HELPER); await o.p.reload({ waitUntil: "load" }); await o.p.waitForFunction(() => window.RYMMode && RYMMode.loaded(), null, { timeout: 15000 });
      const never = await o.p.evaluate(() => RYMMode.all().filter(g => !g.page_at && !g.chart_at && !g.fetched && g._play > 1 && g.how === "same").slice(0, 3).map(g => ({ slug: g.slug, name: g.name }))); return { ...o, never }; };
    const openIt = async (p, g) => { await p.click("#q"); await p.fill("#q", ""); await p.keyboard.type(g.name); const hit = p.locator("#hits .hit", { has: p.locator("strong", { hasText: new RegExp("^" + g.name + "$", "i") }) }).first(); await hit.click({ timeout: 8000 }); };
    const nowIs = (p, album) => p.waitForFunction(a => { const n = RYMMode.now(); return n && n.playing && n.album === a; }, album, { timeout: 8000 });

    await check("opening a genre never checked for updates checks it in the background, then plays its chart's top album, once", async () => {
      const { p, ctx, errors, never: [g] } = await withHelper(); await openIt(p, g); await nowIs(p, "New Top");
      expect((await p.evaluate(() => window.asks)).join() === `${g.slug} page true,${g.slug} chart true,stop`, "asked: " + await p.evaluate(() => window.asks.join()));
      expect(await p.evaluate(() => /now lead the list/.test(document.querySelector(".rymUpd:not([hidden])").textContent)), "its Story doesn't say what was found");
      await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => window.RYMMode && RYMMode.loaded()); await openIt(p, g); await p.waitForTimeout(2500); // read before: left alone
      expect(!(await p.evaluate(() => window.asks.length)), "checked again"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("a genre whose chart a run read, but never its page, is still checked; without the helper it says why", async () => {
      const { p, ctx, errors, never: [g, h] } = await withHelper();
      await p.evaluate(async s => { const d = await new Promise(k => { const r = indexedDB.open("en-rym-live", 1); r.onsuccess = () => k(r.result); }); await new Promise(k => { const t = d.transaction("genres", "readwrite"); for (const slug of s) t.objectStore("genres").put({ slug, chart: { v: 3, at: "2026-12-20", url: "", albums: [] } }); t.oncomplete = k; }); }, [g.slug, h.slug]);
      await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => window.RYMMode && RYMMode.loaded()); await openIt(p, g); await nowIs(p, "New Top");
      const q = await ctx.newPage(); await q.addInitScript(() => { const on = window.addEventListener; window.addEventListener = function (n, ...r) { if (n !== "en-rym-ext:ready") return on.call(this, n, ...r); }; });
      await q.goto(BASE, { waitUntil: "load" }); await q.waitForFunction(() => window.RYMMode && RYMMode.loaded()); await openIt(q, h); await q.waitForFunction(() => /aren't checked.*isn't answering/.test(document.querySelector("#toast").textContent), null, { timeout: 5000 });
      await q.click("#spBtn"); await q.waitForSelector("#autoHelp:not([hidden])"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("in Only RYM a genre is checked too, and the last of several opened quickly is the one", async () => {
      const { p, ctx, errors, never: [a, b] } = await withHelper(); await p.evaluate(() => document.querySelector("#mRym").click()); await p.waitForSelector("#rymWrap .rymBody", { state: "attached" }); await p.mouse.click(5, 5);
      await p.evaluate(([x, y]) => { RYMMode.select(x); RYMMode.select(y); }, [a.slug, b.slug]); await nowIs(p, "New Top");
      expect(await p.evaluate(() => RYMMode.now().slug) === b.slug && !(await p.evaluate(() => window.asks.join())).includes(a.slug + " "), "asked: " + await p.evaluate(() => window.asks.join()));
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("a check that doesn't come through still plays the top album; one paused meanwhile stays quiet; RYM's check is waited for", async () => {
      const { p, ctx, errors, never: [a, b, c] } = await withHelper(); await p.evaluate(() => { window.rymSays = "closed"; }); await openIt(p, a);
      await p.waitForFunction(s => { const n = RYMMode.now(); return n && n.playing && n.slug === s; }, a.slug, { timeout: 8000 });
      await p.evaluate(() => { window.rymSays = "check"; RYMMode.stop(); }); await openIt(p, b); await p.waitForFunction(s => window.asks.includes(s + " page true"), b.slug, { timeout: 8000 }); await p.waitForTimeout(400);
      await p.click("#dPlay"); await openIt(p, c); await p.waitForTimeout(2000); expect(!(await p.evaluate(s => window.asks.join().includes(s + " "), c.slug)), "two at a time");
      await p.evaluate(s => { window.rymSays = ""; window.rymPage({ slug: s }); }, b.slug); await nowIs(p, "New Top"); // the one opened meanwhile follows
      expect(await p.evaluate(() => RYMMode.now().slug) === c.slug, "another genre plays"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("Settings switches the check of new genres off, and it stays off", async () => {
      const { p, ctx, errors, never: [g] } = await withHelper(); await p.click("#spBtn"); await p.waitForSelector("#autoCheck"); expect(await p.isChecked("#autoCheck"), "not on at first");
      await p.click("#autoCheck"); await p.click("#spClose"); await openIt(p, g); await p.waitForTimeout(2500); expect(!(await p.evaluate(() => window.asks.length)), "checked though off");
      await p.reload({ waitUntil: "load" }); expect(!(await p.isChecked("#autoCheck")), "on again after a reload"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("pointing at a dot leaves the map where it is, on a screen of any scale", async () => {
      const { p, ctx, errors } = await page(browser);
      const map = () => p.evaluate(() => { const c = document.querySelector("#map"), s = getComputedStyle(c), x = c.getContext("2d"); let h = 0; for (const v of new Uint32Array(x.getImageData(0, 0, c.width, c.height).data.buffer)) h = h * 31 + v | 0; return { inner: c.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), high: c.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom), h }; });
      await p.mouse.move(640, 20); await p.waitForTimeout(1500); const was = await map(); let hits = 0, kinds = new Set();
      for (let x = 400; x < 800 && (hits < 12 || kinds.size < 2); x += 7) {
        await p.mouse.move(x, 380); await p.waitForTimeout(20); if (await p.isHidden("#tip")) continue;
        hits++; kinds.add(/RateYourMusic/.test(await p.textContent("#tip"))); const now = await map();
        expect(now.inner === was.inner && now.high === was.high, `the map shrank to ${now.inner} by ${now.high}`); expect(now.h === was.h, "the map was drawn anew");
      }
      expect(hits > 3 && kinds.size === 2, "no dots of both kinds were found"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("one volume for the whole site: M and the slider of a world of sound move the music's too", async () => {
      const { p, ctx, errors } = await page(browser);
      await p.evaluate(() => document.querySelector("#realmMenu [data-realm=instruments]").click()); await p.waitForSelector("#rVol", { state: "attached" }); await p.waitForTimeout(500);
      const vols = () => p.evaluate(() => [document.querySelector("#rVol").value, document.querySelector("#vol").value].join());
      await p.keyboard.press("m"); expect(await vols() === "0,0", "muted: " + await vols()); await p.keyboard.press("m"); expect(await vols() === "80,80", "back: " + await vols());
      await p.evaluate(() => { const v = document.querySelector("#rVol"); v.value = 30; v.dispatchEvent(new Event("input")); }); expect(await vols() === "30,30", "moved: " + await vols());
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("iPhone: the All genres menu opens outside the strip that scrolls, picks a lens, and clears the home line", async () => {
      const { p, ctx, errors } = await page(browser, { as: IPHONE, home: true });
      const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 47, bottom: 34 } }); await p.waitForTimeout(200);
      const lay = await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); return { search: r("#top .search").top, play: innerHeight - r("#dPlay").bottom, tools: r("#tools").top }; });
      expect(lay.search >= 47 && lay.tools >= 107, "under the clock: " + JSON.stringify(lay)); expect(lay.play >= 34, "on the home line: " + JSON.stringify(lay));
      await p.tap("#showBtn"); await p.waitForTimeout(250);
      // Chromium doesn't cut the menu off as an iPhone does, so what is looked at is whether anything around it scrolls or clips
      expect(await p.evaluate(() => { for (let e = document.querySelector("#showMenu").parentElement; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).overflow !== "visible") return false; return true; }), "the menu is inside something that scrolls");
      expect(await p.evaluate(() => [...document.querySelectorAll("#showMenu button:not([hidden])")].every(b => { const r = b.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return b.contains(t); })), "a choice can't be tapped");
      await p.tap("#mUnder"); await p.waitForFunction(() => document.body.dataset.mode === "under" || /Underground/.test(document.querySelector("#showLbl").textContent), null, { timeout: 5000 });
      expect(await p.$eval("#showMenu", e => e.hidden), "the menu stayed open"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("the strip behind an iPhone's clock has the page's colour, in light and dark, however the theme changes", async () => {
      const { p, ctx, errors } = await page(browser, { as: IPHONE, home: true }), same = async (want, when) => { const [bar, html, top] = await p.evaluate(() => { const hex = c => "#" + c.match(/\d+/g).slice(0, 3).map(x => (+x).toString(16).padStart(2, "0")).join(""), bg = s => hex(getComputedStyle(document.querySelector(s)).backgroundColor); return [document.querySelector("meta[name=theme-color]").content, bg("html"), bg("#top")]; }); expect(bar === want && html === want && top === want, `${when}: ${bar}, ${html}, ${top}`); };
      await same("#faf8f7", "light"); await p.emulateMedia({ colorScheme: "dark" }); await p.waitForTimeout(100); await same("#131016", "the phone turned dark");
      await p.evaluate(() => document.querySelector("#theme").click()); await same("#faf8f7", "light chosen on a dark phone"); await p.reload({ waitUntil: "load" }); await same("#faf8f7", "opened again");
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    // Spotify's player, faked: how many were made, whether inside a tap, and a device Spotify can forget
    const SDK = `window.__made = []; window.Spotify = { Player: class { constructor() { this.L = {}; this.id = "dev" + __made.length; __made.push({ tap: !!window.__tap }); window.__P = this; } addListener(k, f) { this.L[k] = f; } connect() { setTimeout(() => this.L.ready({ device_id: this.id }), 50); return Promise.resolve(true); }
      disconnect() {} activateElement() {} setVolume() { return Promise.resolve(); } pause() { this.say(true); return Promise.resolve(); } resume() { this.say(false); return Promise.resolve(); } seek() { return Promise.resolve(); } getCurrentState() { return Promise.resolve(window.__gone ? null : this.s || null); }
      say(paused) { this.s = { paused, position: 5000, duration: 200000, track_window: { current_track: { uri: this.uri }, previous_tracks: [] } }; this.L.player_state_changed(this.s); } } }; window.onSpotifyWebPlaybackSDKReady();`;
    const TOK = { "en-sp-token": JSON.stringify({ access: "a", refresh: "r", expires: Date.now() + 36e5, id: "a".repeat(32), name: "Me", scope: "streaming user-library-read user-library-modify" }) };
    await check("iPhone: Spotify's player is made inside the tap, and a new one after the app was asleep", async () => {
      const { p, ctx, errors } = await page(browser, { as: IPHONE, home: true, storage: TOK }), plays = []; let forgot = "";
      await ctx.route(/^https:\/\/sdk\.scdn\.co\//, r => r.fulfill({ contentType: "text/javascript", body: SDK }));
      await ctx.route(/^https:\/\/api\.spotify\.com\//, async r => { const u = new URL(r.request().url()), cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
        if (r.request().method() !== "PUT" || !/player\/play/.test(u.pathname)) return r.fulfill({ status: 200, headers: cors, contentType: "application/json", body: "[]" });
        const d = u.searchParams.get("device_id"), b = r.request().postDataJSON(); plays.push([d, b.position_ms || 0]); if (d === forgot) return r.fulfill({ status: 404, headers: cors, contentType: "application/json", body: "{}" });
        await r.fulfill({ status: 204, headers: cors }); await p.evaluate(x => { __P.uri = x; __P.say(false); }, b.uris[0]); });
      await p.goto(BASE + "#q=madchester", { waitUntil: "load" }); await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => window.__made && window.SpotifyLink);
      await p.evaluate(() => { for (const [k, v] of [[true, true], [false, false]]) addEventListener("click", () => { window.__tap = v; }, k); }); // true while a click is being handled
      expect(await p.evaluate(() => __made.length) === 0, "a player was made before any tap");
      const label = t => p.waitForFunction(t => document.querySelector("#dPlay").getAttribute("aria-label") === t, t, { timeout: 15000 }), sleep = ms => p.evaluate(ms => { const set = v => { Object.defineProperty(document, "hidden", { value: v, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, now = Date.now; set(true); Date.now = () => now() + ms; set(false); Date.now = now; }, ms);
      await p.evaluate(() => { const g = document.querySelector("#dPlay"); g.click(); }); await p.waitForFunction(() => __made.length === 1); expect((await p.evaluate(() => __made))[0].tap, "made outside the tap");
      await p.waitForFunction(() => __P.s && !__P.s.paused, null, { timeout: 8000 }); await label("Pause");
      await p.evaluate(() => document.querySelector("#dPlay").click()); await label("Play"); await sleep(60000);
      await p.evaluate(() => document.querySelector("#dPlay").click()); await p.waitForFunction(() => __made.length === 2 && __P.s && !__P.s.paused, null, { timeout: 8000 }); await label("Pause");
      expect((await p.evaluate(() => __made))[1].tap, "the second was made outside the tap"); expect(plays.at(-1)[0] === "dev1" && plays.at(-1)[1] >= 5000, "it didn't go on where it was: " + plays.join(" | "));
      await p.evaluate(() => { window.__gone = true; }); await sleep(1000); await label("Play"); // cut off while it played: the bar says so
      await p.evaluate(() => { window.__gone = false; }); forgot = "dev1"; await p.evaluate(() => document.querySelector("#dPlay").click());
      await p.waitForFunction(() => __made.length === 3 && __P.s && !__P.s.paused, null, { timeout: 15000 }); await label("Pause"); // Spotify forgot the device: a new player, not a preview
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("iPhone: a Spotify sign-in that comes back to Safari is finished in the home screen app with a code", async () => {
      const app = await page(browser, { as: IPHONE, home: true }), saf = await page(browser, { as: IPHONE }), asked = [];
      await app.ctx.route(/^https:\/\/accounts\.spotify\.com\//, r => { asked.push(new URLSearchParams(r.request().postData())); return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ access_token: "a", refresh_token: "r", expires_in: 3600, scope: "user-library-read" }) }); });
      const url = new URL(await app.p.evaluate(() => SpotifyLink.authorizeUrl("a".repeat(32), false))), state = url.searchParams.get("state");
      await saf.p.goto(BASE + `?code=THE.CODE&state=${state}`, { waitUntil: "load" }); const code = await saf.p.textContent("#spBody .spUri code"); expect(code === state + ".THE.CODE", "Safari shows " + code);
      expect(!/code=/.test(saf.p.url()), "the code stayed in the address");
      await app.p.reload({ waitUntil: "load" }); await app.p.evaluate(() => sessionStorage.removeItem("en-sp-pending")); // the app was closed meanwhile
      await app.p.evaluate(() => SpotifyLink.open()); await app.p.fill("#spCode", "wrong.CODE"); await app.p.press("#spCode", "Enter"); expect(!asked.length && /isn't the code/.test(await app.p.textContent("#spBody")), "a code from elsewhere was taken");
      await app.p.fill("#spCode", " " + code + " "); await app.p.press("#spCode", "Enter"); await app.p.waitForFunction(() => SpotifyLink.linked());
      expect(asked.length === 1 && asked[0].get("code") === "THE.CODE" && asked[0].get("code_verifier").length > 40, "asked " + asked); expect(await app.p.evaluate(() => !localStorage.getItem("en-sp-pending")), "the sign-in can be used twice");
      expect(!app.errors.concat(saf.errors).length, app.errors.concat(saf.errors).join("; ")); await app.ctx.close(); await saf.ctx.close();
    });

    // what plays when something fails, and what a pause is worth while something still loads
    await check("RYM: when Spotify's album player can't load, the album comes from YouTube, or the bar says so and Play tries again", async () => {
      const { p, ctx, errors } = await page(browser, { storage: { "en-sp-embed": "1" } }); let asked = 0;
      await ctx.route(/^https:\/\/open\.spotify\.com\/embed\/iframe-api/, r => { asked++; return r.abort(); });
      await p.goto(BASE + "#mode=rym", { waitUntil: "load" }); await p.waitForFunction(() => window.RYMMode && RYMMode.loaded(), null, { timeout: 30000 });
      const start = yt => p.evaluate(async yt => { for (const g of RYMMode.list()) { if (!g.n) continue; await RYMMode.full(g.slug); const a = g.albums.find(a => a.spotify && a.spotify.id && a.spotify_playable !== false && !(a.deezer && a.deezer.id) && !!(a.youtube && (a.youtube.id || a.youtube.list)) === yt); if (a) { const f = s => String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim(); return !!RYMMode.playOn(g.slug, "a|" + g.slug + "|" + f(a.artist) + "|" + f(a.album)); } } return false; }, yt);
      expect(await start(true), "no album on both"); await p.waitForFunction(() => /comes from YouTube/.test(document.querySelector("#dWhy").textContent) && !!document.querySelector(".rymYtv iframe"), null, { timeout: 8000 });
      expect(await start(false), "no album on Spotify alone"); await p.waitForFunction(() => /Press play to try again/.test(document.querySelector("#dWhy").textContent) && document.querySelector("#dPlay").getAttribute("aria-label") === "Play", null, { timeout: 8000 });
      const was = asked; await p.click("#dPlay"); await p.waitForTimeout(500); expect(asked > was, "Play didn't try again");
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("with no internet a song waits instead of running through the list, and plays when the connection is back", async () => {
      const { p, ctx, errors } = await page(browser); await playSpotifySong(p); await p.waitForFunction(() => document.querySelector("#dPlay").getAttribute("aria-label") === "Pause");
      await p.evaluate(() => new Promise(ok => setTimeout(ok, 500))); let off = true; await ctx.route(/^https:\/\/(p\.scdn\.co|audio-ssl\.itunes\.apple\.com)\//, r => off ? r.abort() : r.fallback()); await ctx.setOffline(true);
      await p.click("#skip"); await p.waitForFunction(() => /No internet connection/.test(document.querySelector("#dWhy").textContent), null, { timeout: 8000 });
      const song = await p.textContent("#dTrack"); await p.waitForTimeout(1800); expect(await p.textContent("#dTrack") === song && !/can't/.test(song), "it went on to " + await p.textContent("#dTrack"));
      off = false; await ctx.setOffline(false); await p.waitForFunction(() => document.querySelector("#dPlay").getAttribute("aria-label") === "Pause", null, { timeout: 5000 });
      expect(await p.textContent("#dTrack") === song, "another song plays"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("Pause on the lock screen never starts music, and Play never pauses it", async () => {
      const { p, ctx } = await page(browser); await ctx.addInitScript(() => { const h = window.__ms = {}; navigator.mediaSession.setActionHandler = (k, f) => { h[k] = f; }; });
      await p.goto("about:blank"); await playSpotifySong(p); const is = l => p.waitForFunction(l => document.querySelector("#dPlay").getAttribute("aria-label") === l, l, { timeout: 5000 }), press = async k => { await p.evaluate(k => __ms[k](), k); await p.waitForTimeout(300); };
      await is("Pause"); await press("play"); await is("Pause"); await press("pause"); await is("Play"); await press("pause"); await is("Play"); await press("play"); await is("Pause"); await ctx.close();
    });

    await check("a sound's video paused while it was still loading stays quiet, and Play starts it", async () => {
      const { p, ctx, errors } = await page(browser);
      await p.evaluate(() => { window.__v = []; class Player { constructor(d, o) { this.e = o.events; this.s = -1; __v.push(this); setTimeout(() => { this.getPlayerState = () => this.s; this.e.onReady({ target: this }); if (o.playerVars.autoplay) this.set(1); }, 900); } set(s) { this.s = s; this.e.onStateChange({ data: s, target: this }); } setVolume() {} playVideo() { this.set(1); } pauseVideo() { this.set(2); } destroy() {} } window.YT = { Player }; });
      await p.click("[data-realm=instruments]"); await p.waitForFunction(() => window.EN_REALM && document.body.dataset.realm === "instruments");
      expect(await p.evaluate(async () => { await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "data/realms/instruments/nodes.js"; s.onload = ok; s.onerror = no; document.head.append(s); }).catch(() => {}); for (let n = 0; n < 60 && !__v.length; n++) { EN_REALM.key("x"); await new Promise(r => setTimeout(r, 150)); } if (!__v.length || __v.at(-1).getPlayerState) return false; EN_REALM.pause(); return true; }), "no sound from YouTube came up"); // music starts, say, before its video is there
      const is = l => p.waitForFunction(l => document.querySelector("#rPlay").getAttribute("aria-label") === l, l, { timeout: 5000 });
      await is("Play"); await p.waitForTimeout(1300); expect(await p.evaluate(() => __v.at(-1).s !== 1), "it plays although it was paused");
      await p.click("#rPlay"); await is("Pause"); expect(await p.evaluate(() => __v.at(-1).s === 1), "Play did nothing"); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("Enter waits for the artists and albums still loading, and a search that can't load says so", async () => {
      const { p, ctx, errors } = await page(browser); let how = "slow";
      await ctx.route(/\/data\/(artists|search)\.js/, async r => { if (how === "gone") return r.abort(); await new Promise(ok => setTimeout(ok, /artists/.test(r.request().url()) ? 1200 : 300)); return r.fallback(); });
      const type = async t => { await p.goto("about:blank"); await p.goto(BASE, { waitUntil: "load" }); await p.waitForFunction(() => window.SpotifyLink); await p.fill("#q", t); await p.press("#q", "Enter"); };
      await type("radiohead"); await p.waitForFunction(() => /^(who|album)=/.test(location.hash.slice(1)), null, { timeout: 9000 }); expect(/who=Radiohead/.test(p.url()), "Enter opened " + p.url());
      await type("shoegaze"); await p.waitForFunction(() => /genre=shoegaze/.test(location.hash), null, { timeout: 600 }); // its own name: at once
      how = "gone"; await p.goto("about:blank"); await p.goto(BASE, { waitUntil: "load" }); await p.waitForFunction(() => window.SpotifyLink); await p.fill("#q", "radiohead"); await p.waitForFunction(() => /Couldn't load the whole search/.test(document.querySelector("#hits").textContent), null, { timeout: 5000 });
      how = ""; await p.press("#q", "Enter"); await p.waitForFunction(() => /who=Radiohead/.test(location.hash), null, { timeout: 9000 }); expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("the page opens from the device when the network is too slow to answer", async () => {
      const http = require("http"), fs = require("fs"), port = PORT + 40; let hang = false; const open = new Set();
      const srv = http.createServer((q, s) => { const f = q.url.split("?")[0].replace(/\/$/, "/index.html"); if (hang) return open.add(s); fs.readFile(path.join(ROOT, f), (e, b) => { s.writeHead(e ? 404 : 200, { "content-type": /html$/.test(f) ? "text/html" : /css$/.test(f) ? "text/css" : /svg$/.test(f) ? "image/svg+xml" : "text/javascript" }); s.end(e ? "" : b); }); }).listen(port, "127.0.0.1");
      const ctx = await browser.newContext(), p = await ctx.newPage(), url = `http://127.0.0.1:${port}/`, up = () => p.waitForFunction(() => window.SpotifyLink && /genres/.test(document.querySelector("#count").textContent), null, { timeout: 9000 });
      try {
        await p.goto(url, { waitUntil: "load" }); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(() => navigator.serviceWorker.controller); await p.reload({ waitUntil: "load" }); await up(); await p.waitForTimeout(500);
        hang = true; await p.goto(url + "?again", { waitUntil: "commit", timeout: 9000 }); await up();
      } finally { await ctx.close(); for (const s of open) s.destroy(); srv.close(); }
    });

    await check("Space after clicking a button plays or pauses, and a button reached with Tab keeps its Space", async () => {
      const { p, ctx, errors } = await page(browser), is = l => p.waitForFunction(l => document.querySelector("#dPlay").getAttribute("aria-label") === l, l, { timeout: 5000 });
      await playSpotifySong(p); await is("Pause"); const kept = () => p.evaluate(() => JSON.parse(localStorage.getItem("en-fav-genres") || "[]").length);
      await p.waitForSelector("#gFav"); await p.click("#gFav"); expect(await kept() === 1, "not kept"); await p.keyboard.press("Space"); await is("Play"); expect(await kept() === 1, "Space pressed the heart again");
      await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Tab"); expect(await p.evaluate(() => document.activeElement.id === "gFav"), "Tab went elsewhere"); await p.keyboard.press("Space"); expect(await kept() === 0, "a button reached with Tab doesn't answer Space"); await is("Play");
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });

    await check("on a phone the hint about whole songs is said in full once, and small buttons are big enough for a finger", async () => {
      const { p, ctx, errors } = await page(browser, { as: IPHONE }); await playSpotifySong(p);
      await p.waitForFunction(() => /turn on Spotify or YouTube in Settings/.test(document.querySelector("#toast").textContent), null, { timeout: 8000 });
      await p.evaluate(() => { document.querySelector("#toast").textContent = ""; }); await p.click("#dWhy"); expect(/in Settings/.test(await p.textContent("#toast")), "a tap doesn't show all of it");
      await p.goto(BASE + "#rym=shoegaze", { waitUntil: "load" }); await p.waitForSelector(".rymActions .btn.small", { timeout: 15000 }); await p.waitForTimeout(300);
      const h = await p.evaluate(() => Math.min(...[...document.querySelectorAll(".rymActions .btn.small")].map(b => b.getBoundingClientRect().height))); expect(h >= 40, "a button is " + h + "px high");
      expect(!errors.length, errors.join("; ")); await ctx.close();
    });
  } finally {
    await browser.close(); server.kill();
  }
  console.log(failures ? `${failures} failed` : "all passed");
  process.exit(failures ? 1 : 0);
})();
