// On Every Noise's own pages: passes Fetch from RYM's requests to the helper, and the pages it reads back to the page.
// The page and this script talk through window events with JSON strings, as audio-grabber.js does with its extension.
const tell = (name, data) => window.dispatchEvent(new CustomEvent("en-rym-ext:" + name, { detail: JSON.stringify(data || {}) }));
window.addEventListener("en-rym-ext:ping", () => tell("ready", { version: chrome.runtime.getManifest().version }));
window.addEventListener("en-rym-ext:fetch", e => {
  let d = {}; try { d = JSON.parse(e.detail); } catch {}
  chrome.runtime.sendMessage({ type: "fetch", slug: String(d.slug || "") }, r => tell("opened", { slug: d.slug, ...(r || { error: "The RYM helper didn't answer. Reload the page." }) }));
});
chrome.runtime.onMessage.addListener(msg => {
  if (msg.type === "page") tell("page", msg.page);
  if (msg.type === "closed") tell("closed", { slug: msg.slug });
});
tell("ready", { version: chrome.runtime.getManifest().version });
