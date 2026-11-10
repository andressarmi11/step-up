#!/usr/bin/env node
/**
 * Builds the two shared Shortcuts (docs/ATAJOS_IOS.md, "One-tap install")
 * as .shortcut files, so nobody has to assemble them by hand in Atajos:
 *
 *   Step Up · SMS      receives the message text and POSTs it to ingest.
 *   Step Up · Dictado  dictates, then POSTs the dictated text.
 *
 * Neither carries a key: an import question asks for it when the Shortcut
 * is added, and the app has just copied it to the clipboard.
 *
 * iOS only imports signed files, and signing only runs on a Mac. On a Mac,
 * `npm run shortcuts` builds, signs and opens both; elsewhere it only builds,
 * and these are the signing steps:
 *
 *   node scripts/build-shortcuts.mjs            # reads VITE_SUPABASE_URL from .env / .env.local
 *   cd shortcuts/out
 *   shortcuts sign --mode anyone -i "Step Up SMS.shortcut" -o "signed/Step Up SMS.shortcut"
 *   shortcuts sign --mode anyone -i "Step Up Dictado.shortcut" -o "signed/Step Up Dictado.shortcut"
 *
 * Then open each signed file, Add Shortcut, Share → Copy iCloud Link, and
 * put the links in SHORTCUT_LINKS (src/features/settings/InstallShortcuts.tsx).
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';

function envValue(name) {
  if (process.env[name]) return process.env[name];
  for (const file of ['.env.local', '.env']) {
    if (!existsSync(file)) continue;
    const line = readFileSync(file, 'utf8').split('\n').find((l) => l.startsWith(`${name}=`));
    const value = line?.slice(name.length + 1).trim().replace(/^["']|["']$/g, '');
    if (value) return value;
  }
  return '';
}

const base = envValue('VITE_SUPABASE_URL');
if (!base) {
  console.error('Falta VITE_SUPABASE_URL (en .env, .env.local o el entorno).');
  process.exit(1);
}
const INGEST_URL = `${base.replace(/\/$/, '')}/functions/v1/ingest`;
const KEY_QUESTION = 'Pega tu clave de Step up (la app ya la copió)';

/* ───────────── XML plist ───────────── */

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function plist(value, indent = '') {
  const next = `${indent}\t`;
  if (typeof value === 'string') return `${indent}<string>${esc(value)}</string>`;
  if (typeof value === 'boolean') return `${indent}<${value}/>`;
  if (typeof value === 'number') return Number.isInteger(value) ? `${indent}<integer>${value}</integer>` : `${indent}<real>${value}</real>`;
  if (Array.isArray(value)) {
    if (!value.length) return `${indent}<array/>`;
    return `${indent}<array>\n${value.map((v) => plist(v, next)).join('\n')}\n${indent}</array>`;
  }
  const entries = Object.entries(value);
  if (!entries.length) return `${indent}<dict/>`;
  return `${indent}<dict>\n${entries.map(([k, v]) => `${next}<key>${esc(k)}</key>\n${plist(v, next)}`).join('\n')}\n${indent}</dict>`;
}

const document = (root) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n${plist(root)}\n</plist>\n`;

/* ───────────── Shortcut building blocks ───────────── */

/** A text field: plain, or a single variable (U+FFFC is where it goes). */
const variable = (attachment) => ({
  Value: { string: '￼', attachmentsByRange: { '{0, 1}': attachment } },
  WFSerializationType: 'WFTextTokenString',
});
/**
 * An action's input (WFInput) is a single variable, not text: a text token
 * there showed as a bare "Input" on iOS 26, and an unset input takes the
 * previous action's output (the key), so the key went out as the SMS text.
 */
const attachment = (value) => ({ Value: value, WFSerializationType: 'WFTextTokenAttachment' });
const shortcutInput = () => attachment({ Type: 'ExtensionInput' });

/** The key's output gets its own name, so no other "Text" can be mistaken for it. */
const KEY_NAME = 'Clave';

function keyText(uuid) {
  return {
    WFWorkflowActionIdentifier: 'is.workflow.actions.gettext',
    // A text token, the way Atajos itself saves a Text action: the import
    // question writes the answer into it.
    WFWorkflowActionParameters: {
      UUID: uuid,
      CustomOutputName: KEY_NAME,
      WFTextActionText: { Value: { string: 'PEGA_TU_CLAVE', attachmentsByRange: {} }, WFSerializationType: 'WFTextTokenString' },
    },
  };
}

/**
 * URL Encode's input is a text field ("Encode [Text]"), so it takes a text
 * token: an attachment there left it unset on iOS 26 (grey "Text").
 */
function urlEncode(uuid, from) {
  const input = variable(from.attachment ?? { Type: 'ActionOutput', OutputUUID: from.uuid, OutputName: from.name });
  return {
    WFWorkflowActionIdentifier: 'is.workflow.actions.urlencode',
    WFWorkflowActionParameters: { UUID: uuid, WFInput: input },
  };
}

/**
 * The same GET the hand-built Shortcuts use (and that works on a real
 * iPhone): ingest?origen=…&token=[key]&texto=[URL-encoded text].
 */
function send(keyUuid, encodedUuid, origen, via = '') {
  const head = `${INGEST_URL}?origen=${origen}${via ? `&via=${via}` : ''}&token=`;
  const middle = '&texto=';
  const string = `${head}\uFFFC${middle}\uFFFC`;
  return {
    WFWorkflowActionIdentifier: 'is.workflow.actions.downloadurl',
    WFWorkflowActionParameters: {
      UUID: randomUUID().toUpperCase(),
      WFURL: {
        Value: {
          string,
          attachmentsByRange: {
            [`{${head.length}, 1}`]: { Type: 'ActionOutput', OutputUUID: keyUuid, OutputName: KEY_NAME },
            [`{${head.length + 1 + middle.length}, 1}`]: { Type: 'ActionOutput', OutputUUID: encodedUuid, OutputName: 'URL Encoded Text' },
          },
        },
        WFSerializationType: 'WFTextTokenString',
      },
      WFHTTPMethod: 'GET',
    },
  };
}

function shortcut(actions, keyActionIndex, { acceptsInput }) {
  return {
    WFWorkflowClientVersion: '2302.0.4',
    WFWorkflowMinimumClientVersion: 900,
    WFWorkflowMinimumClientVersionString: '900',
    WFWorkflowIcon: { WFWorkflowIconStartColor: 4282601983, WFWorkflowIconGlyphNumber: 59511 },
    WFWorkflowActions: actions,
    // SIN_PREGUNTA=1 leaves the question out, to add it by hand in Atajos
    // (Details → Import Questions) if a version of Atajos rejects this one.
    WFWorkflowImportQuestions: process.env.SIN_PREGUNTA ? [] : [
      { ActionIndex: keyActionIndex, Category: 'Parameter', DefaultValue: 'PEGA_TU_CLAVE', ParameterKey: 'WFTextActionText', Text: KEY_QUESTION },
    ],
    // Every type, like the hand-built Shortcut that works: the message
    // automation hands over a Message, and a Text-only Shortcut drops it
    // (texto came empty).
    WFWorkflowInputContentItemClasses: acceptsInput ? ANY_INPUT : [],
    WFWorkflowHasShortcutInputVariables: acceptsInput,
    WFWorkflowTypes: acceptsInput ? ['ActionExtension'] : [],
    WFWorkflowOutputContentItemClasses: [],
    WFQuickActionSurfaces: [],
  };
}

const ANY_INPUT = [
  'WFAppContentItem', 'WFAppStoreAppContentItem', 'WFArticleContentItem', 'WFContactContentItem', 'WFDateContentItem',
  'WFEmailAddressContentItem', 'WFFolderContentItem', 'WFGenericFileContentItem', 'WFImageContentItem', 'WFiTunesProductContentItem',
  'WFLocationContentItem', 'WFDCMapsLinkContentItem', 'WFAVAssetContentItem', 'WFPDFContentItem', 'WFPhoneNumberContentItem',
  'WFRichTextContentItem', 'WFSafariWebPageContentItem', 'WFStringContentItem', 'WFURLContentItem',
];

/* ───────────── The two Shortcuts ───────────── */

const uuid = () => randomUUID().toUpperCase();

// SMS: key, the message text (Get Text from Input), joined, encoded, sent.
const smsKey = uuid(), smsText = uuid(), smsJoined = uuid(), smsClean = uuid(), smsEncoded = uuid();
const smsEncodedInput = uuid(), smsEncodedContent = uuid();
// The message's text first, the key after: nothing before the text can
// leak into it.
// Combine Text (2026-11-10): iOS can hand the message over in pieces
// (split before "$30,000.00" or after "recibiste una transferencia"), and
// a list in the URL sent only the first one, without the amount. Joined
// with spaces it is one text again; a single piece passes as it was.
// Wait first (2026-11-10): the same SMS arrived whole one time and cut the
// next, so iOS seems to start the automation before a long SMS (several
// parts) is fully in. A few seconds let the rest of the message land.
const sms = shortcut([
  { WFWorkflowActionIdentifier: 'is.workflow.actions.delay', WFWorkflowActionParameters: { WFDelayTime: 4 } },
  { WFWorkflowActionIdentifier: 'is.workflow.actions.detect.text', WFWorkflowActionParameters: { UUID: smsText, WFInput: shortcutInput() } },
  {
    WFWorkflowActionIdentifier: 'is.workflow.actions.text.combine',
    WFWorkflowActionParameters: { UUID: smsJoined, WFTextSeparator: 'Spaces', text: attachment({ Type: 'ActionOutput', OutputUUID: smsText, OutputName: 'Text' }) },
  },
  // Replace anything that isn't a letter, digit, punctuation, symbol or a
  // plain space (2026-11-10): the server got "…recibiste una" and nothing
  // after it, not even the rest of the diagnostic text, so some invisible
  // character in the message cut the whole URL there.
  {
    WFWorkflowActionIdentifier: 'is.workflow.actions.text.replace',
    WFWorkflowActionParameters: {
      UUID: smsClean,
      WFInput: variable({ Type: 'ActionOutput', OutputUUID: smsJoined, OutputName: 'Combined Text' }),
      WFReplaceTextRegularExpression: true,
      WFReplaceTextCaseSensitive: false,
      WFReplaceTextFind: '[^\\p{L}\\p{N}\\p{P}\\p{S} ]',
      WFReplaceTextReplace: ' ',
    },
  },
  urlEncode(smsEncoded, { uuid: smsClean, name: 'Updated Text' }),
  // Two more readings of the same message (2026-11-10): the Shortcut Input
  // itself and its Content property. Each goes in its own request; ingest
  // keeps the longest and drops the rest (one SMS, one inbox entry).
  urlEncode(smsEncodedInput, { attachment: { Type: 'ExtensionInput' } }),
  urlEncode(smsEncodedContent, { attachment: { Type: 'ExtensionInput', Aggrandizements: [{ Type: 'WFPropertyVariableAggrandizement', PropertyName: 'Content' }] } }),
  keyText(smsKey),
  send(smsKey, smsEncoded, 'sms', 'texto'),
  send(smsKey, smsEncodedInput, 'sms', 'entrada'),
  send(smsKey, smsEncodedContent, 'sms', 'contenido'),
], 7, { acceptsInput: true });

// Dictation: dictate, encoded, key, sent.
const dictated = uuid(), dictationKey = uuid(), dictationEncoded = uuid();
const dictation = shortcut([
  { WFWorkflowActionIdentifier: 'is.workflow.actions.dictatetext', WFWorkflowActionParameters: { UUID: dictated } },
  urlEncode(dictationEncoded, { uuid: dictated, name: 'Dictated Text' }),
  keyText(dictationKey),
  send(dictationKey, dictationEncoded, 'dictado'),
], 2, { acceptsInput: false });

// DIAG=1 (2026-11-10): a diagnostic SMS Shortcut that sends the message
// two ways in one text, "A: <Get Text from Input> ||| B: <Shortcut Input>",
// to see which one iOS doesn't cut (bank SMS lose their end when they carry
// a date with time). Not shipped: signed on the Mac and installed by hand.
if (process.env.DIAG) {
  const k = uuid(), a = uuid(), both = uuid(), enc = uuid();
  const head = 'A: ', mid = ' ||| B: ';
  const diag = shortcut([
    { WFWorkflowActionIdentifier: 'is.workflow.actions.detect.text', WFWorkflowActionParameters: { UUID: a, WFInput: shortcutInput() } },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.gettext',
      WFWorkflowActionParameters: {
        UUID: both,
        WFTextActionText: {
          Value: {
            string: `${head}\uFFFC${mid}\uFFFC`,
            attachmentsByRange: {
              [`{${head.length}, 1}`]: { Type: 'ActionOutput', OutputUUID: a, OutputName: 'Text' },
              [`{${head.length + 1 + mid.length}, 1}`]: { Type: 'ExtensionInput' },
            },
          },
          WFSerializationType: 'WFTextTokenString',
        },
      },
    },
    urlEncode(enc, { uuid: both, name: 'Text' }),
    keyText(k),
    send(k, enc, 'sms'),
  ], 3, { acceptsInput: true });
  mkdirSync('shortcuts/out', { recursive: true });
  writeFileSync('shortcuts/out/Step Up SMS.shortcut', document(diag));
  console.log('Diagnóstico: shortcuts/out/Step Up SMS.shortcut');
  process.exit(0);
}

mkdirSync('shortcuts/out', { recursive: true });
writeFileSync('shortcuts/out/Step Up SMS.shortcut', document(sms));
writeFileSync('shortcuts/out/Step Up Dictado.shortcut', document(dictation));
console.log(`Listo (ingest: ${INGEST_URL}):\n  shortcuts/out/Step Up SMS.shortcut\n  shortcuts/out/Step Up Dictado.shortcut`);

// On a Mac, sign both (iOS only imports signed files) and open them, so the
// only thing left is Add Shortcut → Share → Copy iCloud Link.
if (process.platform === 'darwin') {
  mkdirSync('shortcuts/out/signed', { recursive: true });
  for (const name of ['Step Up SMS', 'Step Up Dictado']) {
    const signed = `shortcuts/out/signed/${name}.shortcut`;
    execFileSync('shortcuts', ['sign', '--mode', 'anyone', '-i', `shortcuts/out/${name}.shortcut`, '-o', signed], { stdio: 'inherit' });
    execFileSync('open', [signed]);
  }
  console.log('Firmados y abiertos en Atajos: dale "Agregar atajo" a cada uno, luego Compartir → Copiar enlace de iCloud.');
}
