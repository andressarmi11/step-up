package com.stepupfinance.app;

import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * What BankNotificationService may send (audit 1.4.0 D-2, E-1), kept free of
 * Android classes so plain JUnit tests it: only the SMS app and bank apps,
 * only notices that carry the bank's word, and never a one-time code.
 */
final class BankNoticeFilter {

    private BankNoticeFilter() {}

    /** SMS apps besides the phone's default one (Telephony.Sms.getDefaultSmsPackage). */
    private static final String[] SMS_APPS = {
        "com.google.android.apps.messaging", "com.samsung.android.messaging", "com.android.mms",
        "com.android.messaging", "com.motorola.messaging", "com.oneplus.mms", "com.miui.mms",
    };

    /**
     * Pieces of the Colombian banks' app ids (smsBanks.ts). A piece, not the
     * full id, because each bank ships more than one app; WhatsApp, Gmail
     * and other chats never match.
     */
    private static final String[] BANK_APP_PIECES = {
        "bancolombia", "todo1", "nequi", "davivienda", "daviplata", "bbva", "bancodebogota",
        "grupoaval", "colpatria", "scotiabank", "bancodeoccidente", "avvillas", "bancopopular",
        "falabella", "itau", "cajasocial", "bcsc",
    };

    static boolean fromAllowedApp(String pkg, String defaultSms) {
        if (pkg == null || pkg.isEmpty()) return false;
        String p = pkg.toLowerCase(Locale.ROOT);
        if (defaultSms != null && p.equals(defaultSms.toLowerCase(Locale.ROOT))) return true;
        for (String sms : SMS_APPS) if (p.equals(sms)) return true;
        for (String piece : BANK_APP_PIECES) if (p.contains(piece)) return true;
        return false;
    }

    /**
     * The text to send, or null. The SMS says "Bancolombia: Compraste…";
     * the bank's app may only put its name in the title, so the title goes
     * first in that case.
     */
    static String match(String title, String body, String word) {
        String w = fold(word);
        if (w.length() < 4 || body == null || body.isEmpty()) return null;
        String text;
        if (fold(body).contains(w)) text = body;
        else if (fold(title).contains(w)) text = title + ": " + body;
        else return null;
        if (isSecretCode(text)) return null;
        return text.length() > 2000 ? text.substring(0, 2000) : text;
    }

    // "Tu clave dinámica es 123456", "código de verificación", "OTP".
    private static final Pattern STRONG = Pattern.compile(
        "clave (dinamica|temporal|virtual|segura)|codigo (de )?(verificacion|seguridad|confirmacion|acceso|unico)"
            + "|\\botp\\b|\\btoken\\b|(clave|codigo|contrasena|pin) es\\b|verification code");
    // Weaker words: a code unless the text is also a movement.
    private static final Pattern WEAK = Pattern.compile("\\b(clave|codigo|contrasena|password|pin)\\b");
    private static final Pattern MOVEMENT = Pattern.compile(
        "\\b(compr\\w*|pag\\w*|transfer\\w*|retir\\w*|recib\\w*|abon\\w*|consign\\w*|debit\\w*|envi\\w*)\\b");

    /** One-time codes and dynamic keys stay on the phone (E-1). */
    static boolean isSecretCode(String text) {
        String t = fold(text);
        if (STRONG.matcher(t).find()) return true;
        return WEAK.matcher(t).find() && !MOVEMENT.matcher(t).find();
    }

    /** Lowercase, no accents: "Bogotá" matches "Bogota". */
    static String fold(String s) {
        if (s == null) return "";
        return Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT).trim();
    }
}
