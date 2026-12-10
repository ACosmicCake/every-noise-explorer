// Every Noise RYM helper: one RYM tab at a time, opened for the Every Noise tab that asked, closed once its page is sent.
// It never clicks or answers RYM's check: the person passes it in the tab, as on any visit.
const waiting = new Map(); // RYM tab id -> { from: Every Noise tab id, slug }

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type === "fetch" && sender.tab) { // from Every Noise
    if (waiting.size) { reply({ error: "Already fetching a genre. Finish or close that RYM tab first." }); return; }
    if (!/^[\p{L}\p{N}][\p{L}\p{N}-]{0,99}$/u.test(msg.slug || "")) { reply({ error: "Not a RYM genre." }); return; }
    chrome.tabs.create({ url: "https://rateyourmusic.com/genre/" + encodeURIComponent(msg.slug) + "/", active: true, openerTabId: sender.tab.id, index: sender.tab.index + 1 }, tab => {
      waiting.set(tab.id, { from: sender.tab.id, slug: msg.slug });
      reply({ ok: true });
    });
    return true;
  }
  if (msg.type === "wanted" && sender.tab) { // from a RYM page: is this tab one Every Noise opened?
    const w = waiting.get(sender.tab.id);
    reply(w ? { slug: w.slug } : null);
    return;
  }
  if (msg.type === "page" && sender.tab) { // from a RYM page, past the check
    const w = waiting.get(sender.tab.id);
    if (!w) return;
    waiting.delete(sender.tab.id);
    chrome.tabs.sendMessage(w.from, { type: "page", page: { enRym: 1, slug: w.slug, url: msg.url, html: msg.html } }, () => void chrome.runtime.lastError);
    chrome.tabs.update(w.from, { active: true }, () => void chrome.runtime.lastError);
    setTimeout(() => chrome.tabs.remove(sender.tab.id, () => void chrome.runtime.lastError), 600);
  }
});

chrome.tabs.onRemoved.addListener(id => { // closed before the page came
  const w = waiting.get(id);
  if (!w) return;
  waiting.delete(id);
  chrome.tabs.sendMessage(w.from, { type: "closed", slug: w.slug }, () => void chrome.runtime.lastError);
});
