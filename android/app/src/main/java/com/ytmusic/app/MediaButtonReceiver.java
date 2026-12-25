package com.ytmusic.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Media buttons pressed while Rem's session is not active. OriginOS also shows
 * only sessions that name such a receiver on the Origin Island.
 */
public class MediaButtonReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        RemMediaService.handleMediaButton(intent);
    }
}
