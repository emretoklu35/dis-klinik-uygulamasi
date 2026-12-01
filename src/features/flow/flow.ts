/**
 * Hasta akışı (Gelecek → Bekleme salonu → Koltukta → Ödeme/çıkış) ve iş kutusu.
 * Aşama randevudaki zaman damgalarından türetilir; değişiklik set_appointment_flow ile yapılır.
 */

import { useCallback } from 'react';

import type { Appointment } from '@/features/appointments/types';
import { useClinicSession } from '@/features/session/session-context';
import { addDays, fromClinicLocal, toClinicLocal, todayKey } from '@/lib/dates';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';

export type FlowStage = 'gelecek' | 'bekleme' | 'koltukta' | 'odeme' | 'cikti';

export const flowStages: { key: Exclude<FlowStage, 'cikti'>; title: string; color: string }[] = [
  { key: 'gelecek', title: 'Gelecek', color: '#9AA7B1' },
  { key: 'bekleme', title: 'Bekleme salonu', color: '#B45309' },
  { key: 'koltukta', title: 'Koltukta', color: '#0B6E69' },
  { key: 'odeme', title: 'Ödeme / çıkış', color: '#1E4FBF' },
];

export function flowStage(a: Appointment): FlowStage {
  if (a.checkedOutAt || a.status === 'tamamlandi') return 'cikti';
  if (a.finishedAt) return 'odeme';
  if (a.seatedAt) return 'koltukta';
  if (a.arrivedAt) return 'bekleme';
  return 'gelecek';
}

/** Bir sonraki aşama ve düğme yazısı */
export function nextFlow(stage: FlowStage): { stage: string; label: string } | null {
  switch (stage) {
    case 'gelecek':
      return { stage: 'bekleme', label: 'Geldi' };
    case 'bekleme':
      return { stage: 'koltukta', label: 'Koltuğa al' };
    case 'koltukta':
      return { stage: 'odeme', label: 'Seansı bitir' };
    case 'odeme':
      return { stage: 'cikti', label: 'Uğurla' };
    default:
      return null;
  }
}

/** Aşamada geçen süre (dakika); bekleme salonunda ve koltukta gösterilir. */
export function minutesInStage(a: Appointment, now = Date.now()) {
  const stage = flowStage(a);
  const since =
    stage === 'bekleme' ? a.arrivedAt : stage === 'koltukta' ? a.seatedAt : a.finishedAt;
  return since ? Math.max(0, Math.round((now - Date.parse(since)) / 60000)) : 0;
}

export async function setFlow(appointmentId: string, stage: string) {
  const { error } = await supabase.rpc('set_appointment_flow', {
    p_appointment: appointmentId,
    p_stage: stage,
  });
  if (error) throw new Error(error.message || 'Hasta akışı güncellenemedi.');
}

export type WorkInbox = {
  unconfirmed: number | null;
  lateInstallments: number | null;
  lateAmount: number | null;
  lowStock: number | null;
  recall: number | null;
  requests: number | null;
  waitlist: number | null;
  missingKvkk: number | null;
};

const EMPTY: WorkInbox = {
  unconfirmed: null,
  lateInstallments: null,
  lateAmount: null,
  lowStock: null,
  recall: null,
  requests: null,
  waitlist: null,
  missingKvkk: null,
};

export function useWorkInbox() {
  const { clinic } = useClinicSession();
  const load = useCallback(async (): Promise<WorkInbox> => {
    const { data, error } = await supabase.rpc('work_inbox', { p_clinic: clinic.id });
    if (error) throw error;
    const r = data?.[0];
    if (!r) return EMPTY;
    return {
      unconfirmed: r.unconfirmed,
      lateInstallments: r.late_installments,
      lateAmount: r.late_amount,
      lowStock: r.low_stock,
      recall: r.recall,
      requests: r.requests,
      waitlist: r.waitlist,
      missingKvkk: r.missing_kvkk,
    };
  }, [clinic.id]);
  return useFocusLoad<WorkInbox>(load, EMPTY, 'İş kutusu yüklenemedi.');
}

export type InboxPatient = {
  appointmentId: string;
  patientId: string;
  name: string;
  /** Klinik yerel tarih-saat */
  start: string;
};

/**
 * İş kutusunun ayrıntısı: bugün ve yarın gelecek hastalardan KVKK onamı eksik olanlar
 * ve randevusu teyit bekleyenler (work_inbox sayılarıyla aynı kurallar).
 */
export function useInboxPatients() {
  const { clinic, can } = useClinicSession();
  const enabled = can('randevu.oku') && can('hasta.temel.oku');
  const load = useCallback(async () => {
    if (!enabled) return { kvkk: [] as InboxPatient[], unconfirmed: [] as InboxPatient[] };
    const from = fromClinicLocal(`${todayKey()}T00:00`);
    const to = fromClinicLocal(`${addDays(todayKey(), 2)}T00:00`);
    const { data, error } = await supabase
      .from('appointments')
      .select('id, patient_id, starts_at, status, patients(first_name, last_name, kvkk_signed_at)')
      .eq('clinic_id', clinic.id)
      .in('status', ['bekliyor', 'onaylandi'])
      .gte('starts_at', from)
      .lt('starts_at', to)
      .order('starts_at');
    if (error) throw error;
    const now = Date.now();
    const kvkk = new Map<string, InboxPatient>();
    const unconfirmed: InboxPatient[] = [];
    for (const r of data ?? []) {
      if (!r.patient_id || !r.patients) continue;
      const item = {
        appointmentId: r.id,
        patientId: r.patient_id,
        name: `${r.patients.first_name} ${r.patients.last_name}`,
        start: toClinicLocal(r.starts_at),
      };
      // Aynı hasta iki randevuda olsa da bir kez listelenir
      if (!r.patients.kvkk_signed_at && !kvkk.has(r.patient_id)) kvkk.set(r.patient_id, item);
      if (r.status === 'bekliyor' && Date.parse(r.starts_at) >= now) unconfirmed.push(item);
    }
    return { kvkk: [...kvkk.values()], unconfirmed };
  }, [clinic.id, enabled]);
  return useFocusLoad(
    load,
    { kvkk: [] as InboxPatient[], unconfirmed: [] as InboxPatient[] },
    'Hasta listesi yüklenemedi.',
  );
}
