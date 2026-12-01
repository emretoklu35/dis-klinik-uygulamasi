/**
 * Kasa ekranı için geciken taksitler (installment_status görünümü, durum "gecikti").
 * Görünümden hastalara gömülü ilişki kurulamadığından adlar ayrıca çekilir.
 */

import { useCallback } from 'react';

import { useClinicSession } from '@/features/session/session-context';
import { unwrap } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';

export type OverdueInstallment = {
  id: string;
  patientId: string;
  patientName: string;
  planTitle: string;
  seq: number;
  count: number;
  dueDate: string;
  /** Kalan tutar (kuruş) */
  remaining: number;
};

export async function listOverdueInstallments(clinicId: string): Promise<OverdueInstallment[]> {
  const rows = unwrap(
    await supabase
      .from('installment_status')
      .select('id, patient_id, plan_title, seq, count, due_date, amount, paid')
      .eq('clinic_id', clinicId)
      .eq('status', 'gecikti')
      .order('due_date', { ascending: true }),
    'Geciken taksitler yüklenemedi.',
  );
  const ids = [...new Set(rows.map((r) => r.patient_id))];
  const names = new Map<string, string>();
  if (ids.length) {
    const pats = unwrap(
      await supabase.from('patients').select('id, first_name, last_name').in('id', ids),
      'Hastalar yüklenemedi.',
    );
    for (const p of pats) names.set(p.id, `${p.first_name} ${p.last_name}`);
  }
  return rows.map((r) => ({
    id: r.id,
    patientId: r.patient_id,
    patientName: names.get(r.patient_id) ?? '—',
    planTitle: r.plan_title,
    seq: r.seq,
    count: r.count ?? 0,
    dueDate: r.due_date,
    remaining: Math.max(0, r.amount - (r.paid ?? 0)),
  }));
}

export function useOverdueInstallments() {
  const { clinic } = useClinicSession();
  const load = useCallback(() => listOverdueInstallments(clinic.id), [clinic.id]);
  return useFocusLoad<OverdueInstallment[]>(load, [], 'Geciken taksitler yüklenemedi.');
}
