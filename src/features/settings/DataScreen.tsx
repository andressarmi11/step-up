import { useRef, useState } from 'react';
import { IconDownload, IconFileImport, IconUpload } from '@tabler/icons-react';
import { useNavigate } from 'react-router-dom';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { fill } from '@/lib/dateLabels';
import type { Cell } from '@/domain/import/statement';
import { Screen } from '@/components/ui/Screen';
import { showToast } from '@/components/ui/Toast';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import type { BackupPreview } from '@/data/backup/exportImport';
import type { Backup } from '@/data/backup/schema';
import { isSupabaseConfigured } from '@/data/supabase/client';
import { requestSyncSoon } from '@/data/sync/useCloudSync';
import { useSession } from '@/features/auth/useSession';

/**
 * The backup code (with zod, its validator) loads only when an export or an
 * import is actually used: it was ~a third of the first download for a
 * screen most people open once a month.
 */
const backupModule = () => import('@/data/backup/exportImport');
import { ImportPreviewSheet } from './ImportPreviewSheet';
import { setAssistantCloud, setAssistantEnabled, useAssistantCloud, useAssistantEnabled } from '@/features/savings/assistant/useAssistant';
import { ControlRow, SettingsGroup, Switch, noteStyle, rowStyle, useSettingsBack } from './ui';

type Kind = 'json' | 'csv' | 'xlsx';

const EXPORTS: Array<{ kind: Kind; label: TextKey; sub: TextKey; badge: string; tint: string; run: () => Promise<unknown> }> = [
  { kind: 'json', label: 'settings.exportJSON', sub: 'set.exportJsonSub', badge: '{ }', tint: 'var(--q10)', run: async () => (await backupModule()).exportBackupJSON() },
  { kind: 'csv', label: 'settings.exportCSV', sub: 'set.exportCsvSub', badge: 'CSV', tint: 'var(--positive)', run: async () => (await backupModule()).exportTransactionsCSV() },
  { kind: 'xlsx', label: 'settings.exportExcel', sub: 'set.exportXlsxSub', badge: 'XLS', tint: 'var(--positive)', run: async () => (await backupModule()).exportBackupXLSX() },
];

/**
 * Tus datos (redesign §9e): "Exportar" (JSON, CSV, Excel, each with what
 * it's for) and "Restaurar" (import a JSON backup, confirmed with
 * ImportPreviewSheet because it replaces everything). The export and
 * import logic is the one Settings always had.
 */
export function DataScreen() {
  const t = useT();
  const back = useSettingsBack();
  const aiOn = useAssistantEnabled();
  const aiCloud = useAssistantCloud();
  // With a session the restore replaces the cloud too (see replaceCloud.ts).
  const { session } = useSession();
  const cloud = isSupabaseConfigured() && !!session;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const statementRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const [busy, setBusy] = useState<Kind | 'import' | 'statement' | null>(null);
  const [importState, setImportState] = useState<
    { status: 'idle' } | { status: 'error'; message: string } | { status: 'preview'; backup: Backup; preview: BackupPreview }
  >({ status: 'idle' });

  async function run(kind: Kind, fn: () => Promise<unknown>) {
    setBusy(kind);
    try { await fn(); } catch { showToast(t('set.exportFailed')); } finally { setBusy(null); }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const result = (await backupModule()).parseBackupFile(await file.text());
    if (!result.success) {
      setImportState({ status: 'error', message: result.error });
      return;
    }
    setImportState({ status: 'preview', backup: result.backup, preview: result.preview });
  }

  /** Importar el extracto (propuesta 10): CSV or Excel rows to the Buzón, to review like any SMS. */
  async function handleStatement(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy('statement');
    try {
      const { readStatement, parseCsv, inboxText } = await import('@/domain/import/statement');
      const table = /\.xlsx$/i.test(file.name)
        ? (await (await import('read-excel-file/browser')).readSheet(file)) as unknown as Cell[][]
        : parseCsv(await file.text());
      const rows = readStatement(table);
      if (rows.length === 0) { showToast(t('statement.none')); return; }
      const ok = await confirmAction({
        tone: 'q10', title: fill(t('statement.confirmTitle'), { n: rows.length }), body: t('statement.confirmBody'),
        confirmLabel: t('statement.confirm'),
      });
      if (!ok) return;
      const { addEntries } = await import('@/data/supabase/inbox');
      const n = await addEntries(rows.map(inboxText));
      showToast(fill(t('statement.done'), { n }));
      navigate('/revisar');
    } catch {
      showToast(t('statement.failed'));
    } finally {
      setBusy(null);
    }
  }

  async function confirmImport() {
    if (importState.status !== 'preview') return;
    setBusy('import');
    try {
      await (await backupModule()).importBackup(importState.backup, { replaceCloud: cloud });
      setImportState({ status: 'idle' });
      // The restore wrote Dexie directly, not through localRepository: ask
      // for the sync that takes its tombstones and rows up.
      if (cloud) requestSyncSoon();
    } catch {
      // The import runs in one Dexie transaction: a failure rolls it all back.
      setImportState({ status: 'error', message: t('set.importFailed') });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen title={t('settings.yourData')} subtitle={t('settings.exportAnytime')} back={back}>
      <SettingsGroup title={t('set.export')}>
        {EXPORTS.map((x) => (
          <button key={x.kind} type="button" disabled={busy === x.kind} onClick={() => run(x.kind, x.run)} style={{ ...rowStyle, minHeight: 58 }}>
            <Badge tint={x.tint}>{x.badge}</Badge>
            <span style={{ flex: 1, padding: '8px 0' }}>
              <span style={{ display: 'block', fontSize: 'var(--text-md)' }}>
                {busy === x.kind ? (x.kind === 'xlsx' ? t('settings.buildingExcel') : t('settings.exporting')) : t(x.label)}
              </span>
              <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{t(x.sub)}</span>
            </span>
            <IconDownload aria-hidden size={20} stroke={2} style={{ color: 'var(--q10)', flex: 'none' }} />
          </button>
        ))}
      </SettingsGroup>

      <SettingsGroup title={t('set.restore')} note={t('set.excelVsJson')}>
        <button type="button" onClick={() => fileInputRef.current?.click()} style={{ ...rowStyle, minHeight: 58 }}>
          <Badge tint="var(--q25)"><IconUpload size={18} stroke={2} /></Badge>
          <span style={{ flex: 1, padding: '8px 0' }}>
            <span style={{ display: 'block', fontSize: 'var(--text-md)' }}>{t('settings.import')}</span>
            <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{t('set.importSub')}</span>
          </span>
        </button>
      </SettingsGroup>
      <input ref={fileInputRef} type="file" accept="application/json" onChange={handleFileChange} style={{ display: 'none' }} />

      {/* The Buzón lives in the cloud: importing a statement needs an account. */}
      {cloud && (
        <SettingsGroup title={t('statement.title')} note={t('statement.note')}>
          <button type="button" data-testid="import-statement" disabled={busy === 'statement'} onClick={() => statementRef.current?.click()} style={{ ...rowStyle, minHeight: 58 }}>
            <Badge tint="var(--positive)"><IconFileImport size={18} stroke={2} /></Badge>
            <span style={{ flex: 1, padding: '8px 0' }}>
              <span style={{ display: 'block', fontSize: 'var(--text-md)' }}>{busy === 'statement' ? t('statement.reading') : t('statement.button')}</span>
              <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{t('statement.sub')}</span>
            </span>
          </button>
        </SettingsGroup>
      )}
      <input ref={statementRef} data-testid="statement-file" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => void handleStatement(e)} style={{ display: 'none' }} />

      <SettingsGroup title={t('ai.privacyTitle')} note={t('ai.privacyNote')}>
        <ControlRow label={t('ai.enabled')}>
          <Switch on={aiOn !== false} onChange={(on) => void setAssistantEnabled(on)} label={t('ai.enabled')} disabled={aiOn === undefined} />
        </ControlRow>
        {aiOn !== false && session && (
          <ControlRow label={t('ai.cloudSwitch')}>
            <Switch on={aiCloud === true} onChange={(on) => void setAssistantCloud(on, session.user.id)} label={t('ai.cloudSwitch')} />
          </ControlRow>
        )}
      </SettingsGroup>
      {importState.status === 'error' && (
        <p role="alert" style={{ ...noteStyle, color: 'var(--danger-text)' }}>{importState.message}</p>
      )}

      {importState.status === 'preview' && (
        <ImportPreviewSheet
          preview={importState.preview}
          onConfirm={confirmImport}
          onCancel={() => setImportState({ status: 'idle' })}
        />
      )}
    </Screen>
  );
}

function Badge({ tint, children }: { tint: string; children: React.ReactNode }) {
  return (
    <span aria-hidden style={{
      width: 34, height: 34, borderRadius: 10, background: 'var(--surface-sunken)', color: tint, flex: 'none',
      display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700,
    }}>
      {children}
    </span>
  );
}
