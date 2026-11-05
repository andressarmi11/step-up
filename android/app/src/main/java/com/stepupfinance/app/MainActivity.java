package com.stepupfinance.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BankNotificationsPlugin.class);
        asShareLink(getIntent());
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        asShareLink(intent);
        super.onNewIntent(intent);
    }

    /**
     * "Compartir a Step up": text shared from another app (a bank SMS) becomes
     * the link https://stepup-finance.com/?compartir=<text>, which the web app
     * already opens (appUrlOpen) and puts in Por revisar.
     */
    private static void asShareLink(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null || text.trim().isEmpty()) return;
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse("https://stepup-finance.com/").buildUpon()
            .appendQueryParameter("compartir", text.trim()).build());
    }
}
