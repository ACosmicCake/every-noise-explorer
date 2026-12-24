package com.everynoise.jelly;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

/** Opens Spotify and closes at once, without showing anything. Android lets an app that just started or finished a screen
 *  of its own start another for ten seconds, and so lets MainActivity.wakeSpotify come back here; opening Spotify from
 *  MainActivity itself doesn't count, and the way back was refused. */
public class WakeActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("spotify:")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
        catch (Exception e) { /* no Spotify app: the page says so after its wait */ }
        finish();
    }
}
