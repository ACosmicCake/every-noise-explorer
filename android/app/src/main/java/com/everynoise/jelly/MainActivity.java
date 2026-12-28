package com.everynoise.jelly;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * The one screen: the page in assets/, served at https://appassets.androidplatform.net/ (an https address, so YouTube's
 * player and the Spotify and YouTube sign-ups accept it), with the native player behind window.Android.
 * Spotify's sign-in happens in the browser and comes back here through everynoise://spotify.
 */
public class MainActivity extends Activity implements PlayerService.Listener {
    static final String HOST = "appassets.androidplatform.net";
    private static final Map<String, String> TYPES = new HashMap<>();
    static {
        TYPES.put("html", "text/html"); TYPES.put("js", "text/javascript"); TYPES.put("css", "text/css");
        TYPES.put("svg", "image/svg+xml"); TYPES.put("png", "image/png"); TYPES.put("json", "application/json");
    }

    private KeepAliveWebView web;
    private SharedPreferences prefs;
    private final Handler main = new Handler(Looper.getMainLooper());
    private String spotifyBack; // a sign-in that came back before the page was ready
    private RymFetch rym; // RYM mode's Fetch from RYM: one genre's page, opened in a browser of its own
    /** In YouTube's frames only: the page counts as in sight, so the player doesn't stop when the screen goes off. */
    private static final String YT_AWAKE = "(function(){try{var d=Document.prototype,o=function(k,v){Object.defineProperty(d,k,{get:function(){return v},configurable:true})};o('hidden',false);o('webkitHidden',false);o('visibilityState','visible');o('webkitVisibilityState','visible');var stop=function(e){e.stopImmediatePropagation()};['visibilitychange','webkitvisibilitychange','freeze'].forEach(function(t){window.addEventListener(t,stop,true);document.addEventListener(t,stop,true)})}catch(e){}})();";

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = getSharedPreferences("everynoise", MODE_PRIVATE);
        rym = new RymFetch(this, (slug, r) -> { if (web != null) web.evaluateJavascript("window.rymFetched && rymFetched(" + JSONObject.quote(slug) + "," + r + ")", null); });
        Uri in = getIntent() == null ? null : getIntent().getData();
        if (isSpotifyReturn(in)) spotifyBack = in.getQuery();
        freshPage();
        PlayerService.listener = this;
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1); // for the controls on the lock screen
    }

    private boolean youTube, following, asked; // what the page has to stay awake for
    private void keepPage() { if (web != null) web.keepAlive(youTube || following || asked); }

    private PowerManager.WakeLock awake;
    private final Runnable answered = () -> { asked = false; keepPage(); };
    /** The page has to find the next song, or answer a button on the lock screen: awake for as long as that takes. */
    private void askPage() {
        if (awake == null) { awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "EveryNoise:next"); awake.setReferenceCounted(false); }
        awake.acquire(20000);
        asked = true; keepPage();
        main.removeCallbacks(answered);
        main.postDelayed(answered, 20000);
    }

    /** Starts a player's service. From the background Android can refuse one in the foreground: then a plain one, which
     *  it may allow while the app still counts as in use. */
    private void startPlayer(Intent i) {
        try { startForegroundService(i); }
        catch (RuntimeException e) { try { startService(i); } catch (RuntimeException x) { /* not allowed: the next press starts it */ } }
    }

    /** The page, made new: at the start, and again if Android stopped it. */
    private void freshPage() {
        if (isFinishing() || isDestroyed()) return;
        final WebView old = web;
        youTube = following = false; if (PlayerService.me != null) PlayerService.me.follow(false, 30000); // the new page asks again, once it is there
        if (old != null && PlayerService.me != null) PlayerService.me.endExternal(); // YouTube played in the old page, and stopped with it
        web = new KeepAliveWebView(this);
        web.setBackgroundColor(0xFF0D0D10);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setTextZoom(100); // the layout is made for this screen; the page sets its own sizes
        s.setUseWideViewPort(true); // the page's set width fills the screen, whatever density the phone reports
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);
        s.setMediaPlaybackRequiresUserGesture(false); // YouTube's player starts when a song is chosen
        s.setAllowFileAccess(false);
        web.addJavascriptInterface(new Bridge(), "Android");
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) { // YouTube's player goes on with the screen off
            Set<String> yt = new HashSet<>();
            for (String h : new String[]{"https://www.youtube.com", "https://youtube.com", "https://m.youtube.com", "https://www.youtube-nocookie.com"}) yt.add(h);
            WebViewCompat.addDocumentStartJavaScript(web, YT_AWAKE, yt);
        }
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!"https".equals(u.getScheme()) || !HOST.equals(u.getHost())) return null;
                String path = u.getPath() == null || u.getPath().equals("/") ? "index.html" : u.getPath().substring(1);
                String ext = path.substring(path.lastIndexOf('.') + 1);
                try {
                    InputStream in = getAssets().open(path);
                    String type = TYPES.containsKey(ext) ? TYPES.get(ext) : "application/octet-stream";
                    return new WebResourceResponse(type, "utf-8", in);
                } catch (IOException e) {
                    WebResourceResponse none = new WebResourceResponse("text/plain", "utf-8", null);
                    none.setStatusCodeAndReasonPhrase(404, "Not found");
                    return none;
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!r.isForMainFrame() || HOST.equals(u.getHost())) return false;
                open(u); // other links open in the browser, or the app they belong to
                return true;
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                // Android stopped the page (most often to free memory). Without this the whole app is killed with it:
                // start a fresh page instead, and what plays in the background goes on
                if (v == web) main.post(MainActivity.this::freshPage);
                return true;
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                if (spotifyBack != null) { tellSpotify(spotifyBack); spotifyBack = null; }
            }
        });
        setContentView(web);
        if (old != null) { try { old.destroy(); } catch (RuntimeException e) { /* already gone */ } }
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private static boolean isSpotifyReturn(Uri u) { return u != null && "everynoise".equals(u.getScheme()) && "spotify".equals(u.getHost()); }

    @Override
    protected void onNewIntent(Intent i) { // back from Spotify's sign-in in the browser
        super.onNewIntent(i);
        Uri u = i.getData();
        if (isSpotifyReturn(u)) tellSpotify(u.getQuery());
    }

    private void tellSpotify(String query) {
        if (web != null) web.evaluateJavascript("window.spotifyBack && spotifyBack(" + JSONObject.quote(query == null ? "" : query) + ")", null);
    }

    private void open(Uri u) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
        catch (ActivityNotFoundException e) { /* nothing on the phone opens it */ }
    }

    /** From the player: "playing", "state", "advanced", "ended", "error", "next", "prev", "keep", "ext-..." or "stuck"; from the
     *  one that follows Spotify: "sp-..."; from here: "shown", "hidden". "idle" is for this screen: paused for so long that the player stopped. */
    @Override
    public void event(String ev) {
        main.post(() -> {
            if (ev.equals("idle")) { youTube = false; keepPage(); return; } // the page may sleep again
            if (!ev.equals("shown") && !ev.equals("hidden") && !ev.equals("state") && !ev.equals("playing")) askPage();
            if (web != null) web.evaluateJavascript("window.fromNative && fromNative('" + ev + "')", null);
        });
    }

    @Override
    public void onBackPressed() { // the page closes what is open first; then the app goes to the background and keeps playing
        if (web == null) { moveTaskToBack(true); return; }
        web.evaluateJavascript("window.goBack ? goBack() : false", v -> { if (!"true".equals(v)) moveTaskToBack(true); });
    }

    @Override
    protected void onResume() {
        super.onResume();
        PlayerService.listener = this;
        event("shown");
    }

    @Override
    protected void onPause() { // the page is told; what plays goes on
        event("hidden");
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (PlayerService.listener == this) PlayerService.listener = null;
        if (isFinishing()) stopService(new Intent(this, PlayerService.class));
        else if (PlayerService.me != null) { PlayerService.me.follow(false); PlayerService.me.endExternal(); } // YouTube stops with the page, and nobody follows Spotify
        main.removeCallbacksAndMessages(null);
        rym.destroy();
        if (web != null) web.destroy();
        web = null;
        super.onDestroy();
    }

    /** What the page can call, as window.Android. Runs on a background thread, so playback moves to the main one. */
    private class Bridge {
        @JavascriptInterface
        public void play(String url, String title, String artist, String genre) {
            main.post(() -> {
                PlayerService p = PlayerService.me;
                if (p != null) { p.play(url, title, artist, genre); return; }
                Intent i = new Intent(MainActivity.this, PlayerService.class).setAction(PlayerService.PLAY)
                        .putExtra("url", url).putExtra("title", title).putExtra("artist", artist).putExtra("genre", genre);
                startPlayer(i);
            });
        }

        @JavascriptInterface
        public void ytNow(String title, String artist, String genre, boolean on) { // YouTube in the page has the sound
            main.post(() -> {
                PlayerService p = PlayerService.me;
                if (p != null) p.external(title, artist, genre, on);
                else if (on) startPlayer(new Intent(MainActivity.this, PlayerService.class).setAction(PlayerService.EXT)
                        .putExtra("title", title).putExtra("artist", artist).putExtra("genre", genre).putExtra("on", true));
                youTube = on || p != null; keepPage(); // YouTube goes on when the app is behind another app
            });
        }

        @JavascriptInterface
        public void ytAt(int ms, int length, boolean running) { main.post(() -> { if (PlayerService.me != null) PlayerService.me.extTime(ms, length, running); }); }

        /** The colour ("#rrggbb" or "") of what plays, and whether it is in the Library (1, 0, or -1 when it can't be). */
        @JavascriptInterface
        public void look(String color, int kept) { main.post(() -> PlayerService.look(color, kept)); }

        /** What Spotify plays, for the notification with this app's own buttons. */
        @JavascriptInterface
        public void followNow(String title, String artist, boolean on, int kept, String color) {
            main.post(() -> PlayerService.followNow(title, artist, on, kept, color));
        }

        /** Spotify plays, and the page follows it: keep the page awake while another app is in front or the screen is off. */
        @JavascriptInterface
        public void follow(boolean on) {
            main.post(() -> {
                following = on; keepPage();
                if (PlayerService.me != null) PlayerService.me.follow(on);
                else if (on) startPlayer(new Intent(MainActivity.this, PlayerService.class).setAction(PlayerService.FOLLOW));
            });
        }

        @JavascriptInterface
        public void ytEnd() {
            main.post(() -> {
                youTube = false; keepPage();
                if (PlayerService.me != null) PlayerService.me.endExternal();
            });
        }

        @JavascriptInterface
        public void queue(String url, String title, String artist, String genre) {
            main.post(() -> { if (PlayerService.me != null) PlayerService.me.queue(url, title, artist, genre); });
        }

        @JavascriptInterface
        public void toggle() {
            main.post(() -> {
                if (PlayerService.me != null) { PlayerService.me.toggle(); return; }
                Intent i = PlayerService.again(MainActivity.this); // paused so long ago that the service stopped
                if (i != null) startPlayer(i);
            });
        }

        @JavascriptInterface
        public void pause() { main.post(() -> { if (PlayerService.me != null) PlayerService.me.pause(); }); }

        @JavascriptInterface
        public void stop() { main.post(() -> { if (PlayerService.me != null) PlayerService.me.stopPlaying(); }); }

        @JavascriptInterface
        public void seek(int ms) { main.post(() -> { if (PlayerService.me != null) PlayerService.me.seek(ms); }); }

        @JavascriptInterface
        public boolean isPlaying() { PlayerService p = PlayerService.me; return p != null && p.isOn() && !p.ext; } // our own songs only, not YouTube

        @JavascriptInterface
        public boolean holds() { PlayerService p = PlayerService.me; return p != null && p.holds(); }

        @JavascriptInterface
        public String nowTitle() { PlayerService p = PlayerService.me; return p == null ? "" : p.title(); } // for a page made new while a song plays

        @JavascriptInterface
        public int position() { return PlayerService.me == null ? 0 : PlayerService.me.position(); }

        @JavascriptInterface
        public int duration() { return PlayerService.me == null ? 0 : PlayerService.me.duration(); }

        @JavascriptInterface
        public void openUrl(String url) { main.post(() -> open(Uri.parse(url))); }

        /** Android's Google sign-in; its answer goes to the page's googleBack(token, why). */
        @JavascriptInterface
        public void googleSignIn(String webClientId) {
            main.post(() -> {
                GoogleSignIn.Done back = (token, why) -> { if (web != null) web.evaluateJavascript("window.googleBack && googleBack(" + JSONObject.quote(token) + "," + JSONObject.quote(why) + ")", null); };
                try { GoogleSignIn.start(MainActivity.this, webClientId, back); } catch (RuntimeException e) { back.done("", "Google's sign-in didn't open: " + e.getMessage()); }
            });
        }

        /** Spotify isn't running: open it so it shows up in Spotify Connect, then come back here after a moment.
         *  Through WakeActivity, or Android refuses the way back. */
        @JavascriptInterface
        public void wakeSpotify() {
            main.post(() -> startActivity(new Intent(MainActivity.this, WakeActivity.class)));
            main.postDelayed(() -> {
                try { startActivity(new Intent(MainActivity.this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_NEW_TASK)); }
                catch (Exception e) { /* left in Spotify */ }
            }, 3000);
        }

        @JavascriptInterface
        public String model() { return (Build.MANUFACTURER + " " + Build.MODEL).trim(); } // to tell this phone from the other Spotify devices

        @JavascriptInterface
        public String version() { try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return ""; } }

        /** RYM mode: load one genre's page on rateyourmusic.com; the HTML comes back through window.rymFetched(slug, result).
         *  show: open it on screen, so the person can pass RYM's check for automated browsing. */
        @JavascriptInterface
        public void rymFetch(String slug, boolean show) { main.post(() -> rym.start(slug, show)); }

        /** RYM mode's Check for updates: the genre's chart of top albums, the same way. g: the chart's own address
         *  (after g:) when the genre page links to one, else "". */
        @JavascriptInterface
        public void rymFetchChart(String slug, String g, boolean show) { main.post(() -> rym.start(slug, show, g == null ? "" : g)); }

        @JavascriptInterface
        public String load(String key) { return prefs.getString(key, null); }

        @JavascriptInterface
        public void save(String key, String value) { prefs.edit().putString(key, value).apply(); }
    }
}
