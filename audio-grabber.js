"use strict";
// The locally installed Audio Grabber extension bridges these events to its native yt-dlp helper.
window.AudioGrabber = (() => {
  let available = false, serial = 0;
  const pending = new Map();

  window.addEventListener("audio-grabber:ready", () => { available = true; });
  window.addEventListener("audio-grabber:status", e => {
    const d = e.detail, request = d && pending.get(d.requestId);
    if (!request) return;
    if (d.status === "running") {
      const pct = Math.floor((d.percent || 0) / 25);
      if (pct !== request.pct) {
        request.pct = pct;
        SpotifyLink.toast(d.percent ? `Downloading “${request.track}” from YouTube: ${Math.floor(d.percent)}%` : `Finding “${request.track}” by ${request.artist} on YouTube…`);
      }
    } else if (d.status === "done") {
      pending.delete(d.requestId);
      SpotifyLink.toast(`Downloaded “${request.track}” to Music\\Music Library.`);
    } else if (d.status === "error") {
      pending.delete(d.requestId);
      SpotifyLink.toast(d.error || `Couldn't download “${request.track}” from YouTube.`, true);
    }
  });
  window.dispatchEvent(new CustomEvent("audio-grabber:ping"));

  return {
    download(g) {
      if (!available) return false; // without the extension, the link opens YouTube search as before
      const requestId = `${Date.now()}-${++serial}`;
      pending.set(requestId, { artist: g.artist, track: g.track, pct: -1 });
      SpotifyLink.toast(`Finding “${g.track}” by ${g.artist} on YouTube…`);
      window.dispatchEvent(new CustomEvent("audio-grabber:download", {
        detail: { requestId, artist: String(g.artist), track: String(g.track) },
      }));
      return true;
    },
  };
})();
