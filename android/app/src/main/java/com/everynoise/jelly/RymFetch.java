package com.everynoise.jelly;

import android.app.Activity;
import android.app.Dialog;
import android.graphics.Color;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * RYM mode's "Fetch from RYM" and "Check for updates": opens one genre's page (or its chart) on rateyourmusic.com in a browser of its own, as a person would,
 * and hands the page's HTML to rym.js, which reads the description and albums. One genre at a time, one visit every
 * 30 seconds. Hidden at first; if RYM shows its check for automated browsing and it doesn't clear by itself, the page
 * can ask again with show = true, and the same page opens on screen for the person to pass the check. Cookies are the
 * app's own (shared by every WebView here), so a passed check carries over to the next fetch.
 */
class RymFetch {
    interface Answer { void send(String slug, JSONObject result); }

    private static final long GAP = 30_000, HIDDEN_WAIT = 25_000, SHOWN_WAIT = 180_000, POLL = 1_500;
    private static final String LOOK = "(function(){var t=document.title||'';"
            + "if(/just a moment|attention required|verify you are human/i.test(t)||document.querySelector('#challenge-form,#challenge-running,.cf-turnstile'))return 'challenge';"
            + "if(document.readyState!=='complete'||!document.body)return 'loading';"
            + "return document.documentElement.outerHTML;})()";

    private final Activity act;
    private final Answer answer;
    private final Handler main = new Handler(Looper.getMainLooper());
    private WebView view;
    private Dialog dialog;
    private String slug;
    private long started, last;
    private int status;
    private boolean shown, sawChallenge;

    RymFetch(Activity act, Answer answer) { this.act = act; this.answer = answer; }

    /** On the main thread. The genre's page. */
    void start(String s, boolean show) { start(s, show, null); }

    /** On the main thread. chart: null for the genre's page, else its chart of top albums, at chart (the part after g:,
     *  as the genre page links to it) or, when "", at the genre's own name (RYM writes its dashes as %2d there). */
    void start(String s, boolean show, String chart) {
        if (s == null || !s.matches("[\\p{L}\\p{N}][\\p{L}\\p{N}-]{0,99}")) { reply(s, err("Not a RYM genre.")); return; }
        if (chart != null && !chart.isEmpty() && !chart.matches("[\\p{L}\\p{N}%._-]{1,200}")) { reply(s, err("Not a RYM chart.")); return; }
        if (view != null) { reply(s, err("Already fetching a genre. One at a time.")); return; }
        long wait = last + GAP - System.currentTimeMillis();
        if (wait > 0 && !show) { reply(s, err("Wait " + (wait / 1000 + 1) + " seconds: one genre every 30 seconds.")); return; }
        slug = s; shown = show; status = 0; sawChallenge = false;
        started = last = System.currentTimeMillis();
        CookieManager.getInstance().setAcceptCookie(true);
        view = new WebView(act);
        WebSettings ws = view.getSettings();
        ws.setJavaScriptEnabled(true); // RYM's page and its check need it
        ws.setDomStorageEnabled(true);
        ws.setAllowFileAccess(false);
        ws.setUserAgentString(ws.getUserAgentString().replace("; wv", "")); // as the phone's Chrome would ask
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, true);
        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                String h = r.getUrl().getHost();
                return h == null || !(h.endsWith("rateyourmusic.com") || h.endsWith("cloudflare.com")); // stays on RYM and its check
            }

            @Override
            public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) { // without this the app goes with it
                main.post(() -> finish(err("RYM's page stopped. Try again.")));
                return true;
            }

            @Override
            public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) {
                if (r.isForMainFrame()) status = e.getStatusCode();
            }
        });
        if (show) showOnScreen();
        view.loadUrl(chart == null ? "https://rateyourmusic.com/genre/" + Uri.encode(slug) + "/"
                : "https://rateyourmusic.com/charts/top/album/all-time/g:" + (chart.isEmpty() ? Uri.encode(slug).replace("-", "%2d") : chart) + "/");
        main.postDelayed(this::look, POLL * 2);
    }

    private void showOnScreen() {
        dialog = new Dialog(act, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
        LinearLayout box = new LinearLayout(act);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackgroundColor(Color.rgb(13, 13, 16));
        LinearLayout bar = new LinearLayout(act);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(24, 12, 12, 12);
        TextView say = new TextView(act);
        say.setText("RYM: pass its check, and the page closes by itself");
        say.setTextColor(Color.WHITE);
        bar.addView(say, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        Button stop = new Button(act);
        stop.setText("Cancel");
        stop.setOnClickListener(b -> finish(err("Cancelled. Nothing was changed.")));
        bar.addView(stop);
        box.addView(bar);
        box.addView(view, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        dialog.setContentView(box);
        dialog.setOnCancelListener(d -> finish(err("Cancelled. Nothing was changed.")));
        dialog.show();
    }

    private void look() {
        if (view == null) return;
        view.evaluateJavascript(LOOK, v -> {
            if (view == null) return;
            String got;
            try { got = new JSONArray("[" + v + "]").optString(0, ""); } catch (Exception e) { got = ""; }
            long spent = System.currentTimeMillis() - started;
            if ("challenge".equals(got)) sawChallenge = true;
            if (got.length() > 200 && !"challenge".equals(got)) { // the page
                JSONObject r = new JSONObject();
                try { r.put("status", status == 0 ? 200 : status); if (status == 0 || status == 200) r.put("html", got); r.put("url", view.getUrl()); } catch (Exception ignored) {}
                finish(r);
            } else if (spent > (shown ? SHOWN_WAIT : HIDDEN_WAIT)) {
                JSONObject r = new JSONObject();
                try {
                    if (sawChallenge) { r.put("blocked", true); r.put("canShow", !shown); }
                    else r.put("error", "RYM's page didn't finish loading.");
                    if (status != 0) r.put("status", status);
                } catch (Exception ignored) {}
                finish(r);
            } else main.postDelayed(this::look, POLL);
        });
    }

    private void finish(JSONObject r) {
        if (view == null) return;
        String s = slug;
        main.removeCallbacksAndMessages(null);
        if (dialog != null) { dialog.setOnCancelListener(null); dialog.dismiss(); dialog = null; }
        view.stopLoading();
        view.destroy();
        view = null;
        last = System.currentTimeMillis();
        reply(s, r);
    }

    private void reply(String s, JSONObject r) { answer.send(s == null ? "" : s, r); }

    private static JSONObject err(String m) {
        JSONObject r = new JSONObject();
        try { r.put("error", m); } catch (Exception ignored) {}
        return r;
    }

    void destroy() { if (view != null) finish(err("The app closed.")); }
}
