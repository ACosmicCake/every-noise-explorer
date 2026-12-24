package com.everynoise.jelly;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/**
 * Plays one song at a time and keeps going with the screen off. Shows the song with play/pause and next
 * on the lock screen and in the notification, and answers headphone buttons. What plays next is decided by the page,
 * which hands over the following song in advance (queue): with the screen off the page runs slowly, so the service
 * moves on by itself and tells the page "advanced". Without a queued song it says "ended", "error" or "next".
 */
public class PlayerService extends Service implements AudioManager.OnAudioFocusChangeListener {
    interface Listener { void event(String ev); }

    static final String PLAY = "play", TOGGLE = "toggle", NEXT = "next", EXT = "ext";
    private static final String CHANNEL = "playing";
    private static final int NOTE = 1;

    static volatile PlayerService me;
    static volatile Listener listener;

    volatile boolean playing;
    private MediaPlayer mp;
    private boolean prepared, wanted, lostFocus, loading;
    private String title = "", artist = "", genre = "";
    private String[] queued; // url, title, artist, genre of the song after this one
    private int errors; // songs in a row that couldn't play
    private MediaSession session;
    private AudioManager audio;
    private AudioFocusRequest focus;
    volatile boolean ext; // YouTube, in the page, has the sound: the controls go to the page
    private PowerManager.WakeLock wake;
    private WifiManager.WifiLock wifi;
    private final BroadcastReceiver noisy = new BroadcastReceiver() { // headphones pulled out: pause
        @Override public void onReceive(Context c, Intent i) { if (playing) pause(); }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        me = this;
        audio = getSystemService(AudioManager.class);
        AudioAttributes attrs = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(attrs).setOnAudioFocusChangeListener(this).build();
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Playing", NotificationManager.IMPORTANCE_LOW);
        ch.setShowBadge(false);
        getSystemService(NotificationManager.class).createNotificationChannel(ch);
        session = new MediaSession(this, "EveryNoise");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { resume(); }
            @Override public void onPause() { pause(); }
            @Override public void onStop() { pause(); }
            @Override public void onSkipToNext() { advance("next"); }
            @Override public void onSkipToPrevious() { send("prev"); }
            @Override public void onSeekTo(long ms) { seek((int) ms); }
        });
        session.setActive(true);
        registerReceiver(noisy, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        String a = i == null ? null : i.getAction();
        if (PLAY.equals(a)) play(i.getStringExtra("url"), i.getStringExtra("title"), i.getStringExtra("artist"), i.getStringExtra("genre"));
        else if (EXT.equals(a)) external(i.getStringExtra("title"), i.getStringExtra("artist"), i.getStringExtra("genre"), i.getBooleanExtra("on", true));
        else if (TOGGLE.equals(a)) toggle();
        else if (NEXT.equals(a)) advance("next");
        if (!PLAY.equals(a) && !EXT.equals(a) && mp == null && !ext) stopSelf(); // nothing to show
        return START_NOT_STICKY;
    }

    /** YouTube's player in the page has the sound: show it on the lock screen, and keep the phone awake while it plays. */
    void external(String t, String ar, String g, boolean on) {
        if (!ext) { queued = null; release(); audio.abandonAudioFocusRequest(focus); } // the page's player has its own
        ext = true;
        title = t == null ? "" : t; artist = ar == null ? "" : ar; genre = g == null ? "" : g;
        playing = on; wanted = on;
        if (on) hold(); else letGo();
        update();
    }

    /** YouTube let go: the notification goes too, unless one of our own songs plays. */
    void endExternal() {
        if (!ext) return;
        ext = false; playing = false; wanted = false;
        letGo();
        if (mp == null) stopPlaying(); else update();
    }

    private void hold() {
        if (wake == null) { wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "EveryNoise:youtube"); wake.setReferenceCounted(false); }
        if (wifi == null) { wifi = ((WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "EveryNoise:youtube"); wifi.setReferenceCounted(false); }
        wake.acquire(4 * 60 * 60 * 1000L); // a long album at most; renewed each time the page says it plays
        wifi.acquire();
    }

    private void letGo() {
        if (wake != null && wake.isHeld()) wake.release();
        if (wifi != null && wifi.isHeld()) wifi.release();
    }

    void play(String url, String t, String ar, String g) {
        if (ext) { ext = false; letGo(); }
        title = t == null ? "" : t; artist = ar == null ? "" : ar; genre = g == null ? "" : g;
        release();
        mp = new MediaPlayer();
        mp.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
        mp.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);
        final MediaPlayer m = mp;
        mp.setOnPreparedListener(x -> { if (x != mp) return; prepared = true; loading = false; if (wanted) start(); });
        mp.setOnSeekCompleteListener(x -> { if (x == mp) update(); }); // the lock screen's bar moves once the jump is done, not back to where it was
        mp.setOnCompletionListener(x -> { if (x != mp) return; playing = false; errors = 0; advance("ended"); });
        mp.setOnErrorListener((x, what, extra) -> {
            if (x != mp) return true;
            playing = false; prepared = false; loading = false;
            if (++errors > 6) { errors = 0; wanted = false; update(); send("stuck"); } // probably no internet: stop trying
            else advance("error");
            return true;
        });
        wanted = true; loading = true;
        update(); // the notification has to be up straight away
        try {
            m.setDataSource(url);
            m.prepareAsync();
        } catch (Exception e) {
            loading = false;
            if (++errors > 6) { errors = 0; wanted = false; update(); send("stuck"); } else advance("error");
        }
    }

    void queue(String url, String t, String ar, String g) { queued = url == null ? null : new String[]{url, t, ar, g}; }

    /** On to the queued song straight away, or ask the page for one. */
    private void advance(String why) {
        String[] q = queued;
        queued = null;
        if (q == null) { update(); send(why); return; }
        play(q[0], q[1], q[2], q[3]);
        send("advanced");
    }

    void toggle() {
        if (ext) { send("ext-toggle"); return; }
        if (mp == null) return;
        if (!prepared) { wanted = !wanted; update(); send("state"); return; }
        if (playing) pause(); else resume();
    }

    private void start() {
        if (audio.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) { wanted = false; update(); send("state"); return; } // a call has the sound: paused, not loading for ever
        try { mp.start(); } catch (IllegalStateException e) { advance("error"); return; }
        playing = true; lostFocus = false; errors = 0;
        update();
        send("playing");
    }

    void resume() {
        if (ext) { send("ext-play"); return; }
        if (mp == null) return;
        wanted = true;
        if (prepared && !playing) start();
    }

    void pause() {
        if (ext) { send("ext-pause"); return; }
        wanted = false; lostFocus = false; // paused by hand during a call: it stays paused after
        if (mp != null && prepared && playing) { try { mp.pause(); } catch (IllegalStateException e) { /* released underneath */ } }
        playing = false;
        update();
        send("state");
    }

    void seek(int ms) {
        if (mp != null && prepared) { try { mp.seekTo(ms); } catch (Exception e) { /* not seekable */ } update(); }
    }

    /** Another player (Spotify or YouTube) takes over: let go of the song and the notification. */
    void stopPlaying() {
        if (ext) { ext = false; letGo(); }
        queued = null; wanted = false;
        release();
        audio.abandonAudioFocusRequest(focus);
        stopForeground(STOP_FOREGROUND_REMOVE);
        getSystemService(NotificationManager.class).cancel(NOTE);
        stopSelf();
    }

    /** Playing, or about to: the page shows Pause while a song loads, and a press then stops it. */
    boolean isOn() { return playing || loading && wanted; }

    String title() { return title; }
    int position() { try { return mp != null && prepared ? mp.getCurrentPosition() : 0; } catch (Exception e) { return 0; } }
    int duration() { try { return mp != null && prepared ? mp.getDuration() : 0; } catch (Exception e) { return 0; } }

    @Override
    public void onAudioFocusChange(int change) {
        if (mp == null) return;
        if (change == AudioManager.AUDIOFOCUS_LOSS) { pause(); audio.abandonAudioFocusRequest(focus); }
        else if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) { if (playing || wanted) { pause(); lostFocus = true; } } // also a song still loading
        else if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) { if (playing) mp.setVolume(.3f, .3f); }
        else if (change == AudioManager.AUDIOFOCUS_GAIN) { mp.setVolume(1f, 1f); if (lostFocus) resume(); }
    }

    private void send(String ev) {
        Listener l = listener;
        if (l != null) l.event(ev);
    }

    /** The lock screen, the notification and the media session follow what is playing. */
    private void update() {
        session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, genre)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, duration())
                .build());
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | (ext ? 0 : PlaybackState.ACTION_SEEK_TO))
                .setState(playing ? PlaybackState.STATE_PLAYING : wanted ? PlaybackState.STATE_BUFFERING : PlaybackState.STATE_PAUSED, position(), 1f)
                .build());

        int flags = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), flags);
        PendingIntent toggle = PendingIntent.getService(this, 1, new Intent(this, PlayerService.class).setAction(TOGGLE), flags);
        PendingIntent next = PendingIntent.getService(this, 2, new Intent(this, PlayerService.class).setAction(NEXT), flags);
        boolean on = playing || wanted;
        Notification n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_note)
                .setContentTitle(title)
                .setContentText(genre.isEmpty() ? artist : artist + " · " + genre)
                .setContentIntent(open)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOngoing(on)
                .addAction(new Notification.Action.Builder(Icon.createWithResource(this, on ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play), on ? "Pause" : "Play", toggle).build())
                .addAction(new Notification.Action.Builder(Icon.createWithResource(this, android.R.drawable.ic_media_next), "Next", next).build())
                .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1))
                .build();
        if (on) {
            try {
                if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
                else startForeground(NOTE, n);
            } catch (RuntimeException e) { // Android 12+ refuses it while the app is in the background: show it without, rather than crash
                getSystemService(NotificationManager.class).notify(NOTE, n);
            }
        } else {
            stopForeground(STOP_FOREGROUND_DETACH); // paused: the notification stays but can be swiped away
            getSystemService(NotificationManager.class).notify(NOTE, n);
        }
    }

    private void release() {
        if (mp != null) { try { mp.release(); } catch (RuntimeException e) { /* already gone */ } mp = null; }
        prepared = false; playing = false; loading = false;
    }

    @Override
    public void onTaskRemoved(Intent root) { // swiped away from recent apps: stop
        stopSelf();
    }

    @Override
    public void onDestroy() {
        letGo();
        release();
        audio.abandonAudioFocusRequest(focus);
        try { unregisterReceiver(noisy); } catch (IllegalArgumentException e) { /* never registered */ }
        session.release();
        getSystemService(NotificationManager.class).cancel(NOTE);
        me = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent i) { return null; }
}
