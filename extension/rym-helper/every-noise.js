// On Every Noise's own pages: passes Fetch from RYM's requests to the helper, and the pages it reads back to the page.
// The page and this script talk through window events with JSON strings, as audio-grabber.js does with its extension.
const tell = (name, data) => window.dispatchEvent(new CustomEvent("en-rym-ext:" + name, { detail: JSON.stringify(data || {}) }));
const version = chrome.runtime.getManifest().version;
const read = e => { try { return JSON.parse(e.detail) || {}; } catch { return {}; } };
window.addEventListener("en-rym-ext:ping", () => tell("ready", { version, run: true }));
window.addEventListener("en-rym-ext:fetch", e => {
  const d = read(e);
  chrome.runtime.sendMessage({ type: "fetch", slug: String(d.slug || ""), run: !!d.run, kind: d.kind === "chart" ? "chart" : "page", g: typeof d.g === "string" ? d.g : "" }, r => tell("opened", { slug: d.slug, ...(r || { error: "The RYM helper didn't answer. Reload the page." }) }));
});
window.addEventListener("en-rym-ext:stop", () => chrome.runtime.sendMessage({ type: "stop" }, () => void chrome.runtime.lastError));
chrome.runtime.onMessage.addListener(msg => {
  if (msg.type === "page") tell("page", msg.page);
  if (msg.type === "closed") tell("closed", { slug: msg.slug, run: msg.run });
  if (msg.type === "check") tell("check", { slug: msg.slug });
});
tell("ready", { version, run: true });
