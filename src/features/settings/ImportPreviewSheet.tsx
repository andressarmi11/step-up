import type { BackupPreview } from '@/data/backup/exportImport';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { useT } from '@/i18n/language';

/** What the backup holds, then the red "replace everything" confirmation (DIALOGOS.md). */
export function ImportPreviewSheet({ preview, onConfirm, onCancel }: {
  preview: BackupPreview;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  const row = (n: number, one: Parameters<typeof t>[0], many: Parameters<typeof t>[0]) => ({ label: t(n === 1 ? one : many), value: n });
  return (
    <ConfirmSheet
      options={{
        tone: 'neg',
        title: t('import.confirmLabel'),
        body: <>{t('set.importThis')} <strong>{t('import.replacesEverything')}</strong> {t('import.cannotUndo')}</>,
        rows: [
          row(preview.transactions, 'set.importTransactionsOne', 'set.importTransactions'),
          row(preview.categories, 'import.categoriesOne', 'import.categories'),
          row(preview.paymentMethods, 'import.paymentMethodsOne', 'import.paymentMethods'),
          row(preview.recurringRules, 'import.recurringRulesOne', 'import.recurringRules'),
          row(preview.budgets, 'set.importBudgetsOne', 'set.importBudgets'),
        ],
        confirmLabel: t('import.confirmReplace'),
      }}
      onResult={(choice) => (choice ? onConfirm() : onCancel())}
    />
  );
}
