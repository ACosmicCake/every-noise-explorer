package com.everynoise.jelly;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/**
 * Keeps the app running while the Spotify app plays what it started. Android otherwise puts an app that is out of sight
 * to sleep after a while, and the page no longer sees which song is on, or picks the next one. Spotify has its own
 * controls on the lock screen, so this shows only a quiet notification.
 */
public class FollowService extends Service {
    private static final String CHANNEL = "following";
    private static final int NOTE = 2;

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Following Spotify", NotificationManager.IMPORTANCE_MIN);
        ch.setShowBadge(false);
        getSystemService(NotificationManager.class).createNotificationChannel(ch);
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_note).setContentTitle("Following Spotify").setContentIntent(open).setOngoing(true).build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(NOTE, n);
        } catch (RuntimeException e) { // not allowed just now: the page catches up when it is opened
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent root) { stopSelf(); }

    @Override
    public IBinder onBind(Intent i) { return null; }
}
