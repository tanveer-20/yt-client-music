package com.ytmusic.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Bridge between the web player and {@link RemMediaService}. */
@CapacitorPlugin(name = "RemMedia")
public class RemMediaPlugin extends Plugin {

    @Override
    public void load() {
        RemMediaService.setListener((action, positionMs) -> {
            // A hidden page would pause the YouTube player again as it starts.
            if ("play".equals(action) || "next".equals(action) || "previous".equals(action)) keepPageVisible(true);
            JSObject ret = new JSObject();
            ret.put("action", action);
            if (positionMs >= 0) ret.put("position", positionMs / 1000.0);
            notifyListeners("action", ret, true);
        });
    }

    @PluginMethod
    public void update(PluginCall call) {
        RemMediaService.NowPlaying np = new RemMediaService.NowPlaying();
        np.title = call.getString("title", "Rem");
        np.artist = call.getString("artist", "");
        np.album = call.getString("album", "");
        np.artworkUrl = call.getString("artwork", "");
        np.playing = Boolean.TRUE.equals(call.getBoolean("playing", false));
        np.loading = Boolean.TRUE.equals(call.getBoolean("loading", false));
        Double position = call.getDouble("position", 0.0);
        Double duration = call.getDouble("duration", 0.0);
        Double rate = call.getDouble("rate", 1.0);
        np.positionMs = Math.round((position != null ? position : 0) * 1000);
        np.durationMs = Math.round((duration != null ? duration : 0) * 1000);
        np.rate = rate != null ? rate.floatValue() : 1f;
        np.hasNext = Boolean.TRUE.equals(call.getBoolean("hasNext", true));
        np.hasPrevious = Boolean.TRUE.equals(call.getBoolean("hasPrevious", true));
        keepPageVisible(np.playing || np.loading);
        RemMediaService.publish(getContext(), np);
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        keepPageVisible(false);
        RemMediaService.stop(getContext());
        call.resolve();
    }

    private void keepPageVisible(boolean playing) {
        getActivity().runOnUiThread(() -> {
            if (getBridge().getWebView() instanceof RemWebView) {
                ((RemWebView) getBridge().getWebView()).setPlaying(playing);
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        RemMediaService.setListener(null);
        RemMediaService.stop(getContext());
    }
}
