package com.stepupfinance.app;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.os.Parcelable;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * Android's take on the iOS SMS Shortcut (docs/APP_NATIVA.md, "Avisos del
 * banco"): with the person's "Acceso a notificaciones", every notification
 * that carries their bank's word (the SMS in Mensajes or the bank's own app)
 * goes to the ingest function with this device's key, as origen "sms". The
 * server drops what isn't a movement and duplicates, so this only filters by
 * the word. Nothing else is read or kept.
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
        Notification n = sbn.getNotification();
        if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

        SharedPreferences prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String token = prefs.getString("token", "");
        String url = prefs.getString("url", "");
        String word = fold(prefs.getString("word", ""));
        if (!prefs.getBoolean("enabled", false) || token.isEmpty() || url.isEmpty() || word.isEmpty()) return;

        Bundle extras = n.extras;
        if (extras == null) return;
        String title = str(extras.getCharSequence(Notification.EXTRA_TITLE));
        String body = lastMessage(extras);
        if (body.isEmpty()) body = str(extras.getCharSequence(Notification.EXTRA_BIG_TEXT));
        if (body.isEmpty()) body = str(extras.getCharSequence(Notification.EXTRA_TEXT));
        if (body.isEmpty()) return;

        // The SMS says "Bancolombia: Compraste…"; the bank's app may only put
        // its name in the title, so the title goes first in that case.
        String text;
        if (fold(body).contains(word)) text = body;
        else if (fold(title).contains(word)) text = title + ": " + body;
        else return;
        if (text.length() > 2000) text = text.substring(0, 2000);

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

    /** Lowercase, no accents: "Bogotá" matches "Bogota". */
    static String fold(String s) {
        if (s == null) return "";
        return Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT).trim();
    }
}
