# Automating with iOS Shortcuts

How to log expenses and income from the iPhone without opening the app
and navigating to the form.

## First things first: why a link isn't enough

A Shortcut that opens an `https://…` link **lands in Safari**, not in
the installed app — iOS doesn't know how to route a URL into a web app
on the home screen. And Safari has its own storage, so the expense
ends up on the wrong side.

That's why there's a path that **doesn't open a link**: the Shortcut
sends the text to your inbox, and the app shows it to you for
confirmation. For bank SMS this is better than opening anything: it
doesn't interrupt you, doesn't switch apps, doesn't ask for anything.
And if you also want the app to open, the Shortcut opens it with the
**Open App** action — which does understand installed web apps.

You need to have an account ([CUENTA.md](CUENTA.md)): the inbox is
tied to your account, not to the browser.

---

## The short way: send it the phrase and let the app understand it

```
https://andressarmi11.github.io/step-up/movimientos?texto=TU%20FRASE
```

The app interprets Spanish: it pulls out the amount, the date, the
payment method, and the description, and suggests a category. The
Shortcut doesn't need to build anything.

| You send it | It understands |
|---|---|
| `gasté 45 mil en el almuerzo` | Expense, $45,000, Lunch, today, Food |
| `pagué 120 mil de mercado con la tarjeta` | Expense, $120,000, Groceries, Credit card |
| `me llegaron 2 millones de nómina` | Income, $2,000,000, Payroll |
| `gasté 20 mil en uber ayer` | Expense, $20,000, Uber, yesterday, Transportation |
| `cuarenta y cinco mil en cine` | Expense, $45,000, Movies, Entertainment |

It understands amounts the way people actually say them: `45000`,
`45.000`, `45 mil`, `45k`, `45 lucas`, `cuarenta y cinco mil`,
`1.2 millones`, `dos millones y medio`.

**And it learns.** If you correct the category once, the next time you
mention that same description it already comes out right — it comes
from your own history, not a fixed list.

---

## The long way: field by field

If you'd rather have the Shortcut build each value itself:

```
https://andressarmi11.github.io/step-up/movimientos?nuevo=1&tipo=ingreso
```

| Parameter   | What it does                                | Values                   |
|-------------|----------------------------------------------|--------------------------|
| `nuevo=1`   | Opens the empty form.                        | `1`                      |
| `tipo`      | If you don't set it, expense.                | `ingreso` \| `gasto`     |
| `monto`     | Optional. Digits only.                       | `3000000`                |
| `concepto`  | Optional, URL-encoded.                       | `Sueldo`, `Mercado%20D1` |
| `fecha`     | Optional. If you don't set it, today.        | `2026-09-18`             |
| `pagado=1`  | Marks it as already received / already paid. | `1`                      |

**The link above deliberately doesn't carry an amount**: the Shortcut
appends it at the end. If you'd rather the app ask for it, don't send
`monto` and the form opens ready for you to type it.

> The form opens pre-filled and you tap **Save**. That tap is
> deliberate: a Shortcut reading a bank SMS can misread the amount,
> and a money entry written with nobody looking at it is worse than
> typing it yourself.

---

## Shortcut 1 — Dictate an expense

The most useful one, and it's three steps:

1. **Shortcuts** → **+**.
2. Add **Dictate Text** (Language: Spanish).
3. Add **Text** and paste, putting the *Dictated Text* variable at the end:

   ```
   https://andressarmi11.github.io/step-up/movimientos?texto=[Dictated Text]
   ```

4. Add **Open URLs** with that text.
5. Name it **Log expense**.

Now you say *"Hey Siri, log expense"*, talk normally, and the app opens
the form already filled in.

It also works from the Shortcuts widget or with **Back Tap** (Settings
→ Accessibility → Touch → Back Tap).

> Inside the app you can also speak: the **+** button → **Tell the
> app** has a microphone. No Shortcuts needed there.

**Variant that opens the installed app** (instead of Safari): instead
of *Open URLs*, use **Get Contents of URL** with the dictation address
you copied from Settings, dragging the *Dictated Text* variable to the
end. Then add **Open App** → *Step up*. The transaction is already
waiting for you in the inbox.

---

## Shortcut 2 — From the bank's SMS, without opening anything

**What iOS actually allows and what it doesn't.** No app can read your
messages: iOS doesn't expose that, not to apps and not to Shortcuts.
The only thing possible is an **automation that triggers when a
message arrives** and receives that message. It's automatic from
there on, but the trigger is the SMS arriving, not an app reading your
inbox.

### Before that: get your key

The key comes from **Step up**, meaning your own app — not from
Shortcuts or the Supabase panel.

1. Open <https://andressarmi11.github.io/step-up/> (or the home screen
   icon, if you've already installed it).
2. Sign in with your email and password.
3. **Settings** tab, the last one on the bottom bar.
4. Scroll down to **Automations (Shortcuts)** — it's below *Your
   account*.
5. Tap **Generate key**.

It's shown **only once**: tap **Copiar** to copy the key. Since 1.32.0
(audit 2026-11-15 SEC-4) a hand-built Shortcut sends a **POST with JSON**,
so the key and the SMS never ride in the URL (edge logs, Shortcut
history). Under *Armar el Atajo a mano* the app shows the address and the
fields:

```
Get Contents of URL  https://…/functions/v1/ingest
  Method        POST
  Request Body  JSON
    origen = sms          (or dictado)
    token  = mf_TU_CLAVE
    texto  = [Shortcut Input / Dictated Text]
```

ingest still accepts the old `GET …?origen=sms&token=…&texto=`, so a
Shortcut built that way keeps working; the one-tap Shortcuts below still
use it until they're rebuilt, signed on a Mac and re-linked.

That key is **only** useful for dropping text into your inbox: it
doesn't read your transactions, doesn't read your settings, doesn't
delete anything. If it leaks, the worst that can happen is someone
writes junk into your inbox, which you'll see before confirming it.
Generating a new one invalidates the previous one.

> Easier: [One-tap install](#one-tap-install) does all of this except
> the automation trigger.

### The automation

1. Shortcuts → **Automation** tab → **+** → **Message**.
2. **Sender**: your bank's number or short name.
   **Contains**: a word that always shows up (`Compra`, `Pagaste`,
   `Recibiste`).
3. Actions:
   - **Get Text from Input** (the message body).
   - **Get Contents of URL**: paste the address you copied and
     **drag the *Text* variable** from the previous step to the end.

     That's it: don't touch the method, the body, or any JSON fields.
     The action defaults to GET and that's correct.
4. Turn on **Run Immediately**.

Done. The Shortcut opens nothing. The next time you open the app
you'll see **"1 transaction arrived on its own"** at the top, you
review it and log it with one tap.

**No regular expression needed**: you pass it the raw SMS and the app
interprets it. It already recognizes the typical formats:

```
Bancolombia le informa Compra por $145.000 en EXITO 18/09/2026 14:32
Nequi: Pagaste $12.500 a RAPPI
Bancolombia: Recibiste $2.800.000 por NOMINA
```

It pulls out the amount, the merchant, the date from the message, and
whether it was a purchase or a deposit. The bank's name doesn't end up
as the description.

> The confirmation tap is deliberate: the amount was written by your
> bank in a format that can change without notice. A money entry that
> goes in without anyone looking at it is worse than typing it
> yourself.

### If you also want the app to open

Add the **Open App** action at the end of the Shortcut and pick *Step
up*. That action does understand web apps installed on the home
screen (links don't). The app opens with the transaction already
waiting for you in the inbox.

If *Step up* doesn't show up in the list, you haven't installed it
yet: Safari → **Share** → **Add to Home Screen**.

## One-tap install

**Settings → iOS Shortcuts → Install with one tap** installs the ready-made
dictation and SMS Shortcuts:

1. **Install** creates a key for that Shortcut and copies it.
2. **Download Shortcut** downloads the signed Shortcut the app serves
   (`public/atajos`). Opening it from **Files → Downloads** opens Shortcuts;
   **Add Shortcut** asks for the key (an *import question*) and you paste
   it. The dictation Shortcut is ready right there. (iOS rejects
   `shortcuts://import-shortcut` for files that aren't iCloud links.)
3. For the SMS one, the app then asks which bank sends your SMS and shows
   the automation steps with that bank's word: **Automation → + → Message →
   Message Contains "Bancolombia" → Run Immediately → Step Up SMS**. Picking
   *New Blank Automation* instead saves an empty automation ("contains no
   actions"). If you switch banks, you only change that word.

Each installed Shortcut has **its own key** (`ingest_tokens.label`), so
installing one doesn't break the other. *Generate a new key* in the key
card still revokes all of them.

What iOS doesn't allow, and why one step stays manual:

- **A shared Shortcut** is the same file for everybody, so it can't
  carry a key: the key goes in on import.
- **Signed `.shortcut` files** per user would need `shortcuts sign`,
  which only runs on a Mac.
- **Personal automations** (the SMS trigger) **can't be shared or
  imported**. It's an Apple decision, so the app walks you through it.

The files are set in `src/features/settings/InstallShortcuts.tsx`
(`SHORTCUT_FILES`). The Shortcut is named after its file.

### Building the shared Shortcuts (maintainer)

`scripts/build-shortcuts.mjs` writes both (`shortcuts/out/`, ignored by
git) with the same actions as the hand-built ones: the key in a Text
action with an import question, the text URL-encoded, and a GET to
`ingest?origen=…&token=…&texto=…`. iOS only imports signed files, and
signing only runs on a Mac. There, `npm run shortcuts` builds, signs and
opens both. By hand:

```
node scripts/build-shortcuts.mjs
cd shortcuts/out && mkdir -p signed
shortcuts sign --mode anyone -i "Step Up SMS.shortcut" -o "signed/Step Up SMS.shortcut"
shortcuts sign --mode anyone -i "Step Up Dictado.shortcut" -o "signed/Step Up Dictado.shortcut"
```

Copy the two signed files to `public/atajos/` with those names. On macOS
the import dialog may keep asking the question; the files are still
fine, so test the install on an iPhone.

Known on iOS 26 (2026-10-13):

- **Add Shortcut can loop on the import question.** Tapping *Add
  Shortcut* and then *Skip Setup* keeps the pasted key.
- **The SMS Shortcut must accept every input type.** The message
  automation hands over a Message, not Text; a Text-only Shortcut drops it
  and ingest gets an empty `texto` (400 "Falta el texto"). The builder
  sets all types (`ANY_INPUT`).
- **Debugging:** each automation run shows in the `ingest` function logs
  (Supabase → Logs, or `query_logs` on `function_edge_logs`) with its
  status: 401 is a revoked key, 400 with an empty `texto` is the input type.

---

## Shortcut 3 — One-tap fixed expense

For things you always spend the same amount on:

```
https://andressarmi11.github.io/step-up/movimientos?texto=pasaje%2012%20mil
```

A single **Open URLs** step. Set it as a widget and it's one tap.

---

## Why it doesn't use artificial intelligence

The interpretation runs **on your phone, offline and at no cost**.
There's no language model and no API call.

That's deliberate: for money, an interpretation that can change on its
own between two runs isn't what you want. And an API key can't live in
the code of a public website without being exposed.

What the app learns, it learns from **your** history: every time you
save, it remembers which category and which method you used for that
description.

If someday the list of phrases falls short, the path forward would be
a Supabase Edge Function that talks to a model — the key stays on the
server side. It has a per-use cost and needs internet; that's why it's
not the starting point.
