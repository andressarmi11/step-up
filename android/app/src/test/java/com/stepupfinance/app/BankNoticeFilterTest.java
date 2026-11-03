package com.stepupfinance.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Audit 1.4.0 D-2, D-3, E-1, F-2: what leaves the phone. */
public class BankNoticeFilterTest {

    @Test
    public void onlySmsAndBankApps() {
        assertTrue(BankNoticeFilter.fromAllowedApp("com.google.android.apps.messaging", null));
        assertTrue(BankNoticeFilter.fromAllowedApp("com.example.sms", "com.example.sms"));
        assertTrue(BankNoticeFilter.fromAllowedApp("com.todo1.mobile", null));
        assertTrue(BankNoticeFilter.fromAllowedApp("com.nequi.MobileApp", null));
        assertFalse(BankNoticeFilter.fromAllowedApp("com.whatsapp", "com.google.android.apps.messaging"));
        assertFalse(BankNoticeFilter.fromAllowedApp("com.google.android.gm", null));
        assertFalse(BankNoticeFilter.fromAllowedApp("", null));
    }

    @Test
    public void matchesTheWordInBodyOrTitle() {
        String sms = "Bancolombia: Compraste $50.000,00 en EXITO con tu T.Deb *1234";
        assertEquals(sms, BankNoticeFilter.match("891333", sms, "Bancolombia"));
        assertEquals("Nequi: Recibiste $20.000", BankNoticeFilter.match("Nequi", "Recibiste $20.000", "nequi"));
        assertEquals("Banco de Bogotá compra $1", BankNoticeFilter.match("", "Banco de Bogotá compra $1", "Banco de Bogota"));
        assertNull(BankNoticeFilter.match("Ana", "Hola, ¿vienes?", "Bancolombia"));
    }

    @Test
    public void shortWordsMatchNothing() {
        assertNull(BankNoticeFilter.match("", "a compra de $5.000", "a"));
        assertNull(BankNoticeFilter.match("", "de compra de $5.000", "de"));
        assertNull(BankNoticeFilter.match("", "Compra $5.000", ""));
    }

    @Test
    public void oneTimeCodesStayOnThePhone() {
        assertNull(BankNoticeFilter.match("", "Bancolombia: tu clave dinámica es 123456", "Bancolombia"));
        assertNull(BankNoticeFilter.match("", "Bancolombia: Tu clave dinamica para la transferencia es 482910", "Bancolombia"));
        assertNull(BankNoticeFilter.match("", "Davivienda: codigo de verificacion 9911", "Davivienda"));
        assertNull(BankNoticeFilter.match("", "Nequi: Tu OTP es 5521", "Nequi"));
        assertNull(BankNoticeFilter.match("", "BBVA: Tu código es 772211. No lo compartas", "BBVA"));
        assertNull(BankNoticeFilter.match("", "Bancolombia: Tu clave 1234 vence hoy", "Bancolombia"));
    }

    @Test
    public void movementsThatMentionTheKeyStillGo() {
        String sms = "Bancolombia: Compraste $50.000 en EXITO. Si no la reconoces, cambia tu clave";
        assertEquals(sms, BankNoticeFilter.match("", sms, "Bancolombia"));
    }

    @Test
    public void longTextIsCut() {
        StringBuilder b = new StringBuilder("Bancolombia: Compraste $1 ");
        while (b.length() < 2500) b.append('x');
        assertEquals(2000, BankNoticeFilter.match("", b.toString(), "Bancolombia").length());
    }
}
