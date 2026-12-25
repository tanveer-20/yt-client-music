package com.ytmusic.app;

import android.net.Uri;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;

import java.util.Map;

/** Capacitor's WebViewClient plus Rem's audio stream route. */
public class RemWebViewClient extends BridgeWebViewClient {
    static final String STREAM_PATH = "/_rem_stream_";

    public RemWebViewClient(Bridge bridge) {
        super(bridge);
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (STREAM_PATH.equals(url.getPath())) {
            String target = url.getQueryParameter("u");
            String range = null;
            String userAgent = null;
            for (Map.Entry<String, String> header : request.getRequestHeaders().entrySet()) {
                if ("range".equalsIgnoreCase(header.getKey())) range = header.getValue();
                if ("user-agent".equalsIgnoreCase(header.getKey())) userAgent = header.getValue();
            }
            try {
                StreamFetch.Result result = StreamFetch.fetch(target, range, userAgent);
                return new WebResourceResponse(result.mimeType, null, result.status, result.reason, result.headers, result.body);
            } catch (Exception e) {
                Log.w("RemStream", "Stream fetch failed: " + e.getMessage());
                return new WebResourceResponse("text/plain", null, 502, "Bad Gateway", null,
                        new java.io.ByteArrayInputStream(new byte[0]));
            }
        }
        return super.shouldInterceptRequest(view, request);
    }
}
