package com.ytmusic.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(RemMediaPlugin.class);
        super.onCreate(savedInstanceState);

        requestHighestRefreshRate();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 101);
            }
        }
        if (getBridge() != null) {
            RemWebViewClient client = new RemWebViewClient(getBridge());
            getBridge().setWebViewClient(client);
        }
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            WebSettings settings = webView.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setDomStorageEnabled(true);
            settings.setJavaScriptEnabled(true);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            // The app draws its own pull and swipe motion, so the WebView's
            // stretch/glow overscroll would only fight the gestures.
            webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        }
    }

    /**
     * Ask for the display's fastest mode (120 Hz on most recent phones) at the
     * current resolution. Without this many OEM builds keep WebView apps at 60 Hz.
     */
    private void requestHighestRefreshRate() {
        try {
            Window window = getWindow();
            window.addFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
            Display display = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? getDisplay()
                    : getWindowManager().getDefaultDisplay();
            if (display == null) return;
            Display.Mode current = display.getMode();
            Display.Mode best = current;
            for (Display.Mode mode : display.getSupportedModes()) {
                boolean sameSize = mode.getPhysicalWidth() == current.getPhysicalWidth()
                        && mode.getPhysicalHeight() == current.getPhysicalHeight();
                if (sameSize && mode.getRefreshRate() > best.getRefreshRate()) best = mode;
            }
            WindowManager.LayoutParams params = window.getAttributes();
            params.preferredDisplayModeId = best.getModeId();
            params.preferredRefreshRate = best.getRefreshRate();
            window.setAttributes(params);
        } catch (Throwable ignored) {
            // Refresh rate is a preference; never let it stop the app starting.
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        requestHighestRefreshRate();
    }

    @Override
    public void onPause() {
        super.onPause();
        // Keep JS timers running so the queue advances with the app in the background.
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) webView.resumeTimers();
    }

    @Override
    public void onStop() {
        super.onStop();
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) webView.resumeTimers();
    }
}
