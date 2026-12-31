"use strict";
/* Keeps this site's own files on the device, so it opens fast and works without a connection, and can be installed
   as an app. Only this site's files are kept (the page, its scripts and its data); Spotify, YouTube and the other
   services are never cached here, so songs still need a connection.
   - A file asked for with ?v=... (the scripts and data, whose address changes when they do) comes from the device
     when the same version is there, else from the network, which then replaces the older copy.
   - Anything else (the page itself, data/rym-flag.js) comes from the network first, and from the device when offline or
     when the network takes longer than 3 seconds; the late answer is kept for the next time.
   Bump CACHE to throw everything away. */
const CACHE = "en-1";
const versioned = u => { const v = u.searchParams.get("v"); return !!v && !/^\d{12,}$/.test(v); }; // rym-flag.js asks with the time: always fresh
const keyOf = u => u.origin + u.pathname;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

async function put(key, res, v) {
  if (!res || res.status !== 200 || res.type !== "basic") return;
  const body = await res.clone().blob(), h = new Headers(res.headers); h.set("x-en-v", v || "");
  const c = await caches.open(CACHE); await c.put(key, new Response(body, { status: 200, statusText: res.statusText, headers: h }));
}
async function fromCache(key) { const c = await caches.open(CACHE); return c.match(key); }

self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url); if (u.origin !== self.location.origin) return;
  if (r.headers.has("range")) return;
  const key = keyOf(u).replace(/\/index\.html$/, "/"); // the page by either of its addresses
  if (versioned(u)) {
    const v = u.searchParams.get("v");
    e.respondWith((async () => {
      const hit = await fromCache(key);
      if (hit && hit.headers.get("x-en-v") === v) return hit;
      try { const res = await fetch(r); e.waitUntil(put(key, res.clone(), v)); return res; }
      catch (err) { if (hit) return hit; throw err; }
    })());
    return;
  }
  const net = fetch(r); e.waitUntil(net.then(res => put(key, res.clone(), "")).catch(() => {}));
  e.respondWith((async () => {
    const late = new Promise(ok => setTimeout(ok, 3000)).then(() => fromCache(key)).then(hit => hit || net);
    try { return await Promise.race([net, late]); }
    catch (err) { const hit = await fromCache(key); if (hit) return hit; throw err; }
  })());
});
