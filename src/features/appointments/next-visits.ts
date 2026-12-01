/**
 * Sonraki seans: hekim seansı kapatırken girer; resepsiyon çıkışta bu bilgiyle randevu verir.
 * Hastaya yeni randevu verilince veritabanı kaydı kendiliğinden "planlandı" yapar.
 */

import { useCallback } from 'react';

import { useClinicSession } from '@/features/session/session-context';
import { addDays, toClinicLocal } from '@/lib/dates';
import { toAppError } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';

export type NextVisit = {
  id: string;
  patientId: string;
  fromAppointment?: string;
  doctorId: string;
  doctorName?: string;
  procedure: string;
  afterDays: number;
  durationMin: number;
  note?: string;
  /** Hedef gün (seans günü + gün sayısı) */
  targetDay: string;
  createdAt: string;
};

export const NEXT_AFTER: { label: string; days: number }[] = [
  { label: '1 hafta', days: 7 },
  { label: '2 hafta', days: 14 },
  { label: '3 hafta', days: 21 },
  { label: '1 ay', days: 30 },
  { label: '3 ay', days: 90 },
  { label: '6 ay', days: 180 },
];
export const NEXT_DURATIONS = [15, 30, 45, 60, 90];

export function afterLabel(days: number) {
  return NEXT_AFTER.find((a) => a.days === days)?.label ?? `${days} gün`;
}

/** "Kanal 2. seans · 1 hafta sonra · 45 dk" */
export function nextVisitSummary(n: Pick<NextVisit, 'procedure' | 'afterDays' | 'durationMin'>) {
  return `${n.procedure} · ${afterLabel(n.afterDays)} sonra · ${n.durationMin} dk`;
}

const SELECT =
  'id, patient_id, from_appointment, doctor_member_id, procedure, after_days, duration_min, note, created_at, doctor:clinic_members!next_visits_clinic_id_doctor_member_id_fkey(display_name)';

type Row = {
  id: string;
  patient_id: string;
  from_appointment: string | null;
  doctor_member_id: string;
  procedure: string;
  after_days: number;
  duration_min: number;
  note: string | null;
  created_at: string;
  doctor: { display_name: string } | null;
};

function map(r: Row): NextVisit {
  return {
    id: r.id,
    patientId: r.patient_id,
    fromAppointment: r.from_appointment ?? undefined,
    doctorId: r.doctor_member_id,
    doctorName: r.doctor?.display_name,
    procedure: r.procedure,
    afterDays: r.after_days,
    durationMin: r.duration_min,
    note: r.note ?? undefined,
    targetDay: addDays(toClinicLocal(r.created_at).slice(0, 10), r.after_days),
    createdAt: r.created_at,
  };
}

export const nextVisitRepository = {
  async set(
    appointmentId: string,
    input: { procedure: string; afterDays: number; durationMin: number; note?: string },
  ) {
    const { data, error } = await supabase.rpc('set_next_visit', {
      p_appointment: appointmentId,
      p_procedure: input.procedure,
      p_after_days: input.afterDays,
      p_duration: input.durationMin,
      p_note: (input.note?.trim() || null) as string,
    });
    if (error) throw toAppError(error, 'Sonraki seans kaydedilemedi.');
    return data as string;
  },

  async get(id: string): Promise<NextVisit | null> {
    const { data, error } = await supabase
      .from('next_visits')
      .select(SELECT)
      .eq('id', id)
      .maybeSingle();
    if (error) throw toAppError(error, 'Sonraki seans yüklenemedi.');
    return data ? map(data as unknown as Row) : null;
  },

  /** Randevusu verilmemiş, açık sonraki seanslar (hasta ya da randevu kimliğine göre) */
  async open(clinicId: string): Promise<NextVisit[]> {
    const { data, error } = await supabase
      .from('next_visits')
      .select(SELECT)
      .eq('clinic_id', clinicId)
      .is('booked_at', null)
      .is('cancelled_at', null)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw toAppError(error, 'Sonraki seanslar yüklenemedi.');
    return (data as unknown as Row[]).map(map);
  },

  async cancel(id: string, reason: string) {
    const { error } = await supabase.rpc('cancel_next_visit', { p_next: id, p_reason: reason });
    if (error) throw toAppError(error, 'Kapatılamadı.');
  },
};

export function useOpenNextVisits() {
  const { clinic, can } = useClinicSession();
  const enabled = can('randevu.oku');
  const load = useCallback(
    () => (enabled ? nextVisitRepository.open(clinic.id) : Promise.resolve([])),
    [clinic.id, enabled],
  );
  return useFocusLoad<NextVisit[]>(load, [], 'Sonraki seanslar yüklenemedi.');
}

export function useNextVisit(id: string | undefined) {
  const load = useCallback(() => (id ? nextVisitRepository.get(id) : Promise.resolve(null)), [id]);
  return useFocusLoad<NextVisit | null>(load, null, 'Sonraki seans yüklenemedi.');
}
