package com.ytmusic.app;

import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Fetches an audio stream for the WebView's media player on the native
 * network stack (the same one that resolved the URL, so googlevideo sees the
 * same address), without the WebView's Referer, Origin or X-Requested-With.
 *
 * Android WebView serves an intercepted response by skipping the request's
 * Range start itself (InputStreamReader::Seek in Chromium). Forwarding the
 * Range upstream as well applied it twice, so any read past the first byte,
 * such as the WebM cues at the end, got the wrong bytes ("Format error").
 * Here only the requested part is downloaded, and the stream hands WebView
 * that many leading bytes to skip for free, so the arithmetic lines up.
 *
 * Plain Java on purpose, so it can be tested off-device.
 */
public final class StreamFetch {
    private static final Pattern RANGE = Pattern.compile("bytes=(\\d+)-(\\d*)");
    private static final Pattern CONTENT_RANGE = Pattern.compile("bytes (\\d+)-(\\d+)/(\\d+|\\*)");

    /** What WebView needs to build its response. */
    public static final class Result {
        public final int status;
        public final String reason;
        public final String mimeType;
        public final Map<String, String> headers;
        public final InputStream body;

        Result(int status, String reason, String mimeType, Map<String, String> headers, InputStream body) {
            this.status = status;
            this.reason = reason;
            this.mimeType = mimeType;
            this.headers = headers;
            this.body = body;
        }
    }

    private StreamFetch() {}

    /** Only stream hosts may be fetched, so the route is no open proxy. */
    public static boolean allowedHost(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.ROOT);
        return h.endsWith(".googlevideo.com") || h.equals("googlevideo.com");
    }

    public static Result fetch(String target, String rangeHeader, String userAgent) throws IOException {
        return fetch(target, rangeHeader, userAgent, true);
    }

    static Result fetch(String target, String rangeHeader, String userAgent, boolean checkHost) throws IOException {
        URL url = new URL(target);
        String scheme = url.getProtocol();
        if (checkHost && (!"https".equals(scheme) || !allowedHost(url.getHost()))) {
            return error(403, "Forbidden", "Only audio stream hosts can be fetched");
        }

        long start = 0;
        long end = -1;
        boolean ranged = false;
        if (rangeHeader != null) {
            Matcher m = RANGE.matcher(rangeHeader.trim());
            if (m.matches()) {
                ranged = true;
                start = Long.parseLong(m.group(1));
                if (!m.group(2).isEmpty()) end = Long.parseLong(m.group(2));
            }
        }

        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setInstanceFollowRedirects(true);
        conn.setConnectTimeout(15_000);
        conn.setReadTimeout(30_000);
        conn.setRequestProperty("Accept", "*/*");
        conn.setRequestProperty("Accept-Encoding", "identity");
        if (userAgent != null && !userAgent.isEmpty()) conn.setRequestProperty("User-Agent", userAgent);
        if (ranged) conn.setRequestProperty("Range", "bytes=" + start + "-" + (end >= 0 ? end : ""));

        int status = conn.getResponseCode();
        String contentType = conn.getContentType();
        String mime = contentType != null ? contentType.split(";")[0].trim() : "application/octet-stream";

        if (status >= 400) {
            InputStream err = conn.getErrorStream();
            Map<String, String> headers = new LinkedHashMap<>();
            headers.put("Cache-Control", "no-store");
            return new Result(status, reason(status), mime, headers, new PrefixedStream(err, 0, 0));
        }

        long length = conn.getContentLengthLong();
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Accept-Ranges", "bytes");
        headers.put("Cache-Control", "no-store");

        if (status == 206) {
            // Upstream sent only the part asked for. Tell WebView it starts at
            // `first`, and give it `first` free bytes to skip.
            long first = start;
            long total = -1;
            String cr = conn.getHeaderField("Content-Range");
            if (cr != null) {
                Matcher m = CONTENT_RANGE.matcher(cr.trim());
                if (m.matches()) {
                    first = Long.parseLong(m.group(1));
                    if (length < 0) length = Long.parseLong(m.group(2)) - first + 1;
                    if (!"*".equals(m.group(3))) total = Long.parseLong(m.group(3));
                }
                headers.put("Content-Range", cr);
            }
            return new Result(206, "Partial Content", mime, headers,
                    new PrefixedStream(conn.getInputStream(), first, length));
        }

        // A full 200 body: WebView applies any Range by skipping real bytes.
        return new Result(status, reason(status), mime, headers,
                new PrefixedStream(conn.getInputStream(), 0, length));
    }

    private static Result error(int status, String reason, String message) {
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Cache-Control", "no-store");
        InputStream body = new java.io.ByteArrayInputStream(message.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        return new Result(status, reason, "text/plain", headers, new PrefixedStream(body, 0, message.length()));
    }

    private static String reason(int status) {
        switch (status) {
            case 200: return "OK";
            case 206: return "Partial Content";
            case 403: return "Forbidden";
            case 404: return "Not Found";
            case 416: return "Range Not Satisfiable";
            default: return status >= 400 ? "Error" : "OK";
        }
    }

    /**
     * A body that claims `prefix` leading bytes it never downloaded. WebView
     * skips exactly those (the Range start), which costs nothing here, then
     * reads the real bytes. available() reports prefix + length so WebView's
     * range check and Content-Length come out right.
     */
    static final class PrefixedStream extends InputStream {
        private final InputStream upstream;
        private long virtualLeft;
        private long realLeft;

        PrefixedStream(InputStream upstream, long prefix, long length) {
            this.upstream = upstream;
            this.virtualLeft = Math.max(0, prefix);
            this.realLeft = length;
        }

        @Override
        public int available() {
            if (realLeft < 0) return 0;
            long total = virtualLeft + realLeft;
            return (int) Math.min(Integer.MAX_VALUE, total);
        }

        @Override
        public long skip(long n) throws IOException {
            if (n <= 0) return 0;
            long skipped = Math.min(n, virtualLeft);
            virtualLeft -= skipped;
            if (skipped < n && upstream != null) {
                long more = upstream.skip(n - skipped);
                if (more > 0 && realLeft >= 0) realLeft -= more;
                skipped += Math.max(0, more);
            }
            return skipped;
        }

        @Override
        public int read() throws IOException {
            byte[] one = new byte[1];
            int n = read(one, 0, 1);
            return n < 0 ? -1 : one[0] & 0xff;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            if (len == 0) return 0;
            if (virtualLeft > 0) {
                // Never expected (WebView skips these), but stay well-formed.
                int n = (int) Math.min(len, virtualLeft);
                java.util.Arrays.fill(b, off, off + n, (byte) 0);
                virtualLeft -= n;
                return n;
            }
            if (upstream == null) return -1;
            int n = upstream.read(b, off, len);
            if (n > 0 && realLeft >= 0) realLeft -= n;
            return n;
        }

        @Override
        public void close() throws IOException {
            if (upstream != null) upstream.close();
        }
    }
}
