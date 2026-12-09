/**
 * The column names and values of the Excel/CSV exports, in English (T-3).
 *
 * They live here and not in texts.ts on purpose: they're only needed when
 * someone exports, so they load with the export (lazy) instead of riding in
 * the initial bundle and in the push text bundle. Spanish is the key.
 */
import { periodLabelLanguage } from '@/i18n/periodLabels';

const EN: Record<string, string> = {
  Fecha: 'Date', Tipo: 'Type', Concepto: 'Description', Categoría: 'Category', Método: 'Method',
  Estado: 'Status', Valor: 'Amount', 'Se paga el': 'Paid on', 'Sale la plata': 'Money leaves', Cuota: 'Installment', Notas: 'Notes',
  Ingreso: 'Income', Gasto: 'Expense',
  Pagado: 'Paid', Pendiente: 'Pending', Programado: 'Scheduled', Cancelado: 'Cancelled',
  Débito: 'Debit', Crédito: 'Credit', Efectivo: 'Cash', Transferencia: 'Transfer',
  Nombre: 'Name', Ícono: 'Icon', 'Aplica a': 'Applies to', Archivada: 'Archived',
  Gastos: 'Expenses', Ingresos: 'Income', Ambos: 'Both', Sí: 'Yes', No: 'No',
  'Día de corte': 'Statement day', 'Día de pago': 'Payment day', Cupo: 'Credit limit',
  Año: 'Year', Mes: 'Month', Monto: 'Amount',
  Frecuencia: 'Frequency', Día: 'Day', Activa: 'Active', Desde: 'From', Hasta: 'Until', Patrón: 'Pattern',
  Mensual: 'Monthly', Quincenal: 'Every two weeks', Semanal: 'Weekly', Anual: 'Yearly', Personalizada: 'Custom',
  Movimiento: 'Transaction', Cuándo: 'When', Ajuste: 'Setting', Moneda: 'Currency',
  'Días de pago': 'Pay days', Tema: 'Theme', Exportado: 'Exported',
  Movimientos: 'Transactions', Categorías: 'Categories', 'Métodos de pago': 'Payment methods',
  Presupuestos: 'Budgets', Recurrentes: 'Recurring', Recordatorios: 'Reminders', Configuración: 'Settings',
  de: 'of',
};

/** The export label in the app's language. */
export function exportLabel(es: string): string {
  return periodLabelLanguage() === 'en' ? (EN[es] ?? es) : es;
}
