"use strict";
/* Whole songs from YouTube, for when Spotify can't play the whole song: YouTube's own embedded player, shown
   while it plays as YouTube's rules ask. Finding a song's video needs a YouTube Data API key, which the listener
   makes for free and pastes in; it stays in this browser and goes only to Google's YouTube API. Each video
   found is remembered here, so a song is looked up once. Nothing is downloaded. */
(() => {
const K = { key: "en-yt-key", ids: "en-yt-ids", out: "en-yt-out" };
const SEARCH = "https://www.googleapis.com/youtube/v3/search", IFRAME_API = "https://www.youtube.com/iframe_api";
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const okKey = k => /^AIza[\w-]{30,}$/.test(k || "");
let key = read(K.key, ""), ids = read(K.ids, {}), outUntil = read(K.out, 0), broken = "";
const norm = t => String(t || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/\s*[([][^)\]]*(remaster|version|edit|mix|feat)[^)\]]*[)\]]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const songKey = (artist, track) => norm(artist) + "|" + norm(track);
const usedUp = () => Date.now() < outUntil;
const usedUpMsg = () => `YouTube's searches for today are used up until ${new Date(outUntil || Date.now()).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. Songs found before still play.`;

// ---------- finding the video: the best of YouTube's first few answers
function score(item, artist, track) {
  const t = norm(item.snippet.title), ch = norm(item.snippet.channelTitle), a = norm(artist), s = norm(track);
  let n = 0;
  if (s && t.includes(s)) n += 4;
  if (a && (t.includes(a) || ch.includes(a))) n += 3;
  if (/ topic$/.test(ch) || /vevo$/.test(ch.replace(/ /g, ""))) n += 2; // the label's or the artist's own upload
  for (const w of ["live", "cover", "karaoke", "reaction", "lyrics", "instrumental", "8d", "slowed", "sped up", "nightcore", "1 hour", "tutorial", "remix"])
    if (t.includes(w) && !s.includes(w)) n -= 3;
  return n;
}
const finding = new Map(); // one search per song, shared by a look-ahead and the play that needs it
function find(g) { // a song's video id, or "" when YouTube has none worth playing
  const k = songKey(g.artist, g.track);
  if (k in ids) return Promise.resolve(ids[k]);
  if (!finding.has(k)) finding.set(k, search(g, k).finally(() => finding.delete(k)));
  return finding.get(k);
}
async function search(g, k) {
  if (!okKey(key)) throw new Error("");
  if (usedUp()) throw new Error(usedUpMsg());
  const q = new URLSearchParams({ part: "snippet", type: "video", videoEmbeddable: "true", maxResults: "5", q: `${g.artist} ${g.track}`, key });
  let r;
  try { r = await fetch(`${SEARCH}?${q}`, { referrerPolicy: "strict-origin-when-cross-origin" }); } catch { throw new Error("Couldn't reach YouTube."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const why = ((d.error || {}).errors || [{}])[0].reason || "";
    if (/quota|dailyLimit|rateLimit/i.test(why)) { outUntil = nextReset(); write(K.out, outUntil); render(); throw new Error(usedUpMsg()); }
    if (/keyInvalid|badRequest|forbidden|accessNotConfigured|ipRefererBlocked|API_KEY/i.test(why + " " + ((d.error || {}).message || ""))) { broken = "YouTube didn't accept the key: " + ((d.error || {}).message || why); render(); }
    throw new Error(broken || "YouTube's search didn't answer.");
  }
  const best = (d.items || []).map(it => [it, score(it, g.artist, g.track)]).sort((a, b) => b[1] - a[1])[0];
  const id = best && best[1] >= 3 ? best[0].id.videoId : "";
  remember(k, id);
  return id;
}
function remember(k, id) {
  ids[k] = id; const all = Object.keys(ids); if (all.length > 5000) for (const x of all.slice(0, 500)) delete ids[x];
  write(K.ids, ids);
  if (window.GistSync) GistSync.changed(); // to the other device, so it needn't search again
}
addEventListener("en-yt-ids", () => { ids = read(K.ids, {}); }); // videos the other device found, brought by sync
function nextReset() { // YouTube's quota starts again at midnight, Pacific time
  const now = new Date(), la = new Date(now.toLocaleString("en-US", { timeZone: "America/Los_Angeles" }));
  const left = (24 * 3600 - (la.getHours() * 3600 + la.getMinutes() * 60 + la.getSeconds())) * 1000;
  return now.getTime() + left + 60000;
}

// ---------- the player
let api = null, player = null, making = null, want = "", st = "idle", begun = false, vol = 80, hold = false, late = 0; // hold: paused before it got going; late: gives up on a video that never starts
const host = () => $("ytCard");
function load() {
  return api ||= new Promise((res, rej) => {
    if (window.YT && window.YT.Player) return res(window.YT);
    const s = el("script", { src: IFRAME_API, async: true });
    const t = setTimeout(() => { s.remove(); api = null; rej(new Error("Couldn't load YouTube's player.")); }, 12000);
    const was = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { clearTimeout(t); if (was) was(); res(window.YT); };
    s.onerror = () => { clearTimeout(t); s.remove(); api = null; rej(new Error("Couldn't load YouTube's player.")); };
    document.head.append(s);
  });
}
const tell = (k, v) => { if (Y[k]) Y[k](v); };
function make(id) {
  return making ||= load().then(YT => new Promise((res, rej) => {
    const box = host().querySelector(".yt"), d = el("div"); box.replaceChildren(d);
    const t = setTimeout(() => { making = null; rej(new Error("YouTube's player didn't start.")); }, 12000);
    new YT.Player(d, {
      ...(id ? { videoId: id } : {}), width: "100%", height: "100%", // no id: made ahead, empty, so the first song only has to load
      playerVars: { autoplay: 1, playsinline: 1, rel: 0, origin: location.origin },
      events: {
        onReady: e => { clearTimeout(t); player = e.target; player.setVolume(vol); res(player); },
        onStateChange: e => changed(e.data),
        onError: e => failed(e.data),
      },
    });
  }), e => { making = null; throw e; });
}
function changed(s) {
  if (!want) { if (s === 1 || s === 3) try { player.stopVideo(); } catch {} return; } // nothing is wanted from YouTube now: it stays quiet
  if (s === 1 && hold) { try { player.pauseVideo(); } catch {} return; } // paused while still starting: it stays paused
  if (s === 1) { begun = true; st = "playing"; } // playing
  else if (s === 2) st = "paused";
  else if (s === 3 && st !== "paused") st = "loading";
  else if (s === 0) { st = "ended"; tell("onchange"); return tell("onended"); }
  tell("onchange");
}
function failed(code) { // 100: gone, 101 and 150: its owner doesn't allow it here, 2 and 5: can't play
  if (!want) return;
  if (code === 100 || code === 101 || code === 150) for (const [k, v] of Object.entries(ids)) if (v === want) remember(k, ""); // gone for good; any other failure is only for now
  clearTimeout(late); want = ""; st = "idle"; tell("onfail", code);
}
function waitFor(id) { clearTimeout(late); late = setTimeout(() => { if (want === id && !begun && !hold) { try { player.stopVideo(); } catch {} failed(0); } }, 30000); } // an ad before it can take a while
async function start(id) {
  want = id; hold = false; begun = false; st = "loading"; host().hidden = false; clearTimeout(late);
  const p = await make(id);
  if (want !== id) { if (!want) try { p.stopVideo(); } catch {} return; } // another song took over while the player was starting
  let has = ""; try { has = (p.getVideoData() || {}).video_id || ""; } catch {}
  if (has !== id) hold ? p.cueVideoById(id) : p.loadVideoById(id); else if (!hold) p.playVideo(); // the player may have been made for an earlier song
  waitFor(id);
}
const Y = window.YouTubePlayer = {
  onchange: null, onended: null, onfail: null,
  on: () => okKey(key) && !broken, ready: () => okKey(key) && !broken && !usedUp(), known: g => songKey(g.artist, g.track) in ids,
  find, start,
  warm() { if (Y.on() && !player && !making) make("").catch(() => {}); }, // YouTube's player made while nothing waits for it
  prefind(g) { if (Y.ready() && g && g.artist && g.track && !(songKey(g.artist, g.track) in ids)) find(g).catch(() => {}); }, // the next song's video, looked up while this one plays
  paused: () => st !== "playing", begun: () => begun, loading: () => !hold && st === "loading",
  pos: () => { try { return player ? player.getCurrentTime() || 0 : 0; } catch { return 0; } },
  dur: () => { try { return player ? player.getDuration() || 0 : 0; } catch { return 0; } },
  pause() { if (!want) return; hold = true; st = "paused"; if (player) try { player.pauseVideo(); } catch {} tell("onchange"); },
  resume() { if (!want) return; hold = false; if (player) { player.playVideo(); if (!begun) waitFor(want); } },
  seek(s) { if (player && want) player.seekTo(s, true); },
  volume(v) { vol = Math.round(v * 100); if (player) player.setVolume(vol); },
  stop() { clearTimeout(late); want = ""; hold = false; st = "idle"; begun = false; if (player) try { player.stopVideo(); } catch {} const h = host(); if (h) h.hidden = true; },
};

// ---------- setup, in the Spotify dialog
function render() {
  const box = $("ytBody"); if (!box) return;
  const n = Object.values(ids).filter(Boolean).length;
  if (okKey(key)) {
    const off = el("button", { textContent: "Turn YouTube off" }); off.onclick = () => { key = ""; broken = ""; write(K.key, null); Y.stop(); render(); if (Y.onswitch) Y.onswitch(); };
    const forget = el("button", { className: "link", textContent: "Forget the videos found" }); forget.onclick = () => { ids = {}; write(K.ids, null); render(); };
    box.replaceChildren(
      el("p", { className: "lead", textContent: broken ? "YouTube isn't working" : "YouTube is on" }),
      el("p", { textContent: broken || (usedUp() ? "Today's searches are used up. Songs found before still play whole; new ones play the preview until midnight, Pacific time." : "Songs that Spotify can't play whole here play from YouTube, in a small video window. A song is looked up once and remembered.") }),
      el("p", { className: "hint", textContent: `${n.toLocaleString("en")} song${n === 1 ? "" : "s"} found so far. The key gives about 100 new songs a day.` }),
      el("div", { className: "pair" }, off), forget);
    return;
  }
  const input = el("input", { type: "text", name: "yt-api-key", placeholder: "Paste your YouTube API key", autocomplete: "off", spellcheck: false, className: "ytKey" });
  const save = el("button", { className: "primary", textContent: "Use YouTube" }), msg = el("p", { className: "err", hidden: true });
  save.onclick = () => {
    const v = input.value.trim();
    if (!okKey(v)) { msg.textContent = "That doesn't look like a YouTube API key. They start with AIza."; msg.hidden = false; return; }
    key = v; broken = ""; outUntil = 0; write(K.key, v); write(K.out, null); render(); if (Y.onswitch) Y.onswitch(); Y.warm();
  };
  input.onkeydown = e => { if (e.key === "Enter") save.click(); };
  const a = (t, href) => el("a", { textContent: t, href, target: "_blank", rel: "noopener" });
  box.replaceChildren(
    el("p", { className: "lead", textContent: "Whole songs from YouTube" }),
    el("p", { textContent: "When Spotify can't play a whole song here, it can play from YouTube instead, in YouTube's own player. To look songs up, YouTube asks for a free key:" }),
    el("ol", {},
      el("li", {}, "In ", a("Google Cloud", "https://console.cloud.google.com/projectcreate"), ", make a project (any name)."),
      el("li", {}, "Turn on the ", a("YouTube Data API v3", "https://console.cloud.google.com/apis/library/youtube.googleapis.com"), " for it."),
      el("li", {}, "Under ", a("Credentials", "https://console.cloud.google.com/apis/credentials"), ", make an API key. Under its restrictions, allow only websites, and add ", el("code", { textContent: location.origin + "/*" }), "."),
      el("li", {}, "Paste the key here.")),
    el("div", { className: "ytRow" }, input, save), msg,
    el("p", { className: "hint", textContent: "The key stays in this browser and goes only to Google's YouTube API. It allows about 100 new songs a day; songs found once are remembered." }));
}
Y.render = render;
const ready = () => { render(); setTimeout(() => Y.warm(), 1500); }; // after the page has settled
document.addEventListener("DOMContentLoaded", ready);
if (document.readyState !== "loading") setTimeout(ready);
})();
