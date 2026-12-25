package com.ytmusic.app;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import com.sun.net.httpserver.HttpServer;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.InetSocketAddress;
import java.util.Arrays;
import java.util.Random;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.AfterClass;
import org.junit.BeforeClass;
import org.junit.Test;

/**
 * StreamFetch against a range-aware server standing in for googlevideo, read
 * the way Android WebView reads an intercepted response (Chromium's
 * InputStreamReader: available() for the bounds, skip() to the range start,
 * then read).
 */
public class StreamFetchTest {
    private static final Pattern RANGE = Pattern.compile("bytes=(\\d+)-(\\d*)");
    private static final byte[] FILE = new byte[3_000_000];
    private static HttpServer server;
    private static String base;

    @BeforeClass
    public static void start() throws Exception {
        new Random(7).nextBytes(FILE);
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/ranged", ex -> {
            String range = ex.getRequestHeaders().getFirst("Range");
            Matcher m = range == null ? null : RANGE.matcher(range);
            ex.getResponseHeaders().add("Content-Type", "audio/webm");
            if (m != null && m.matches()) {
                int a = Integer.parseInt(m.group(1));
                int b = m.group(2).isEmpty() ? FILE.length - 1 : Math.min(Integer.parseInt(m.group(2)), FILE.length - 1);
                ex.getResponseHeaders().add("Content-Range", "bytes " + a + "-" + b + "/" + FILE.length);
                ex.sendResponseHeaders(206, b - a + 1);
                ex.getResponseBody().write(FILE, a, b - a + 1);
            } else {
                ex.sendResponseHeaders(200, FILE.length);
                ex.getResponseBody().write(FILE);
            }
            ex.close();
        });
        server.createContext("/forbidden", ex -> {
            byte[] body = "denied".getBytes();
            ex.sendResponseHeaders(403, body.length);
            ex.getResponseBody().write(body);
            ex.close();
        });
        server.start();
        base = "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @AfterClass
    public static void stop() {
        server.stop(0);
    }

    @Test
    public void servesEveryRangeTheMediaPlayerAsksFor() throws Exception {
        String[] ranges = {null, "bytes=0-", "bytes=123456-", "bytes=2999000-", "bytes=1000-1999", "bytes=2999990-3000500"};
        for (String range : ranges) {
            StreamFetch.Result res = StreamFetch.fetch(base + "/ranged", range, "UA", false);
            InputStream in = res.body;
            int size = in.available();
            long first = 0;
            long last = size - 1;
            if (range != null) {
                Matcher m = RANGE.matcher(range);
                assertTrue(m.matches());
                first = Long.parseLong(m.group(1));
                last = m.group(2).isEmpty() ? size - 1 : Math.min(Long.parseLong(m.group(2)), size - 1);
            }
            long toSkip = first;
            while (toSkip > 0) {
                long s = in.skip(toSkip);
                assertTrue("skip progressed for " + range, s > 0);
                toSkip -= s;
            }
            long want = last - first + 1;
            ByteArrayOutputStream got = new ByteArrayOutputStream();
            byte[] buf = new byte[65536];
            int n;
            while (got.size() < want && (n = in.read(buf, 0, (int) Math.min(buf.length, want - got.size()))) > 0) {
                got.write(buf, 0, n);
            }
            assertArrayEquals("bytes for " + range,
                    Arrays.copyOfRange(FILE, (int) first, (int) Math.min(FILE.length, last + 1)), got.toByteArray());
        }
    }

    @Test
    public void passesUpstreamErrorsThrough() throws Exception {
        assertEquals(403, StreamFetch.fetch(base + "/forbidden", "bytes=0-", null, false).status);
    }

    @Test
    public void onlyFetchesStreamHosts() throws Exception {
        assertEquals(403, StreamFetch.fetch("https://evil.example.com/x", null, null).status);
        assertTrue(StreamFetch.allowedHost("rr5---sn-gwpa-pqge.googlevideo.com"));
        assertFalse(StreamFetch.allowedHost("googlevideo.com.evil.net"));
    }
}
