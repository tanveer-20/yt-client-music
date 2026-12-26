package com.ytmusic.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.app.Instrumentation;
import android.app.NotificationManager;
import android.os.ParcelFileDescriptor;
import android.util.Base64;
import android.util.Log;
import android.webkit.WebView;

import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/** Rem's Android shell on a real WebView: what stays running once the app is minimised. */
@RunWith(AndroidJUnit4.class)
public class ShellTest {
    private static final String TAG = "RemShellTest";
    private final Instrumentation device = InstrumentationRegistry.getInstrumentation();
    private ActivityScenario<MainActivity> scenario;
    private WebView webView;
    private ServerSocket server;

    @Before
    public void open() throws Exception {
        shell("pm grant " + device.getTargetContext().getPackageName() + " android.permission.POST_NOTIFICATIONS");
        // Another test may have turned the screen off.
        shell("input keyevent KEYCODE_WAKEUP");
        shell("wm dismiss-keyguard");
        serveLargeFile();
        scenario = ActivityScenario.launch(MainActivity.class);
        scenario.onActivity(activity -> webView = activity.getBridge().getWebView());
        waitFor("document.readyState==='complete' && !!document.querySelector('nav')", 60);
    }

    @After
    public void close() throws Exception {
        server.close();
        scenario.close();
    }

    @Test
    public void pageStaysVisibleOnlyWhilePlaying() throws Exception {
        js("Capacitor.nativePromise('RemMedia','update',{title:'T',artist:'A',playing:true,duration:100});1");
        Thread.sleep(1500);
        shell("input keyevent KEYCODE_HOME");
        Thread.sleep(3000);
        assertEquals("\"visible\"", js("document.visibilityState"));
        String session = shell("dumpsys media_session");
        assertTrue(session, session.contains("MediaButtonReceiver"));

        js("Capacitor.nativePromise('RemMedia','update',{title:'T',artist:'A',playing:false,duration:100});1");
        Thread.sleep(2000);
        assertEquals("\"hidden\"", js("document.visibilityState"));
    }

    /** Android pauses a video on a hidden page, and YouTube's player is one. */
    @Test
    public void videoPlaysOnMinimisedWithTheScreenOff() throws Exception {
        ByteArrayOutputStream clip = new ByteArrayOutputStream();
        try (InputStream in = device.getContext().getAssets().open("clip.webm")) {
            byte[] chunk = new byte[16 << 10];
            for (int n; (n = in.read(chunk)) > 0; ) clip.write(chunk, 0, n);
        }
        js("window.__v=document.createElement('video');__v.loop=true;__v.src='data:video/webm;base64,"
                + Base64.encodeToString(clip.toByteArray(), Base64.NO_WRAP) + "';document.body.append(__v);"
                + "window.__played=0;let last=0;__v.ontimeupdate=()=>{const d=__v.currentTime-last;if(d>0)__played+=d;last=__v.currentTime};"
                + "__v.play().catch(e=>window.__error=e.message);"
                + "Capacitor.nativePromise('RemMedia','update',{title:'T',artist:'A',playing:true,duration:100});1");
        waitFor("__played>1", 20);

        shell("input keyevent KEYCODE_HOME");
        Thread.sleep(2000);
        assertPlaysOn("minimised");
        shell("input keyevent KEYCODE_SLEEP");
        Thread.sleep(2000);
        assertPlaysOn("screen off");

        // Without the fix this is what happened to every song: the pause below comes from Android.
        js("Capacitor.nativePromise('RemMedia','update',{title:'T',artist:'A',playing:false,duration:100});1");
        waitFor("__v.paused", 10);
    }

    private void assertPlaysOn(String when) throws Exception {
        double before = Double.parseDouble(js("__played"));
        Thread.sleep(8000);
        double played = Double.parseDouble(js("__played")) - before;
        Log.i(TAG, "RESULT " + when + ": " + played + " s played in 8 s");
        assertTrue(when + ": only " + played + " s played in 8 s", played > 6);
    }

    @Test
    public void clearingLeavesNoNotification() throws Exception {
        NotificationManager notifications = device.getTargetContext().getSystemService(NotificationManager.class);
        js("window.__rem=(method,options)=>Capacitor.nativePromise('RemMedia',method,options);"
                + "__rem('update',{title:'T',artist:'A',playing:true,duration:100});1");
        for (int i = 0; i < 20 && notifications.getActiveNotifications().length == 0; i++) Thread.sleep(500);
        assertEquals(1, notifications.getActiveNotifications().length);

        js("__rem('update',{title:'U',artist:'A',playing:true,duration:100});__rem('clear',{});1");
        Thread.sleep(3000);
        assertEquals(0, notifications.getActiveNotifications().length);
    }

    /** Headset and Bluetooth buttons, with the app minimised and the screen off. */
    @Test
    public void mediaKeysReachThePage() throws Exception {
        js("window.__actions=[];Capacitor.Plugins.RemMedia.addListener('action',e=>__actions.push(e.action));"
                + "Capacitor.nativePromise('RemMedia','update',{title:'T',artist:'A',playing:true,duration:100});1");
        Thread.sleep(2000);
        shell("input keyevent KEYCODE_HOME");
        shell("input keyevent KEYCODE_SLEEP");
        Thread.sleep(1500);
        for (String key : new String[]{"next", "previous", "pause"}) {
            shell("cmd media_session dispatch " + key);
            Thread.sleep(700);
        }
        assertEquals("\"next previous pause\"", js("__actions.join(' ')"));
    }

    @Test
    public void rotatingAndReopeningKeepsThePage() throws Exception {
        js("window.__same=1;Capacitor.nativePromise('RemMedia','update',{title:'T',artist:'A',playing:true,duration:100});1");
        shell("cmd window user-rotation lock 1");
        Thread.sleep(2500);
        assertEquals("1", js("window.__same||0"));
        shell("cmd window user-rotation lock 0");
        shell("input keyevent KEYCODE_HOME");
        Thread.sleep(1500);
        shell("am start -n " + device.getTargetContext().getPackageName() + "/com.ytmusic.app.MainActivity");
        Thread.sleep(2500);
        assertEquals("1", js("window.__same||0"));
        assertEquals("\"visible\"", js("document.visibilityState"));
    }

    /** The stream check asks for a whole song and stops at the headers. */
    @Test
    public void openEndedCheckEndsAtTheHeaders() throws Exception {
        js("window.__checks=[];(async()=>{for(let i=0;i<12;i++){const t=performance.now();try{"
                + "const r=await fetch('http://127.0.0.1:" + server.getLocalPort() + "/song',{headers:{Range:'bytes=0-'},signal:new AbortController().signal});"
                + "await r.body.cancel();__checks.push(r.status+':'+Math.round(performance.now()-t))}catch(e){__checks.push('ERR '+e.message)}}__checks.done=1})();1");
        waitFor("!!window.__checks.done", 60);
        String checks = js("__checks.join(' ')");
        Log.i(TAG, "RESULT checks " + checks);
        for (String check : checks.replace("\"", "").split(" ")) {
            assertTrue(checks, check.startsWith("206:") && Integer.parseInt(check.substring(4)) < 3000);
        }
    }

    /** YouTube's cookie brings a refused visitor back, so Rem has to be able to drop it. */
    @Test
    public void clearingCookiesForgetsTheVisitor() throws Exception {
        js("window.__seen=[];(async()=>{const get=async()=>__seen.push(String((await Capacitor.nativePromise('CapacitorHttp','get',"
                + "{url:'http://127.0.0.1:" + server.getLocalPort() + "/cookie',responseType:'text'})).data));try{"
                + "await Capacitor.nativePromise('CapacitorCookies','clearAllCookies',{});await get();await get();"
                + "await Capacitor.nativePromise('CapacitorCookies','clearAllCookies',{});await get()}catch(e){__seen.push('ERR '+e.message)}__seen.done=1})();1");
        waitFor("!!window.__seen.done", 30);
        String seen = js("__seen.join('|')");
        Log.i(TAG, "RESULT cookies " + seen);
        assertEquals("\"sent:|sent:visitor=old|sent:\"", seen);
    }

    // ── Helpers ──────────────────────────────────────────────

    private String js(String script) throws Exception {
        AtomicReference<String> value = new AtomicReference<>();
        CountDownLatch done = new CountDownLatch(1);
        device.runOnMainSync(() -> webView.evaluateJavascript(script, v -> {
            value.set(v);
            done.countDown();
        }));
        assertTrue("No answer to: " + script, done.await(20, TimeUnit.SECONDS));
        return value.get();
    }

    private void waitFor(String condition, int seconds) throws Exception {
        for (int i = 0; i < seconds * 2; i++) {
            if ("true".equals(js(condition))) return;
            Thread.sleep(500);
        }
        throw new AssertionError("Never true: " + condition);
    }

    private String shell(String command) throws Exception {
        StringBuilder out = new StringBuilder();
        try (InputStream in = new ParcelFileDescriptor.AutoCloseInputStream(
                device.getUiAutomation().executeShellCommand(command));
             BufferedReader reader = new BufferedReader(new InputStreamReader(in))) {
            for (String line; (line = reader.readLine()) != null; ) out.append(line).append('\n');
        }
        return out.toString();
    }

    /** Four megabytes, sent slowly, as googlevideo paces a song. */
    private void serveLargeFile() throws Exception {
        server = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
        Thread accept = new Thread(() -> {
            while (!server.isClosed()) {
                try {
                    Socket socket = server.accept();
                    new Thread(() -> answer(socket)).start();
                } catch (Exception e) {
                    return;
                }
            }
        });
        accept.setDaemon(true);
        accept.start();
    }

    private static void answer(Socket socket) {
        try (Socket s = socket) {
            BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream()));
            String request = in.readLine();
            String cookie = "";
            for (String line; (line = in.readLine()) != null && !line.isEmpty(); ) {
                if (line.toLowerCase().startsWith("cookie:")) cookie = line.substring(7).trim();
            }
            OutputStream out = s.getOutputStream();
            if (request != null && request.contains("/cookie")) {
                String body = "sent:" + cookie;
                out.write(("HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nSet-Cookie: visitor=old; Path=/; Max-Age=9999\r\nContent-Length: "
                        + body.length() + "\r\nConnection: close\r\n\r\n" + body).getBytes());
                return;
            }
            int size = 4 << 20;
            out.write(("HTTP/1.1 206 Partial Content\r\nContent-Type: audio/webm\r\nContent-Length: " + size
                    + "\r\nContent-Range: bytes 0-" + (size - 1) + "/" + size + "\r\nConnection: close\r\n\r\n").getBytes());
            byte[] chunk = new byte[16 << 10];
            for (int sent = 0; sent < size; sent += chunk.length) {
                out.write(chunk);
                out.flush();
                Thread.sleep(50);
            }
        } catch (Exception ignored) {
            // The reader stopped early, which is the point.
        }
    }
}
