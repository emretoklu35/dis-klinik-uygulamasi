/**
 * Tedavi onamı ↔ işlem: hangi plan işlemlerinin imzalı onamı eksik, koltuğa alırken uyarı,
 * onam yokken verilen karar (bekle / sonra / acil) ve klinik kuralları.
 */

import { useCallback } from 'react';

import type { InboxPatient } from '@/features/flow/flow';
import { useClinicSession } from '@/features/session/session-context';
import { toClinicLocal } from '@/lib/dates';
import { toAppError } from '@/lib/db-errors';
import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';
import { fetchAll } from '@/lib/fetch-all';

type TreatmentKind = Database['public']['Enums']['treatment_kind'];

/** Onam kuralında seçilebilen işlem türleri */
export const CONSENT_KIND_OPTIONS: { kind: TreatmentKind; label: string }[] = [
  { kind: 'implant', label: 'İmplant' },
  { kind: 'cekim', label: 'Diş çekimi' },
  { kind: 'cerrahi', label: 'Cerrahi işlemler' },
  { kind: 'kanal', label: 'Kanal tedavisi' },
  { kind: 'protez', label: 'Protez' },
  { kind: 'kron_kopru', label: 'Kron / köprü' },
  { kind: 'ortodonti', label: 'Ortodonti' },
];

export type ConsentTreatment = { id: string; procedure: string; tooth?: string };

export const treatmentLabel = (t: { procedure: string; tooth?: string }) =>
  t.tooth ? `${t.procedure} · ${t.tooth}` : t.procedure;

export type ConsentInboxRow = InboxPatient & {
  items: string;
  /** Hekim "onam alınsın" dedi, hasta bekliyor */
  waiting: boolean;
  /** Hekim gerekçeyle devam etti; form hâlâ yüklenmedi */
  proceeded: boolean;
};

/** Onay ve Hatırlatmalar: onamı eksik hastalar (yalnızca belge yükleyebilenler görür) */
export function useConsentInbox() {
  const { clinic, can } = useClinicSession();
  const enabled = can('belge.yaz') && clinic.consent.check;
  const load = useCallback(async (): Promise<ConsentInboxRow[]> => {
    if (!enabled) return [];
    const { data, error } = await fetchAll((a, b) =>
      supabase.rpc('consent_inbox', { p_clinic: clinic.id }).range(a, b),
    );
    if (error) throw toAppError(error, 'Onam listesi yüklenemedi.');
    return (data ?? []).map((r) => ({
      patientId: r.patient_id,
      name: r.patient_name,
      start: r.next_start ? toClinicLocal(r.next_start) : undefined,
      items: r.items,
      waiting: r.waiting,
      proceeded: r.proceeded,
    }));
  }, [clinic.id, enabled]);
  return useFocusLoad<ConsentInboxRow[]>(load, [], 'Onam listesi yüklenemedi.');
}

export type ConsentCandidate = ConsentTreatment & {
  kind: TreatmentKind;
  covered: boolean;
  /** Klinik yerel tarih-saat */
  nextStart?: string;
};

/** Belge yükleme: hastanın onam isteyen (tamamlanmamış) plan işlemleri */
export async function fetchConsentCandidates(patientId: string): Promise<ConsentCandidate[]> {
  const { data, error } = await supabase.rpc('consent_candidates', { p_patient: patientId });
  if (error) throw toAppError(error, 'Plan işlemleri yüklenemedi.');
  return (data ?? []).map((r) => ({
    id: r.treatment_id,
    procedure: r.procedure,
    tooth: r.tooth ?? undefined,
    kind: r.kind,
    covered: r.covered,
    nextStart: r.next_start ? toClinicLocal(r.next_start) : undefined,
  }));
}

/** Bu randevuda imzalı onamı eksik plan işlemleri (boşsa uyarı gerekmez) */
export async function fetchAppointmentConsentMissing(
  appointmentId: string,
): Promise<ConsentTreatment[]> {
  const { data, error } = await supabase.rpc('appointment_consent_missing', {
    p_appointment: appointmentId,
  });
  if (error) throw toAppError(error, 'Onam durumu denetlenemedi.');
  return (data ?? []).map((r) => ({
    id: r.treatment_id,
    procedure: r.procedure,
    tooth: r.tooth ?? undefined,
  }));
}

export type ConsentReason = 'bekle' | 'sonra' | 'acil';

export async function recordConsentOverride(
  appointmentId: string,
  reason: ConsentReason,
  treatmentIds: string[],
) {
  const { error } = await supabase.rpc('record_consent_override', {
    p_appointment: appointmentId,
    p_reason: reason,
    p_treatments: treatmentIds,
  });
  if (error) throw toAppError(error, 'Karar kaydedilemedi.');
}

export async function saveConsentSettings(clinicId: string, check: boolean, kinds: string[]) {
  const { error } = await supabase.rpc('set_consent_settings', {
    p_clinic: clinicId,
    p_check: check,
    p_kinds: kinds as TreatmentKind[],
  });
  if (error) throw toAppError(error, 'Onam kuralları kaydedilemedi.');
}
