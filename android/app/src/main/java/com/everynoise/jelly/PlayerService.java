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
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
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
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;

/**
 * Plays one song at a time and keeps going with the screen off. Shows the song with back, play/pause, next and the
 * Library's heart on the lock screen and in the notification, and answers headphone buttons. Paused, it stays up for
 * an hour, so its buttons keep working: Android stops a service that isn't in the foreground after a minute, and the
 * notification went with it. What plays next is decided by the page,
 * which hands over the following song in advance (queue): with the screen off the page runs slowly, so the service
 * moves on by itself and tells the page "advanced". Without a queued song it says "ended", "error" or "next".
 */
public class PlayerService extends Service implements AudioManager.OnAudioFocusChangeListener {
    interface Listener { void event(String ev); }

    static final String PLAY = "play", TOGGLE = "toggle", NEXT = "next", PREV = "prev", KEEP = "keep", GONE = "gone", EXT = "ext";
    private static final String CHANNEL = "playing";
    private static final int NOTE = 1;
    private static final long PAUSED_FOR = 60 * 60 * 1000L, LINGER = 2500, SETTLE = 10000;

    static volatile PlayerService me;
    static volatile Listener listener;
    private static String color = ""; // of the genre that plays, "#rrggbb", for the picture
    private static int kept = -1; // in the Library: 1 yes, 0 no, -1 can't be kept
    private static String[] last; // the last song played here, and where it was: Play goes on from there when the service has stopped
    private static int lastAt;

    volatile boolean playing;
    private MediaPlayer mp;
    private boolean prepared, wanted, lostFocus, loading;
    private String title = "", artist = "", genre = "";
    private String[] queued; // url, title, artist, genre of the song after this one
    private int errors; // songs in a row that couldn't play
    private MediaSession session;
    private AudioManager audio;
    private AudioFocusRequest focus;
    private int startAt; // a song taken up again starts here
    private boolean leaving; // told to stop: gone in a moment, unless something else plays by then
    private boolean moving; // YouTube: its time runs (not loading)
    private long extPos, extAt, extDur; // YouTube's place when the page last told it, when that was, and the video's length
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable bye = this::close, tired = this::giveUp;
    private final Runnable settle = () -> { if (!playing && !loading && !this.ext && wanted) { wanted = false; update(); } }; // nothing followed: paused, not loading for ever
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
            @Override public void onCustomAction(String a, android.os.Bundle b) { if (KEEP.equals(a)) send(KEEP); }
            @Override public void onSeekTo(long ms) { seek((int) ms); }
        });
        session.setActive(true);
        registerReceiver(noisy, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        String a = i == null ? null : i.getAction();
        if (PLAY.equals(a)) play(i.getStringExtra("url"), i.getStringExtra("title"), i.getStringExtra("artist"), i.getStringExtra("genre"), i.getIntExtra("at", 0));
        else if (EXT.equals(a)) external(i.getStringExtra("title"), i.getStringExtra("artist"), i.getStringExtra("genre"), i.getBooleanExtra("on", true));
        else if (TOGGLE.equals(a)) toggle();
        else if (NEXT.equals(a)) advance("next");
        else if (PREV.equals(a) || KEEP.equals(a)) send(a);
        else if (GONE.equals(a) && !playing && !loading) giveUp(); // swiped away while paused
        if (!PLAY.equals(a) && !EXT.equals(a) && mp == null && !ext && !leaving) stopSelf(); // nothing to show
        return START_NOT_STICKY;
    }

    /** YouTube's player in the page has the sound: show it on the lock screen, and keep the phone awake while it plays. */
    void external(String t, String ar, String g, boolean on) {
        stay();
        if (!ext) { queued = null; release(); audio.abandonAudioFocusRequest(focus); } // the page's player has its own
        if (!ext || !title.equals(t)) { extPos = extDur = 0; extAt = SystemClock.elapsedRealtime(); }
        ext = true; moving = false; // until the page says so
        title = t == null ? "" : t; artist = ar == null ? "" : ar; genre = g == null ? "" : g;
        playing = on; wanted = on;
        if (on) hold(); else letGo();
        update();
    }

    /** Where YouTube's video is, for the lock screen's bar. running: its time goes on (it isn't paused or loading). */
    void extTime(int pos, int dur, boolean running) {
        if (!ext) return;
        extPos = pos; extDur = dur; extAt = SystemClock.elapsedRealtime(); moving = running;
        update();
    }

    /** Play or pause pressed while YouTube plays: shown at once; the page then says how it really is. */
    private void extPress(boolean on) {
        extPos = position(); extAt = SystemClock.elapsedRealtime(); moving = false;
        playing = on; wanted = on;
        update();
        send(on ? "ext-play" : "ext-pause");
    }

    /** How the song looks: its genre's colour, and whether it is in the Library. */
    static void look(String c, int k) {
        color = c == null ? "" : c; kept = k;
        if (me != null) me.update();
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

    void play(String url, String t, String ar, String g) { play(url, t, ar, g, 0); }

    void play(String url, String t, String ar, String g, int from) {
        stay();
        if (ext) { ext = false; letGo(); }
        title = t == null ? "" : t; artist = ar == null ? "" : ar; genre = g == null ? "" : g;
        release();
        last = new String[]{url, title, artist, genre}; lastAt = 0; startAt = from;
        mp = new MediaPlayer();
        mp.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
        mp.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);
        final MediaPlayer m = mp;
        mp.setOnPreparedListener(x -> { if (x != mp) return; prepared = true; loading = false; if (startAt > 0) { try { x.seekTo(startAt); } catch (IllegalStateException e) { /* from the top */ } } if (wanted) start(); else update(); });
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
        if (q == null) { update(); if (!playing) { main.removeCallbacks(settle); main.postDelayed(settle, SETTLE); } send(why); return; }
        play(q[0], q[1], q[2], q[3]);
        send("advanced");
    }

    void toggle() {
        if (ext) { extPress(!playing); return; }
        if (leaving) return;
        if (mp == null || !prepared && !loading) { if (last != null) play(last[0], last[1], last[2], last[3], lastAt); return; } // it failed, or was let go: from the start of it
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
        if (ext) { extPress(true); return; }
        if (mp == null || !prepared && !loading) { toggle(); return; }
        wanted = true;
        if (prepared && !playing) start(); else update();
    }

    void pause() {
        if (ext) { extPress(false); return; }
        wanted = false; lostFocus = false; // paused by hand during a call: it stays paused after
        if (mp != null && prepared && playing) { try { mp.pause(); } catch (IllegalStateException e) { /* released underneath */ } }
        playing = false;
        update();
        send("state");
    }

    void seek(int ms) {
        if (ext) { extPos = ms; extAt = SystemClock.elapsedRealtime(); update(); send("ext-seek:" + ms); return; }
        if (mp != null && prepared) { try { mp.seekTo(ms); } catch (Exception e) { /* not seekable */ } update(); }
    }

    /** Another player (Spotify or YouTube) takes over: let go of the song, and of the notification a moment later.
     *  Straight away would be too soon: when a video follows a preview with the app out of sight, Android doesn't let a
     *  stopped service come back, and the controls were gone. */
    void stopPlaying() {
        if (ext) { ext = false; letGo(); }
        queued = null; wanted = false;
        release();
        audio.abandonAudioFocusRequest(focus);
        leaving = true;
        main.removeCallbacks(tired);
        main.removeCallbacks(bye);
        main.postDelayed(bye, LINGER);
    }

    /** Something plays: not leaving after all. */
    private void stay() { leaving = false; main.removeCallbacks(bye); main.removeCallbacks(tired); main.removeCallbacks(settle); }

    /** Paused for an hour, or swiped away: stop. Play in the app goes on from the same place. */
    private void giveUp() {
        if (playing || loading) return;
        send("idle");
        stopPlaying();
        main.removeCallbacks(bye);
        close();
    }

    /** Play pressed in the app after the service stopped: the same song, where it was. */
    static Intent again(Context c) {
        if (last == null) return null;
        return new Intent(c, PlayerService.class).setAction(PLAY).putExtra("url", last[0]).putExtra("title", last[1])
                .putExtra("artist", last[2]).putExtra("genre", last[3]).putExtra("at", lastAt);
    }

    private void close() {
        stopForeground(STOP_FOREGROUND_REMOVE);
        getSystemService(NotificationManager.class).cancel(NOTE);
        stopSelf();
    }

    /** Playing, or about to: the page shows Pause while a song loads, and a press then stops it. */
    boolean isOn() { return playing || loading && wanted; }

    String title() { return title; }
    int position() {
        if (ext) { long p = extPos + (playing && moving ? SystemClock.elapsedRealtime() - extAt : 0); return (int) (extDur > 0 ? Math.min(p, extDur) : p); }
        try { return mp != null && prepared ? mp.getCurrentPosition() : 0; } catch (Exception e) { return 0; }
    }
    int duration() { if (ext) return (int) extDur; try { return mp != null && prepared ? mp.getDuration() : 0; } catch (Exception e) { return 0; } }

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
        if (mp == null && !ext) return; // nothing to show
        boolean on = playing || wanted, running = playing && (!ext || moving);
        Bitmap art = art(this, color);
        session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, genre)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, duration() > 0 ? duration() : -1) // -1: not known (a live station)
                .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, art)
                .build());
        PlaybackState.Builder st = new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | (duration() > 0 ? PlaybackState.ACTION_SEEK_TO : 0))
                .setState(running ? PlaybackState.STATE_PLAYING : on ? PlaybackState.STATE_BUFFERING : PlaybackState.STATE_PAUSED, position(), running ? 1f : 0f);
        String heart = kept == 1 ? "Take it out of your Library" : "Keep it in your Library";
        int heartIcon = kept == 1 ? R.drawable.ic_heart_on : R.drawable.ic_heart;
        if (kept >= 0) st.addCustomAction(new PlaybackState.CustomAction.Builder(KEEP, heart, heartIcon).build()); // Android 13 and later take the buttons from here
        session.setPlaybackState(st.build());

        int flags = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), flags);
        Notification.Builder b = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_note)
                .setContentTitle(title)
                .setContentText(genre.isEmpty() ? artist : artist + " · " + genre)
                .setContentIntent(open)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOngoing(on)
                .setLargeIcon(art)
                .setDeleteIntent(press(GONE))
                .addAction(button(android.R.drawable.ic_media_previous, "Back", PREV))
                .addAction(button(on ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play, on ? "Pause" : "Play", TOGGLE))
                .addAction(button(android.R.drawable.ic_media_next, "Next", NEXT))
                .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
        if (kept >= 0) b.addAction(button(heartIcon, heart, KEEP));
        Notification n = b.build();
        main.removeCallbacks(tired);
        if (!on) main.postDelayed(tired, PAUSED_FOR);
        try { // paused too: see above
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(NOTE, n);
        } catch (RuntimeException e) { // Android 12+ refuses it while the app is in the background: show it without, rather than crash
            getSystemService(NotificationManager.class).notify(NOTE, n);
        }
    }

    private PendingIntent press(String what) { return PendingIntent.getService(this, 1, new Intent(this, PlayerService.class).setAction(what), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT); }

    private Notification.Action button(int icon, String label, String what) { return new Notification.Action.Builder(Icon.createWithResource(this, icon), label, press(what)).build(); }

    private static Bitmap art;
    private static String artOf;
    /** The picture beside the song: a note on its genre's colour. */
    static Bitmap art(Context c, String hex) {
        if (art != null && hex.equals(artOf)) return art;
        int bg = 0xFF3A3A46;
        try { if (!hex.isEmpty()) bg = Color.parseColor(hex); } catch (IllegalArgumentException e) { /* the plain one */ }
        Bitmap b = Bitmap.createBitmap(256, 256, Bitmap.Config.ARGB_8888);
        Canvas k = new Canvas(b);
        k.drawColor(bg);
        Drawable note = c.getDrawable(R.drawable.ic_note).mutate();
        note.setTint(Color.luminance(bg) > .4f ? 0xCC000000 : 0xE6FFFFFF);
        note.setBounds(56, 56, 200, 200);
        note.draw(k);
        artOf = hex; art = b;
        return b;
    }

    private void release() {
        if (mp != null && prepared) { int d = duration(), p = position(); lastAt = d > 0 && p < d - 1500 ? p : 0; }
        if (mp != null) { try { mp.release(); } catch (RuntimeException e) { /* already gone */ } mp = null; }
        prepared = false; playing = false; loading = false;
    }

    @Override
    public void onTaskRemoved(Intent root) { // swiped away from recent apps: stop
        stopSelf();
    }

    @Override
    public void onDestroy() {
        main.removeCallbacksAndMessages(null);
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
