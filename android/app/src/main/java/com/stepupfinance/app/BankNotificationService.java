package com.stepupfinance.app;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.os.Parcelable;
import android.provider.Telephony;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * Android's take on the iOS SMS Shortcut (docs/APP_NATIVA.md, "Avisos del
 * banco"): with the person's "Acceso a notificaciones", the notifications of
 * the SMS app and the bank apps that carry their bank's word go to the
 * ingest function with this device's key, as origen "sms". One-time codes
 * stay on the phone (BankNoticeFilter). The server drops what isn't a
 * movement and duplicates. Nothing else is read or kept.
 */
public class BankNotificationService extends NotificationListenerService {

    static final String PREFS = "stepup.bankNotifications";
    private static final ExecutorService POOL = Executors.newSingleThreadExecutor();
    // Messaging apps re-post the same notification when it's updated.
    private static String lastText = "";
    private static long lastAt = 0;

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || getPackageName().equals(sbn.getPackageName())) return;
        // Only the SMS app and the bank apps: never WhatsApp, Gmail… (audit D-2).
        String defaultSms = null;
        try { defaultSms = Telephony.Sms.getDefaultSmsPackage(this); } catch (Exception ignored) { /* no telephony */ }
        if (!BankNoticeFilter.fromAllowedApp(sbn.getPackageName(), defaultSms)) return;
        Notification n = sbn.getNotification();
        if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

        SharedPreferences prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String token = prefs.getString("token", "");
        String url = prefs.getString("url", "");
        String word = prefs.getString("word", "");
        if (!prefs.getBoolean("enabled", false) || token.isEmpty() || url.isEmpty()) return;

        Bundle extras = n.extras;
        if (extras == null) return;
        String title = str(extras.getCharSequence(Notification.EXTRA_TITLE));
        String body = lastMessage(extras);
        if (body.isEmpty()) body = str(extras.getCharSequence(Notification.EXTRA_BIG_TEXT));
        if (body.isEmpty()) body = str(extras.getCharSequence(Notification.EXTRA_TEXT));
        if (body.isEmpty()) return;

        String text = BankNoticeFilter.match(title, body, word);
        if (text == null) return;

        synchronized (BankNotificationService.class) {
            long now = System.currentTimeMillis();
            if (text.equals(lastText) && now - lastAt < 120_000) return;
            lastText = text;
            lastAt = now;
        }
        final String toSend = text;
        POOL.execute(() -> send(url, token, toSend));
    }

    /** Mensajes (MessagingStyle) keeps each SMS in EXTRA_MESSAGES: the newest one. */
    private static String lastMessage(Bundle extras) {
        Parcelable[] messages = extras.getParcelableArray(Notification.EXTRA_MESSAGES);
        if (messages == null || messages.length == 0) return "";
        Parcelable last = messages[messages.length - 1];
        return last instanceof Bundle ? str(((Bundle) last).getCharSequence("text")) : "";
    }

    private static void send(String url, String token, String text) {
        HttpURLConnection conn = null;
        try {
            JSONObject json = new JSONObject();
            json.put("token", token);
            json.put("texto", text);
            json.put("origen", "sms");
            byte[] body = json.toString().getBytes(StandardCharsets.UTF_8);
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(10_000);
            conn.setReadTimeout(15_000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json");
            try (OutputStream out = conn.getOutputStream()) {
                out.write(body);
            }
            conn.getResponseCode();
        } catch (Exception ignored) {
            // No network: this one is lost, like a Shortcut without signal.
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String str(CharSequence s) {
        return s == null ? "" : s.toString().trim();
    }

}
