"use strict";
// Android's side of the app: a player that "plays" whatever it is given. on: what already plays when the page starts
const ANDROID = on => {
  const P = window.__player = { url: on ? "x" : "", title: on || "", playing: !!on, calls: [] }, say = ev => setTimeout(() => window.fromNative && fromNative(ev), 30), kv = {};
  window.Android = {
    googleSignIn() {},
    play(url, title) { P.calls.push("play " + title); Object.assign(P, { url, title, playing: true }); setTimeout(() => say("playing"), 60); },
    queue() {}, toggle() { P.playing = !P.playing; say("state"); }, pause() { P.playing = false; P.calls.push("pause"); say("state"); }, stop() { P.playing = false; }, seek() {},
    isPlaying: () => P.playing, holds: () => !!P.url && !P.yt, nowTitle: () => P.title, position: () => 1000, duration: () => 30000, openUrl() {}, wakeSpotify() {}, model: () => "Test Phone", version: () => "test",
    ytNow(t, a, g, on) { P.yt = { t, a, on }; P.calls.push(`yt ${on ? "on" : "off"} ${t}`); }, ytEnd() { P.yt = null; }, ytAt(ms, length, runs) { P.at = { ms, length, runs }; },
    look(color, kept) { P.look = { color, kept }; }, follow(on) { P.following = on; }, followNow(title, artist, on, kept) { P.sp = { title, artist, on, kept }; P.calls.push(`sp ${on ? "on" : "off"} ${title}`); }, load: k => kv[k] || null, save: (k, v) => { kv[k] = v; }, rymFetch() {}, rymFetchChart() {},
  };
};
module.exports = ANDROID;
