package com.everynoise.jelly;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.IBinder;
import android.view.View;
import android.widget.RemoteViews;

/**
 * Keeps the app running while the Spotify app plays what it started. Android otherwise puts an app that is out of sight
 * to sleep after a while, and the page no longer sees which song is on, or picks the next one. Its notification shows
 * the song with this app's own back, play/pause and next: Spotify's Next only knows the songs it was handed, while this
 * one goes on the way the app would. It has no media session, so headphone buttons stay with Spotify.
 */
public class FollowService extends Service {
    private static final String CHANNEL = "spotify", OLD = "following";
    private static final int NOTE = 2;

    private static FollowService me;
    private static String title = "", artist = "", color = "";
    private static boolean on = true;
    private static int kept = -1;

    /** From the page: what Spotify plays now. */
    static void now(String t, String a, boolean playing, int k, String c) {
        title = t == null ? "" : t; artist = a == null ? "" : a; on = playing; kept = k; color = c == null ? "" : c;
        if (me != null) me.show();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        me = this;
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.deleteNotificationChannel(OLD); // it was hidden at the bottom of the list, and a channel can't be raised
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Playing in Spotify", NotificationManager.IMPORTANCE_LOW);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        String a = i == null ? null : i.getAction();
        if (a != null) {
            PlayerService.Listener l = PlayerService.listener;
            if (l == null) { stopSelf(); return START_NOT_STICKY; } // the page is gone: nobody to answer
            if (a.equals("sp-play") || a.equals("sp-pause")) on = a.equals("sp-play"); // shown at once; the page then says how it really is
            l.event(a);
        }
        show();
        return START_NOT_STICKY;
    }

    private PendingIntent press(String what) { return PendingIntent.getService(this, 1, new Intent(this, FollowService.class).setAction(what), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT); }

    private void show() {
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        String name = title.isEmpty() ? "Following Spotify" : title;
        RemoteViews v = new RemoteViews(getPackageName(), R.layout.note_spotify); // its own row of buttons, there without opening the notification out
        v.setTextViewText(R.id.note_title, name);
        v.setTextViewText(R.id.note_artist, artist.isEmpty() ? "" : artist + " · Spotify");
        for (int b : new int[]{R.id.note_prev, R.id.note_toggle, R.id.note_next}) v.setViewVisibility(b, title.isEmpty() ? View.GONE : View.VISIBLE); // no song: something else plays, with its own buttons
        v.setImageViewResource(R.id.note_toggle, on ? R.drawable.ic_pause : R.drawable.ic_play);
        v.setContentDescription(R.id.note_toggle, on ? "Pause" : "Play");
        v.setOnClickPendingIntent(R.id.note_prev, press("sp-prev"));
        v.setOnClickPendingIntent(R.id.note_toggle, press(on ? "sp-pause" : "sp-play"));
        v.setOnClickPendingIntent(R.id.note_next, press("sp-next"));
        Notification.Builder b = new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_note)
                .setContentTitle(name).setContentText(artist)
                .setContentIntent(open).setOngoing(true).setShowWhen(false).setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCustomContentView(v).setStyle(new Notification.DecoratedCustomViewStyle());
        try { if (!color.isEmpty()) b.setColor(Color.parseColor(color)); } catch (IllegalArgumentException e) { /* the usual one */ }
        if (kept >= 0) b.addAction(new Notification.Action.Builder(Icon.createWithResource(this, kept == 1 ? R.drawable.ic_heart_on : R.drawable.ic_heart), kept == 1 ? "Take it out of your Library" : "Keep it in your Library", press(PlayerService.KEEP)).build());
        Notification n = b.build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(NOTE, n);
        } catch (RuntimeException e) { // not allowed just now: the page catches up when it is opened
            stopSelf();
        }
    }

    @Override
    public void onTaskRemoved(Intent root) { stopSelf(); }

    @Override
    public void onDestroy() {
        if (me == this) me = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent i) { return null; }
}
