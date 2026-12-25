package com.ytmusic.app;
import android.app.Instrumentation; import android.os.ParcelFileDescriptor; import android.util.Log; import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario; import androidx.test.ext.junit.runners.AndroidJUnit4; import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test; import org.junit.runner.RunWith; import java.util.concurrent.*; import java.util.concurrent.atomic.AtomicReference;
@RunWith(AndroidJUnit4.class)
public class LiveProbe {
    final Instrumentation d = InstrumentationRegistry.getInstrumentation(); WebView w;
    String js(String s) throws Exception { AtomicReference<String> v=new AtomicReference<>("timeout"); CountDownLatch c=new CountDownLatch(1);
        d.runOnMainSync(() -> w.evaluateJavascript(s, x -> { v.set(x); c.countDown(); })); c.await(20, TimeUnit.SECONDS); return v.get(); }
    void sh(String c) throws Exception { try (ParcelFileDescriptor.AutoCloseInputStream in = new ParcelFileDescriptor.AutoCloseInputStream(d.getUiAutomation().executeShellCommand(c))) { while (in.read() >= 0) {} } }
    void log(String t) throws Exception { Log.i("RemShellTest", "RESULT " + t + " vis=" + js("document.visibilityState") + " bar=" + js("(document.querySelector('.player-bar,.mini-player,[class*=player]')||document.body).innerText.slice(0,120)")
        + " decks=" + js("['a','b'].map(i=>{const e=document.getElementById('rem-deck-'+i);return e&&e.src?e.currentTime.toFixed(1)+(e.paused?'P':''):'-'}).join()") + " session=" + js("String(navigator.mediaSession&&navigator.mediaSession.playbackState)")
        + " embed=" + js("!!document.querySelector('#rem-embed-player iframe')") + " yt=" + js("window.__yt||''") + " failure=" + js("localStorage.getItem('rem-stream-failure')")); }
    @Test public void live() throws Exception {
        ActivityScenario<MainActivity> s = ActivityScenario.launch(MainActivity.class); s.onActivity(a -> w = a.getBridge().getWebView()); Thread.sleep(12000);
        d.runOnMainSync(() -> w.loadUrl("https://localhost/search?q=Titanium"));
        String hit = "document.querySelector('.track-row button.track-hit[aria-label^=Play]')";
        for (int i=0;i<60 && !"true".equals(js("location.pathname=='/search'&&!!"+hit));i++) Thread.sleep(1000);
        js("window.addEventListener('message',e=>{try{const m=JSON.parse(e.data);if(m.info&&m.info.currentTime!=null)window.__yt=m.info.currentTime+' state '+m.info.playerState}catch{}});1");
        log("before " + js("location.href+' rows '+document.querySelectorAll('.track-row').length+' '+("+hit+"||{ariaLabel:'none'}).ariaLabel"));
        js(hit + ".click();1");
        for (int i=0;i<8;i++) { Thread.sleep(5000); log("t" + (i+1)*5); }
        sh("input keyevent KEYCODE_HOME"); for (int i=0;i<4;i++) { Thread.sleep(5000); log("home" + (i+1)*5); }
        sh("input keyevent KEYCODE_SLEEP"); for (int i=0;i<3;i++) { Thread.sleep(5000); log("off" + (i+1)*5); }
    }
}
