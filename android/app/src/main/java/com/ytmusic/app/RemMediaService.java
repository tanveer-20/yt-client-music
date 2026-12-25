package com.ytmusic.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioManager;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;
import android.util.Log;
import android.view.KeyEvent;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.IntentCompat;
import androidx.media.app.NotificationCompat.MediaStyle;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The system side of Rem's playback.
 *
 * Audio itself plays in the WebView. This service mirrors what is playing into
 * a real Android MediaSession and a media-style foreground notification, which
 * is what the notification shade, the lock screen, Bluetooth/car controls and
 * OEM "island" pills read. Being a foreground service of type mediaPlayback
 * also keeps the app process alive while the screen is off.
 */
public class RemMediaService extends Service {
    private static final String TAG = "RemMedia";
    static final String CHANNEL_ID = "rem_playback";
    static final int NOTIFICATION_ID = 1001;

    static final String ACTION_PLAY = "com.ytmusic.app.media.PLAY";
    static final String ACTION_PAUSE = "com.ytmusic.app.media.PAUSE";
    static final String ACTION_NEXT = "com.ytmusic.app.media.NEXT";
    static final String ACTION_PREVIOUS = "com.ytmusic.app.media.PREVIOUS";
    static final String ACTION_STOP = "com.ytmusic.app.media.STOP";

    /** What the web player reports. */
    static final class NowPlaying {
        String title = "Rem";
        String artist = "";
        String album = "";
        String artworkUrl = "";
        boolean playing = false;
        boolean loading = false;
        long positionMs = 0;
        long durationMs = 0;
        float rate = 1f;
        boolean hasNext = true;
        boolean hasPrevious = true;
    }

    interface Listener {
        void onAction(String action, long positionMs);
    }

    private static volatile RemMediaService instance;
    private static volatile Listener listener;
    private static NowPlaying pending = new NowPlaying();

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService artLoader = Executors.newSingleThreadExecutor();

    private MediaSessionCompat session;
    private NowPlaying state = new NowPlaying();
    private String artUrl = null;
    private Bitmap art = null;
    private boolean foreground = false;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;

    private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            // Headphones unplugged or Bluetooth dropped: pause, as every player does.
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction()) && state.playing) {
                emit("pause", -1);
            }
        }
    };

    static RemMediaService getInstance() {
        return instance;
    }

    static void setListener(Listener l) {
        listener = l;
    }

    /** Start the service (from the foreground app) or update it if running. */
    static void publish(Context context, NowPlaying np) {
        RemMediaService service = instance;
        if (service != null) {
            service.apply(np);
            return;
        }
        pending = np;
        try {
            ContextCompat.startForegroundService(context, new Intent(context, RemMediaService.class));
        } catch (Exception e) {
            Log.w(TAG, "Could not start media service: " + e.getMessage());
        }
    }

    static void handleMediaButton(Intent intent) {
        RemMediaService service = instance;
        if (service != null && service.session != null) {
            KeyEvent key = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_KEY_EVENT, KeyEvent.class);
            if (key != null) service.session.getController().dispatchMediaButtonEvent(key);
        }
    }

    static void stop(Context context) {
        RemMediaService service = instance;
        if (service != null) service.shutdown();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        createChannel();
        state = pending;

        ComponentName buttons = new ComponentName(this, MediaButtonReceiver.class);
        PendingIntent buttonIntent = PendingIntent.getBroadcast(this, 0,
                new Intent(Intent.ACTION_MEDIA_BUTTON).setComponent(buttons),
                // The system adds the key that was pressed.
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
        session = new MediaSessionCompat(this, "Rem", buttons, buttonIntent);
        session.setSessionActivity(contentIntent());
        session.setCallback(new MediaSessionCompat.Callback() {
            @Override public void onPlay() { emit("play", -1); }
            @Override public void onPause() { emit("pause", -1); }
            @Override public void onSkipToNext() { emit("next", -1); }
            @Override public void onSkipToPrevious() { emit("previous", -1); }
            @Override public void onStop() { emit("pause", -1); }
            @Override public void onSeekTo(long pos) { emit("seekto", pos); }
            @Override public void onFastForward() { emit("seekforward", -1); }
            @Override public void onRewind() { emit("seekbackward", -1); }
        });
        session.setActive(true);

        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Rem:playback");
            wakeLock.setReferenceCounted(false);
        }
        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
        if (wm != null) {
            wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "Rem:playback");
            wifiLock.setReferenceCounted(false);
        }

        ContextCompat.registerReceiver(this, noisyReceiver,
                new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY),
                ContextCompat.RECEIVER_NOT_EXPORTED);

        // startForegroundService() must be answered with startForeground() quickly.
        goForeground(buildNotification());
        apply(state);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!foreground) goForeground(buildNotification());
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_PLAY.equals(action)) emit("play", -1);
        else if (ACTION_PAUSE.equals(action)) emit("pause", -1);
        else if (ACTION_NEXT.equals(action)) emit("next", -1);
        else if (ACTION_PREVIOUS.equals(action)) emit("previous", -1);
        else if (ACTION_STOP.equals(action)) emit("pause", -1);
        return START_NOT_STICKY;
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // Swiping Rem away from recents stops it: the WebView that plays the
        // audio goes with the activity.
        shutdown();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        instance = null;
        releaseLocks();
        try { unregisterReceiver(noisyReceiver); } catch (Exception ignored) {}
        if (session != null) {
            session.setActive(false);
            session.release();
            session = null;
        }
        artLoader.shutdownNow();
        // An update still queued when shutdown() ran has posted the card again.
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(NOTIFICATION_ID);
        super.onDestroy();
    }

    // ── State ────────────────────────────────────────────────

    void apply(NowPlaying np) {
        main.post(() -> {
            if (session == null) return;
            state = np;
            if (np.artworkUrl == null || np.artworkUrl.isEmpty()) {
                artUrl = null;
                art = null;
            } else if (!np.artworkUrl.equals(artUrl)) {
                artUrl = np.artworkUrl;
                art = null;
                loadArt(np.artworkUrl);
            }
            session.setMetadata(buildMetadata());
            session.setPlaybackState(buildPlaybackState());
            updateLocks();
            notifyNotification();
        });
    }

    private MediaMetadataCompat buildMetadata() {
        MediaMetadataCompat.Builder b = new MediaMetadataCompat.Builder()
                .putString(MediaMetadataCompat.METADATA_KEY_TITLE, state.title)
                .putString(MediaMetadataCompat.METADATA_KEY_DISPLAY_TITLE, state.title)
                .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, state.artist)
                .putString(MediaMetadataCompat.METADATA_KEY_DISPLAY_SUBTITLE, state.artist)
                .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, state.album);
        if (state.durationMs > 0) b.putLong(MediaMetadataCompat.METADATA_KEY_DURATION, state.durationMs);
        if (state.artworkUrl != null && !state.artworkUrl.isEmpty()) {
            b.putString(MediaMetadataCompat.METADATA_KEY_ART_URI, state.artworkUrl);
            b.putString(MediaMetadataCompat.METADATA_KEY_ALBUM_ART_URI, state.artworkUrl);
        }
        if (art != null) {
            b.putBitmap(MediaMetadataCompat.METADATA_KEY_ART, art);
            b.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, art);
            b.putBitmap(MediaMetadataCompat.METADATA_KEY_DISPLAY_ICON, art);
        }
        return b.build();
    }

    private PlaybackStateCompat buildPlaybackState() {
        long actions = PlaybackStateCompat.ACTION_PLAY
                | PlaybackStateCompat.ACTION_PAUSE
                | PlaybackStateCompat.ACTION_PLAY_PAUSE
                | PlaybackStateCompat.ACTION_STOP
                | PlaybackStateCompat.ACTION_SEEK_TO
                | PlaybackStateCompat.ACTION_FAST_FORWARD
                | PlaybackStateCompat.ACTION_REWIND;
        if (state.hasNext) actions |= PlaybackStateCompat.ACTION_SKIP_TO_NEXT;
        if (state.hasPrevious) actions |= PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS;

        int s = state.loading
                ? PlaybackStateCompat.STATE_BUFFERING
                : state.playing ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED;
        return new PlaybackStateCompat.Builder()
                .setActions(actions)
                .setState(s, Math.max(0, state.positionMs), state.playing ? state.rate : 0f,
                        SystemClock.elapsedRealtime())
                .build();
    }

    private void updateLocks() {
        try {
            if (state.playing || state.loading) {
                if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire();
                if (wifiLock != null && !wifiLock.isHeld()) wifiLock.acquire();
            } else {
                releaseLocks();
            }
        } catch (Exception e) {
            Log.w(TAG, "Lock error: " + e.getMessage());
        }
    }

    private void releaseLocks() {
        try { if (wakeLock != null && wakeLock.isHeld()) wakeLock.release(); } catch (Exception ignored) {}
        try { if (wifiLock != null && wifiLock.isHeld()) wifiLock.release(); } catch (Exception ignored) {}
    }

    private void emit(String action, long positionMs) {
        Listener l = listener;
        if (l != null) l.onAction(action, positionMs);
    }

    private void shutdown() {
        releaseLocks();
        if (session != null) session.setActive(false);
        stopForegroundCompat();
        stopSelf();
    }

    // ── Artwork ──────────────────────────────────────────────

    private void loadArt(final String url) {
        artLoader.execute(() -> {
            Bitmap bmp = fetchBitmap(url);
            main.post(() -> {
                if (bmp == null || session == null || !url.equals(artUrl)) return;
                art = bmp;
                session.setMetadata(buildMetadata());
                notifyNotification();
            });
        });
    }

    private static Bitmap fetchBitmap(String url) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setInstanceFollowRedirects(true);
            try (InputStream in = conn.getInputStream()) {
                Bitmap raw = BitmapFactory.decodeStream(in);
                if (raw == null) return null;
                int max = 512;
                int w = raw.getWidth(), h = raw.getHeight();
                if (w <= max && h <= max) return raw;
                float scale = Math.min((float) max / w, (float) max / h);
                return Bitmap.createScaledBitmap(raw, Math.round(w * scale), Math.round(h * scale), true);
            }
        } catch (Exception e) {
            Log.w(TAG, "Artwork load failed: " + e.getMessage());
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    // ── Notification ─────────────────────────────────────────

    private void createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Now playing", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Playback controls for the song Rem is playing");
        channel.setShowBadge(false);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(channel);
    }

    private PendingIntent contentIntent() {
        Intent launch = new Intent(this, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        return PendingIntent.getActivity(this, 0, launch,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private PendingIntent serviceAction(String action, int requestCode) {
        Intent intent = new Intent(this, RemMediaService.class).setAction(action);
        return PendingIntent.getService(this, requestCode, intent,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private Notification buildNotification() {
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_rem)
                .setContentTitle(state.title)
                .setContentText(state.artist)
                .setSubText(state.album)
                .setContentIntent(contentIntent())
                .setDeleteIntent(serviceAction(ACTION_STOP, 5))
                .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setOngoing(state.playing || state.loading)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .addAction(android.R.drawable.ic_media_previous, "Previous", serviceAction(ACTION_PREVIOUS, 1))
                .addAction(state.playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                        state.playing ? "Pause" : "Play",
                        serviceAction(state.playing ? ACTION_PAUSE : ACTION_PLAY, 2))
                .addAction(android.R.drawable.ic_media_next, "Next", serviceAction(ACTION_NEXT, 3));
        if (art != null) b.setLargeIcon(art);
        MediaStyle style = new MediaStyle().setShowActionsInCompactView(0, 1, 2);
        if (session != null) style.setMediaSession(session.getSessionToken());
        b.setStyle(style);
        return b.build();
    }

    private void goForeground(Notification n) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(NOTIFICATION_ID, n);
            }
            foreground = true;
        } catch (Exception e) {
            Log.w(TAG, "startForeground failed: " + e.getMessage());
        }
    }

    private void notifyNotification() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;
        try {
            nm.notify(NOTIFICATION_ID, buildNotification());
        } catch (Exception e) {
            Log.w(TAG, "notify failed: " + e.getMessage());
        }
    }

    private void stopForegroundCompat() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Exception ignored) {}
        foreground = false;
    }
}
