/**
 * Reglas del Buzón (migration 0072): "si el comercio dice RAPPI, es
 * Domicilios con la Visa". Cloud only, like the inbox they act on: without
 * an account there's no Buzón. RLS keeps each person to their own rules.
 */
import { getSupabase } from './client';

export interface InboxRule {
  id: string;
  /** Normalized merchant (merchantKey), 3-60 letters. */
  merchant: string;
  categoryId: string | null;
  paymentMethodId: string | null;
  /** Anotar sin preguntar. */
  auto: boolean;
  hits: number;
}

type Row = { id: string; merchant: string; category_id: string | null; payment_method_id: string | null; auto: boolean; hits: number };

const fromRow = (r: Row): InboxRule => ({
  id: r.id, merchant: r.merchant, categoryId: r.category_id, paymentMethodId: r.payment_method_id, auto: r.auto, hits: r.hits,
});

export async function listRules(): Promise<InboxRule[]> {
  const supabase = await getSupabase();
  const { data, error } = await supabase.from('inbox_rules')
    .select('id, merchant, category_id, payment_method_id, auto, hits').order('merchant').limit(100);
  if (error) throw error;
  return ((data ?? []) as Row[]).map(fromRow);
}

/** Creates or replaces the rule for that merchant (one per merchant). */
export async function saveRule(rule: Omit<InboxRule, 'id' | 'hits'>): Promise<InboxRule> {
  const supabase = await getSupabase();
  const { data, error } = await supabase.from('inbox_rules')
    .upsert({
      merchant: rule.merchant, category_id: rule.categoryId, payment_method_id: rule.paymentMethodId,
      auto: rule.auto, updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,merchant' })
    .select('id, merchant, category_id, payment_method_id, auto, hits')
    .single();
  if (error) throw error;
  return fromRow(data as Row);
}

export async function deleteRule(id: string): Promise<void> {
  const supabase = await getSupabase();
  const { error } = await supabase.from('inbox_rules').delete().eq('id', id);
  if (error) throw error;
}

/** "N veces": best-effort, never blocks recording. */
export async function ruleHit(id: string, n = 1): Promise<void> {
  const supabase = await getSupabase();
  await supabase.rpc('inbox_rule_hit', { p_id: id, p_n: n });
}
