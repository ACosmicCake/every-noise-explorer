// Every Noise RYM helper: opens RYM genre pages for the Every Noise tab that asks, and sends each page back once the
// genre shows. One genre at a time. It never clicks or answers RYM's check: the person passes it in the tab, and a check
// that stays up gets the tab reloaded, after a varied, human-like pause, by rym.js on that page.
// - a single fetch opens its own tab and closes it once the page is sent;
// - a run ("Fill all empty genres") keeps one tab, moves it from genre to genre, brings it forward only when RYM's check
//   shows, and closes it when the run stops.
// What it waits for is kept in chrome.storage.session, since Chrome stops this worker when idle.
const KEY = "waiting"; // { [RYM tab id]: { from: Every Noise tab id, slug (null between genres of a run), at, run } }
const load = () => chrome.storage.session.get(KEY).then(o => o[KEY] || {});
const save = w => chrome.storage.session.set({ [KEY]: w });
const quiet = () => void chrome.runtime.lastError;
// g: the chart's own address for the genre, as its genre page links to it, when RYM doesn't know it by the genre's name
const genreUrl = (slug, kind, g) => kind === "chart" ? "https://rateyourmusic.com/charts/top/album/all-time/g:" + (g || encodeURIComponent(slug).replace(/-/g, "%2d")) + "/" /* RYM writes a dash in a chart's genre as %2d */ : "https://rateyourmusic.com/genre/" + encodeURIComponent(slug) + "/";
const tell = (tab, msg) => chrome.tabs.sendMessage(tab, msg, quiet);

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!sender.tab) return;
  (async () => {
    const w = await load(), me = sender.tab.id, mine = w[me];
    for (const [id, x] of Object.entries(w)) if (!x.run && Date.now() - x.at > 15 * 60000) delete w[id]; // forgotten tabs (a run's tab may wait for hours)
    if (msg.type === "fetch") { // from Every Noise: { slug, run, kind: "page" (the genre page) or "chart", g }
      if (!/^[\p{L}\p{N}][\p{L}\p{N}-]{0,99}$/u.test(msg.slug || "")) return reply({ error: "Not a RYM genre." });
      const g = msg.kind === "chart" && /^[\p{L}\p{N}%._-]{1,200}$/u.test(msg.g || "") ? msg.g : "";
      const ours = Object.entries(w).find(([, x]) => x.from === me && x.run);
      if (msg.run && ours) { // the run's tab moves on to the next genre
        const id = +ours[0];
        w[id] = { ...ours[1], slug: msg.slug, kind: msg.kind, at: Date.now() };
        await save(w);
        chrome.tabs.update(id, { url: genreUrl(msg.slug, msg.kind, g) }, t => { if (chrome.runtime.lastError || !t) { delete w[id]; save(w); reply({ error: "The RYM tab is gone." }); } else reply({ ok: true }); });
        return;
      }
      if (Object.values(w).some(x => x.slug)) return reply({ error: "Already fetching a genre. Finish or close that RYM tab first." });
      const tab = await chrome.tabs.create({ url: genreUrl(msg.slug, msg.kind, g), active: !msg.run, openerTabId: me, index: sender.tab.index + 1 });
      w[tab.id] = { from: me, slug: msg.slug, kind: msg.kind, at: Date.now(), run: !!msg.run };
      await save(w);
      return reply({ ok: true });
    }
    if (msg.type === "stop") { // from Every Noise: the run is over
      for (const [id, x] of Object.entries(w)) if (x.from === me && x.run) { delete w[id]; chrome.tabs.remove(+id, quiet); }
      await save(w);
      return reply({ ok: true });
    }
    if (msg.type === "wanted") return reply(mine && mine.slug ? { slug: mine.slug, kind: mine.kind } : null); // from a RYM page
    if (msg.type === "check" && mine && mine.slug) { // RYM's check is up: the person is needed
      if (mine.run) chrome.tabs.update(me, { active: true }, quiet);
      tell(mine.from, { type: "check", slug: mine.slug });
      return reply({ ok: true });
    }
    if (msg.type === "page" && mine && mine.slug) { // from a RYM page, past the check
      const slug = mine.slug;
      if (mine.run) { w[me] = { ...mine, slug: null, at: Date.now() }; } else delete w[me];
      await save(w);
      tell(mine.from, { type: "page", page: { enRym: 1, slug, kind: mine.kind, url: msg.url, html: msg.html, genre: !!msg.genre } });
      if (!mine.run) {
        chrome.tabs.update(mine.from, { active: true }, quiet);
        setTimeout(() => chrome.tabs.remove(me, quiet), 600);
      }
      return reply({ ok: true });
    }
    reply(null);
  })();
  return true;
});

chrome.tabs.onRemoved.addListener(async id => { // closed by the person before the page came, or during a run
  const w = await load(), x = w[id];
  if (!x) return;
  delete w[id];
  await save(w);
  tell(x.from, { type: "closed", slug: x.slug, run: x.run });
});
