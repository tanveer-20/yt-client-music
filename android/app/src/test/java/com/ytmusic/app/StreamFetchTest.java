package com.ytmusic.app;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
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
    private static ServerSocket server;
    private static String base;

    /** A small HTTP/1.1 server that honours Range like googlevideo does. */
    @BeforeClass
    public static void start() throws Exception {
        new Random(7).nextBytes(FILE);
        server = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
        Thread acceptor = new Thread(() -> {
            while (!server.isClosed()) {
                try {
                    Socket socket = server.accept();
                    new Thread(() -> serve(socket)).start();
                } catch (Exception ignored) {
                    return;
                }
            }
        });
        acceptor.setDaemon(true);
        acceptor.start();
        base = "http://127.0.0.1:" + server.getLocalPort();
    }

    private static void serve(Socket socket) {
        try (Socket s = socket) {
            BufferedReader reader = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.ISO_8859_1));
            String requestLine = reader.readLine();
            String path = requestLine.split(" ")[1];
            String range = null;
            String line;
            while ((line = reader.readLine()) != null && !line.isEmpty()) {
                if (line.toLowerCase().startsWith("range:")) range = line.substring(6).trim();
            }
            OutputStream out = s.getOutputStream();
            if (path.startsWith("/forbidden")) {
                byte[] body = "denied".getBytes(StandardCharsets.UTF_8);
                out.write(("HTTP/1.1 403 Forbidden\r\nContent-Length: " + body.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1));
                out.write(body);
                return;
            }
            Matcher m = range == null ? null : RANGE.matcher(range);
            if (m != null && m.matches()) {
                int a = Integer.parseInt(m.group(1));
                int b = m.group(2).isEmpty() ? FILE.length - 1 : Math.min(Integer.parseInt(m.group(2)), FILE.length - 1);
                out.write(("HTTP/1.1 206 Partial Content\r\nContent-Type: audio/webm\r\nContent-Range: bytes " + a + "-" + b + "/" + FILE.length
                        + "\r\nContent-Length: " + (b - a + 1) + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1));
                out.write(FILE, a, b - a + 1);
            } else {
                out.write(("HTTP/1.1 200 OK\r\nContent-Type: audio/webm\r\nContent-Length: " + FILE.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1));
                out.write(FILE);
            }
            out.flush();
        } catch (Exception ignored) {
            // The client may close early; that is fine here.
        }
    }

    @AfterClass
    public static void stop() throws Exception {
        server.close();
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
