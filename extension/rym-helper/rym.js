// On a RateYourMusic genre page that Every Noise opened: waits until the genre itself is showing (after RYM's check, if
// it asked for one), then sends the page's description, chart and release sections back. Other RYM tabs are left alone.
(() => {
  const isCheck = () => /just a moment|attention required|verify you are human/i.test(document.title) || !!document.querySelector("#challenge-form, #challenge-running, .cf-turnstile");
  const isGenre = () => !isCheck() && document.readyState === "complete" && (/music genre/i.test(document.title) || !!document.querySelector(".page_genre_description, #page_genre_section_charts, li[id^='component_discography_item_'], #page_genre"));
  let note = null;
  function say(text) {
    if (!document.body) return;
    if (!note) {
      note = document.createElement("div");
      note.style.cssText = "position:fixed;z-index:2147483647;left:50%;top:12px;transform:translateX(-50%);max-width:90vw;padding:10px 16px;border-radius:10px;background:#1d1d22;color:#fff;font:14px/1.4 system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.35)";
      document.body.append(note);
    }
    note.textContent = text;
  }
  chrome.runtime.sendMessage({ type: "wanted" }, w => {
    if (chrome.runtime.lastError || !w) return;
    let sent = false, told = false, odd = 0;
    const look = () => {
      if (sent) return;
      if (isCheck()) {
        if (!told) { told = true; chrome.runtime.sendMessage({ type: "check" }, () => void chrome.runtime.lastError); }
        say("Every Noise is waiting for this page. Pass RYM's check and it will take it from here."); return;
      }
      if (!isGenre()) { // loaded, but not a genre page (RYM has none by this name): say so after a few seconds
        if (document.readyState !== "complete") return;
        if (!odd) odd = Date.now();
        if (Date.now() - odd < 8000) return;
      }
      sent = true; clearInterval(timer);
      const q = s => Array.prototype.map.call(document.querySelectorAll(s), e => e.outerHTML).join("");
      const html = "<title>" + document.title.replace(/</g, "") + "</title>" + q(".page_genre_description") + q("#page_genre_section_charts") + q("li[id^='component_discography_item_']");
      say("Sent to Every Noise.");
      chrome.runtime.sendMessage({ type: "page", url: location.href, html });
    };
    const timer = setInterval(look, 1000);
    look();
  });
})();
