// Every Noise RYM helper: one RYM tab at a time, opened for the Every Noise tab that asked, closed once its page is sent.
// It never clicks or answers RYM's check: the person passes it in the tab, as on any visit.
// What it waits for is kept in chrome.storage.session, since Chrome stops this worker when idle (a check can take a while).
const KEY = "waiting"; // { [RYM tab id]: { from: Every Noise tab id, slug, at } }
const load = () => chrome.storage.session.get(KEY).then(o => o[KEY] || {});
const save = w => chrome.storage.session.set({ [KEY]: w });
const quiet = () => void chrome.runtime.lastError;

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!sender.tab) return;
  (async () => {
    const w = await load(), mine = w[sender.tab.id];
    if (msg.type === "fetch") { // from Every Noise
      for (const [id, x] of Object.entries(w)) if (Date.now() - x.at > 10 * 60000) delete w[id]; // forgotten tabs
      if (Object.keys(w).length) return reply({ error: "Already fetching a genre. Finish or close that RYM tab first." });
      if (!/^[\p{L}\p{N}][\p{L}\p{N}-]{0,99}$/u.test(msg.slug || "")) return reply({ error: "Not a RYM genre." });
      const tab = await chrome.tabs.create({ url: "https://rateyourmusic.com/genre/" + encodeURIComponent(msg.slug) + "/", active: true, openerTabId: sender.tab.id, index: sender.tab.index + 1 });
      w[tab.id] = { from: sender.tab.id, slug: msg.slug, at: Date.now() };
      await save(w);
      return reply({ ok: true });
    }
    if (msg.type === "wanted") return reply(mine ? { slug: mine.slug } : null); // from a RYM page: did Every Noise open this tab?
    if (msg.type === "page" && mine) { // from a RYM page, past the check
      delete w[sender.tab.id];
      await save(w);
      chrome.tabs.sendMessage(mine.from, { type: "page", page: { enRym: 1, slug: mine.slug, url: msg.url, html: msg.html } }, quiet);
      chrome.tabs.update(mine.from, { active: true }, quiet);
      setTimeout(() => chrome.tabs.remove(sender.tab.id, quiet), 600);
      reply({ ok: true });
    }
  })();
  return true;
});

chrome.tabs.onRemoved.addListener(async id => { // closed before the page came
  const w = await load(), x = w[id];
  if (!x) return;
  delete w[id];
  await save(w);
  chrome.tabs.sendMessage(x.from, { type: "closed", slug: x.slug }, quiet);
});
