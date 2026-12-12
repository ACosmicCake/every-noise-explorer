package com.everynoise.jelly;

import android.content.Context;
import android.view.View;
import android.webkit.WebView;

/**
 * The page's WebView. While YouTube has the sound, the page counts as in sight even when another app is in front:
 * Chromium otherwise marks a WebView hidden as soon as its window is, and stops its video and timers. MainActivity
 * already keeps YouTube's own frames visible; this keeps the page that holds them running too, so the song goes on
 * in the background. When YouTube has nothing playing, the WebView behaves as usual.
 */
class KeepAliveWebView extends WebView {
    private volatile boolean keepAlive;

    KeepAliveWebView(Context c) { super(c); }

    /** YouTube is the one playing (or paused): keep the page running while it is out of sight. */
    void keepAlive(boolean on) {
        if (keepAlive == on) return;
        keepAlive = on;
        if (on) { onResume(); resumeTimers(); } // turn back on what the hidden window paused
        // The window may already have come or gone while the rule was the other way round: say it again, by the new rule
        int v = keepAlive ? VISIBLE : getWindowVisibility();
        onWindowVisibilityChanged(v);
        onVisibilityChanged(this, v);
        onVisibilityAggregated(keepAlive || isShown());
    }

    @Override
    protected void onWindowVisibilityChanged(int visibility) {
        super.onWindowVisibilityChanged(keepAlive && visibility != VISIBLE ? VISIBLE : visibility);
    }

    @Override
    protected void onVisibilityChanged(View changed, int visibility) {
        super.onVisibilityChanged(changed, keepAlive && visibility != VISIBLE ? VISIBLE : visibility);
    }

    @Override
    public void onVisibilityAggregated(boolean visible) {
        super.onVisibilityAggregated(keepAlive || visible);
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(keepAlive || focus);
    }

    @Override
    public void onPause() {
        if (!keepAlive) super.onPause();
    }
}
