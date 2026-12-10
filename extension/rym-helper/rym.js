// On a RateYourMusic genre page or genre chart that Every Noise opened: waits until it is showing (after RYM's check, if
// it asked for one), then sends back its description, history, hierarchy, albums and chart. Other RYM tabs are left alone.
(() => {
  const isCheck = () => /just a moment|attention required|verify you are human|security (check|verification)|are you a robot|captcha|access denied/i.test(document.title) || !!document.querySelector("#challenge-form, #challenge-running, .cf-turnstile, #cf-wrapper, iframe[src*='challenges.cloudflare.com'], .g-recaptcha, .h-captcha");
  // RYM's own "no such page" (a genre or chart it doesn't have), told apart from a check that shows no genre at all
  const isMissing = () => /not found|\b404\b|doesn.t exist|does not exist|no such/i.test(document.title + " " + (document.body ? document.body.innerText.slice(0, 1500) : ""));
  // RYM's own page (its header), whatever is on it: never a check
  const isRym = () => !!document.querySelector(".header_inner, .header_links, #page_genre, #page_charts_section_charts, #page_charts");
  const isGenre = () => !isCheck() && document.readyState === "complete" && (/music genre|albums of all time/i.test(document.title) || !!document.querySelector(".page_genre_description, #page_genre_section_charts, #page_charts_section_charts, li[id^='component_discography_item_'], #page_genre"));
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
    const check = () => {
      if (!told) { told = true; chrome.runtime.sendMessage({ type: "check" }, () => void chrome.runtime.lastError); }
      say("Every Noise is waiting for this page. Pass RYM's check and it will take it from here.");
    };
    const look = () => {
      if (sent) return;
      if (isCheck()) return check();
      if (!isGenre()) { // loaded, but no genre on it after a few seconds: RYM's "not found" is sent back; anything else
        if (document.readyState !== "complete") return; // is taken as a check, and the page waits for the person
        if (!odd) odd = Date.now();
        if (Date.now() - odd < 8000) return;
        if (!isMissing() && !isRym()) return check();
      }
      sent = true; clearInterval(timer);
      const q = s => Array.prototype.map.call(document.querySelectorAll(s), e => e.outerHTML).join("");
      const body = document.createElement("div"); body.id = "en-body"; body.textContent = isGenre() ? "" : (document.body ? document.body.innerText : "").slice(0, 600); // what an error page says
      const html = "<title>" + document.title.replace(/</g, "") + "</title>" + q(".page_genre_description") + q("#page_genre_section_charts") + q("#page_genre_section_hierarchy") + q("li[id^='component_discography_item_']") + q("#page_charts_section_charts") + body.outerHTML;
      say("Sent to Every Noise.");
      chrome.runtime.sendMessage({ type: "page", url: location.href, html, genre: isGenre() || isRym() }); // genre: RYM's genre or chart page, even one with little on it
    };
    const timer = setInterval(look, 1000);
    look();
  });
})();
