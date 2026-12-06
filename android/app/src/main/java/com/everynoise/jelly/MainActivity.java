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
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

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

    private WebView web;
    private SharedPreferences prefs;
    private final Handler main = new Handler(Looper.getMainLooper());
    private String spotifyBack; // a sign-in that came back before the page was ready

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = getSharedPreferences("everynoise", MODE_PRIVATE);
        web = new WebView(this);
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
            public void onPageFinished(WebView v, String url) {
                if (spotifyBack != null) { tellSpotify(spotifyBack); spotifyBack = null; }
            }
        });
        setContentView(web);
        Uri in = getIntent() == null ? null : getIntent().getData();
        if (isSpotifyReturn(in)) spotifyBack = in.getQuery();
        web.loadUrl("https://" + HOST + "/index.html");
        PlayerService.listener = this;
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1); // for the controls on the lock screen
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

    /** From the player: "playing", "state", "advanced", "ended", "error", "next", "prev" or "stuck"; from here: "shown", "hidden". */
    @Override
    public void event(String ev) {
        main.post(() -> { if (web != null) web.evaluateJavascript("window.fromNative && fromNative('" + ev + "')", null); });
    }

    @Override
    public void onBackPressed() { // the page closes what is open first; then the app goes to the background and keeps playing
        web.evaluateJavascript("window.goBack ? goBack() : false", v -> { if (!"true".equals(v)) moveTaskToBack(true); });
    }

    @Override
    protected void onResume() {
        super.onResume();
        PlayerService.listener = this;
        event("shown");
    }

    @Override
    protected void onPause() { // YouTube's player plays only while it can be seen
        event("hidden");
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (PlayerService.listener == this) PlayerService.listener = null;
        if (isFinishing()) stopService(new Intent(this, PlayerService.class));
        web.destroy();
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
                startForegroundService(i);
            });
        }

        @JavascriptInterface
        public void queue(String url, String title, String artist, String genre) {
            main.post(() -> { if (PlayerService.me != null) PlayerService.me.queue(url, title, artist, genre); });
        }

        @JavascriptInterface
        public void toggle() { main.post(() -> { if (PlayerService.me != null) PlayerService.me.toggle(); }); }

        @JavascriptInterface
        public void pause() { main.post(() -> { if (PlayerService.me != null) PlayerService.me.pause(); }); }

        @JavascriptInterface
        public void stop() { main.post(() -> { if (PlayerService.me != null) PlayerService.me.stopPlaying(); }); }

        @JavascriptInterface
        public void seek(int ms) { main.post(() -> { if (PlayerService.me != null) PlayerService.me.seek(ms); }); }

        @JavascriptInterface
        public boolean isPlaying() { return PlayerService.me != null && PlayerService.me.playing; }

        @JavascriptInterface
        public int position() { return PlayerService.me == null ? 0 : PlayerService.me.position(); }

        @JavascriptInterface
        public int duration() { return PlayerService.me == null ? 0 : PlayerService.me.duration(); }

        @JavascriptInterface
        public void openUrl(String url) { main.post(() -> open(Uri.parse(url))); }

        @JavascriptInterface
        public String model() { return (Build.MANUFACTURER + " " + Build.MODEL).trim(); } // to tell this phone from the other Spotify devices

        @JavascriptInterface
        public String version() { try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return ""; } }

        @JavascriptInterface
        public String load(String key) { return prefs.getString(key, null); }

        @JavascriptInterface
        public void save(String key, String value) { prefs.edit().putString(key, value).apply(); }
    }
}
