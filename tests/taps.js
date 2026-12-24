"use strict";
/* Taps the phone app at random, everywhere: every button, switch, slider, list and search box that can be seen, with the
   network there or gone. After each tap it looks for script errors, words like "undefined" on the screen, things wider
   than the screen, buttons without a name, blank sheets and pages, and a Back button that never gets home.
     python scripts/build_phone.py && SEED=1 SECS=45 node tests/taps.js      SIZE=216x432 is the phone's own */
const { chromium } = require("playwright"), { spawn } = require("child_process"), fs = require("fs"), path = require("path");
const REPO = path.resolve(__dirname, ".."), ANDROID = require("./android.js"), SEED = +process.env.SEED || 1, PORT = 9200 + SEED % 90, SECS = +process.env.SECS || 45;
const [W, H] = (process.env.SIZE || "216x432").split("x").map(Number), sleep = ms => new Promise(r => setTimeout(r, ms));

// in the page: one random tap, and what looks wrong
const TOOLS = () => {
  const vis = e => { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return null; const s = getComputedStyle(e); return s.visibility === "hidden" || s.display === "none" ? null : r; };
  const name = e => (e.getAttribute("aria-label") || e.textContent || e.placeholder || e.type || "").replace(/\s+/g, " ").trim().slice(0, 40);
  const words = ["love", "zzzzqqq", "metal", "\"new wave\"", "-pop", "|", "(", "é", "berlin", "queen", "  ", "a", "<b>x</b>", "japan", "bird", "\\", "techno | house"];
  window.__tap = (rnd, avoid) => {
    const all = [...document.querySelectorAll("button, input, select, textarea, a[href], summary, label.sw, canvas, [role=button]")].filter(e => !e.disabled && vis(e));
    const hit = all.filter(e => { const r = e.getBoundingClientRect(), x = Math.max(1, Math.min(innerWidth - 2, (Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2)), y = (Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2, t = document.elementFromPoint(x, y); return t && (t === e || e.contains(t) || t.contains(e) && t.tagName === "LABEL"); });
    const list = hit.filter(e => !avoid.includes(name(e))); if (!list.length) return "nothing to tap";
    const calm = list.filter(e => !e.closest("nav") && !e.closest(".ctl") && !e.closest("#mini")), from = calm.length && rnd > 0.12 ? calm : list, e = from[Math.floor(rnd * 9973) % from.length], n = name(e), where = (e.closest("#sheet") ? "sheet " + document.querySelector("#sheetTitle").textContent : e.closest("#page") ? "page" : e.closest(".view") ? e.closest(".view").id : e.closest("nav") ? "nav" : "bar"), tag = `${where} > ${e.tagName.toLowerCase()} "${n}"`;
    if (e.tagName === "CANVAS") { const r = e.getBoundingClientRect(), o = { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, clientX: r.left + r.width * ((rnd * 77) % 1), clientY: r.top + r.height * ((rnd * 31) % 1) }; for (const k of ["pointerdown", "pointerup", "click"]) e.dispatchEvent(new (k === "click" ? MouseEvent : PointerEvent)(k, o)); return tag; }
    if (e.tagName === "INPUT" && /search|text|url|password/.test(e.type) || e.tagName === "TEXTAREA") { e.focus(); const v = e.value = words[Math.floor(rnd * 7919) % words.length]; e.dispatchEvent(new Event("input", { bubbles: true })); if (rnd > .5) e.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); return tag + " = " + v; }
    if (e.type === "range") { e.value = +e.min + (e.max - e.min) * ((rnd * 13) % 1); e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); return tag + " = " + e.value; }
    if (e.tagName === "SELECT") { e.selectedIndex = Math.floor(rnd * 997) % e.options.length; e.dispatchEvent(new Event("change", { bubbles: true })); return tag + " = " + e.value; }
    e.click(); return tag;
  };
  window.__look = () => {
    const out = [], seen = e => vis(e);
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) { const p = n.parentElement; if (!p || /SCRIPT|STYLE/.test(p.tagName)) continue; if (/\bundefined\b|\bNaN\b|\[object |^null$|\bInfinity\b/.test(n.data) && seen(p)) out.push(`says "${n.data.trim().slice(0, 60)}"`); }
    for (const e of document.querySelectorAll("button, a[href], input, h1, h2, b, p, small, .card, .chips")) {
      const r = seen(e); if (!r) continue;
      if (e.matches("button, a[href]") && !name(e)) out.push(`no name: ${e.outerHTML.slice(0, 90)}`);
      if (r.right > innerWidth + 2 || r.left < -2) { let p = e, scrolls = false; while ((p = p.parentElement)) { const o = getComputedStyle(p); if (/auto|scroll|hidden|clip/.test(o.overflowX) && p !== document.body && p !== document.documentElement) { const q = p.getBoundingClientRect(); if (o.overflowX !== "hidden" || q.right <= innerWidth + 2) { scrolls = /auto|scroll/.test(o.overflowX) && p.scrollWidth > p.clientWidth && !p.matches("main, .view, .scroll, #sheetBody, .page") || o.overflowX === "hidden" && e.matches("b, small, p, h1, h2"); break; } } } if (!scrolls) out.push(`off the side (${Math.round(r.left)} to ${Math.round(r.right)}): ${e.tagName} "${name(e)}"`); }
    }
    if (!document.querySelector("#sheet").hidden && document.querySelector("#sheetBody").innerText.trim().length < 2) out.push("blank sheet " + document.querySelector("#sheetTitle").textContent);
    const pg = document.querySelector("#page"); if (!pg.hidden && pg.innerText.trim().length < 2) out.push("blank page");
    return [...new Set(out)];
  };
};
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: REPO + "/android/app/src/main/assets", stdio: "ignore" }); await sleep(700);
  const browser = await chromium.launch(), found = new Map(), end = Date.now() + SECS * 1000; let s = SEED * 7919 + 13, taps = 0;
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648, Math.floor(s / 65536) / 32768);
  const add = (what, log) => { const k = what.replace(/\d+/g, "N").slice(0, 110); if (!found.has(k)) found.set(k, { what, n: 0, log: log.slice(-7) }); found.get(k).n++; };
  for (let round = 0; Date.now() < end; round++) {
    const online = round % 2 === 0, ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true, serviceWorkers: "block" }), log = [online ? "online" : "offline"];
    await ctx.addInitScript(ANDROID, ""); await ctx.addInitScript(TOOLS);
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
    await ctx.route(/^https:\/\/acosmiccake\.github\.io\/every-noise-explorer\/data\//, r => { const f = REPO + new URL(r.request().url()).pathname.replace("/every-noise-explorer", ""); return online && fs.existsSync(f) ? r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(f) }) : r.abort(); });
    if (online) await ctx.route(/^https:\/\/itunes\.apple\.com\/search/, r => { const a = new URL(r.request().url()).searchParams.get("term"); return r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ results: Array.from({ length: 14 }, (_, i) => ({ artistName: a, artistId: 5, trackName: `Song ${i + 1} & a rather long name (Deluxe Remastered Edition)`, trackId: 1000 + i, collectionId: 70 + i % 5, collectionName: "Album " + i % 5, previewUrl: "https://audio-ssl.itunes.apple.com/x.m4a", trackViewUrl: "https://music.apple.com/x", primaryGenreName: "Rock", releaseDate: "2001-01-01T00:00:00Z" })) }) }); });
    const p = await ctx.newPage(); p.setDefaultTimeout(8000);
    p.on("pageerror", e => add("error: " + e.message + " " + (e.stack || "").split("\n").slice(1, 3).map(x => x.replace(/.*\/(\w+\.js[^)]*)\)?/, "$1")).join(" < "), log));
    p.on("console", m => { if (m.type() === "error" && !/Failed to load resource|ERR_|CORS/.test(m.text())) add("console: " + m.text().slice(0, 160), log); }); p.on("dialog", d => { add("dialog: " + d.message(), log); d.dismiss(); });
    try {
      await p.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: "load" }); await p.waitForFunction(() => window.__app && !document.querySelector("#boot"));
      for (let i = 0; i < 160 && Date.now() < end; i++) {
        const x = rnd();
        if (x < 0.05) { log.push("Back: " + await p.evaluate(() => goBack())); }
        else log.push(await p.evaluate(([r, a]) => __tap(r, a), [rnd(), []]));
        taps++; await sleep(x > 0.9 ? 450 : 60); let odd = await p.evaluate(() => __look()); if (odd.length) { await sleep(500); const still = await p.evaluate(() => __look()); odd = odd.filter(x => still.includes(x)); } // not while a page slides in
        for (const w of odd) add(w, log);
        if (i % 40 === 39) { let n = 0; while (n < 25 && await p.evaluate(() => goBack())) n++; if (n > 24) add("Back never gets home", log); else if (await p.evaluate(() => document.querySelector("#v-now").hidden)) add("Back leaves the app from another screen", log); log.push("home"); }
      }
    } catch (e) { add("stuck: " + String(e.message).split("\n")[0], log); }
    await ctx.close();
  }
  for (const f of [...found.values()].sort((a, b) => b.n - a.n)) console.log(`${f.n}x ${f.what}\n     ${f.log.join("\n     ")}`);
  console.log("taps " + taps); await browser.close(); srv.kill(); process.exit(found.size ? 1 : 0);
})();
