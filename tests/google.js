"use strict";
/* Google's side of the sync, faked for the checks: Firebase's sign-in and the record its database keeps for one person,
   with the rule that a write must follow the version it was read at (firebase/database.rules.json). */
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const google = async (ctx, start = null, hook = {}) => { // start: { rev, at, doc }; hook.before: a record another device writes just before the next write; hook.out: Google signed the person out
  const G = { rec: start, writes: 0, asked: [] }, json = (r, status, x) => r.fulfill({ status, headers: CORS, contentType: "application/json", body: JSON.stringify(x) });
  await ctx.route(/^https:\/\/www\.gstatic\.com\/firebasejs\//, r => r.fulfill({ status: 200, headers: CORS, contentType: "text/javascript", body: /firebase-app/.test(r.request().url()) ? "export const initializeApp = o => o;"
    : `export const inMemoryPersistence = {}, browserPopupRedirectResolver = {}; export const initializeAuth = () => ({}); export class GoogleAuthProvider { setCustomParameters() {} }
       export const signInWithPopup = async () => { if (window.closeGoogle) throw { code: "auth/popup-closed-by-user" }; return { user: { uid: "pan", email: "pan@example.com", displayName: "Pan", refreshToken: "r1" } }; };` }));
  await ctx.route(/^https:\/\/securetoken\.googleapis\.com\//, r => hook.out ? json(r, 400, { error: { message: "TOKEN_EXPIRED" } }) : json(r, 200, { id_token: "pass", refresh_token: "r2", expires_in: "3600", user_id: "pan" }));
  await ctx.route(/^https:\/\/identitytoolkit\.googleapis\.com\//, r => { G.asked.push(r.request().postData()); return json(r, 200, { localId: "pan", email: "pan@example.com", displayName: "Pan", refreshToken: "r1", idToken: "pass", expiresIn: "3600" }); });
  await ctx.route(/^https:\/\/[^/]+\.(firebasedatabase\.app|firebaseio\.com)\/users\//, r => {
    const q = r.request(), u = new URL(q.url()); if (u.searchParams.get("auth") !== "pass" || !u.pathname.startsWith("/users/pan")) return json(r, 401, { error: "Permission denied" });
    if (q.method() === "GET") return json(r, 200, u.pathname.endsWith("/rev.json") ? G.rec && G.rec.rev : G.rec);
    if (q.method() === "DELETE") { G.rec = null; return json(r, 200, null); }
    if (hook.before) { G.rec = hook.before; hook.before = null; }
    const x = JSON.parse(q.postData()); if (x.rev !== (G.rec ? G.rec.rev + 1 : 1)) return json(r, 401, { error: "Permission denied" });
    G.rec = x; G.writes++; return json(r, 200, x);
  });
  G.doc = () => JSON.parse(G.rec.doc);
  return G;
};
google.record = (rev, d) => ({ rev, at: 1, doc: JSON.stringify({ v: 1, genres: [], songs: [], sounds: [], rym: [], rymAdded: [], pages: [], ytIds: [], settings: {}, ...d }) });
google.ME = JSON.stringify({ uid: "pan", email: "pan@example.com", name: "Pan", refresh: "r1" });
module.exports = google;
