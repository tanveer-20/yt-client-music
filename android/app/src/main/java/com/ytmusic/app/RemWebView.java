package com.ytmusic.app;

import android.content.Context;
import android.util.AttributeSet;
import android.view.View;

import com.getcapacitor.CapacitorWebView;

/**
 * The app's WebView, which stays "visible" to its page while music plays.
 *
 * Minimising the app or turning the screen off hides the window, and a hidden
 * page is throttled and has its video paused. The YouTube player Rem falls back
 * to is a video, so its music stopped with the window.
 */
public class RemWebView extends CapacitorWebView {
    private int windowVisibility = View.GONE;
    private boolean playing = false;

    public RemWebView(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    /** Main thread only. */
    void setPlaying(boolean playing) {
        if (this.playing == playing) return;
        this.playing = playing;
        if (windowVisibility != View.VISIBLE) {
            super.onWindowVisibilityChanged(playing ? View.VISIBLE : windowVisibility);
        }
    }

    @Override
    protected void onWindowVisibilityChanged(int visibility) {
        windowVisibility = visibility;
        super.onWindowVisibilityChanged(playing ? View.VISIBLE : visibility);
    }
}
