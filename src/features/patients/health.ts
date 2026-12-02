/**
 * Anamnez teyidi: her gelişte sözlü teyit, yıllık (ya da 6 aylık) yazılı form yenilemesi,
 * büyük işlem öncesi hekim teyidi. Kurallar klinik ayarında (session.clinic.anamnez).
 */

import { useCallback } from 'react';

import { useClinicSession, type ClinicInfo } from '@/features/session/session-context';
import { addDays, todayKey, toClinicLocal } from '@/lib/dates';
import { toAppError } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';

export type FormState = 'yok' | 'yenileme' | 'guncel';
export type CheckSource = 'geldi' | 'yenileme' | 'hekim';

export type HealthCheck = {
  id: string;
  changed: boolean;
  source: CheckSource;
  note?: string;
  byName?: string;
  at: string;
};

export type HealthSummary = {
  lastFormAt?: string;
  allergies: string[];
  conditions: string[];
  pendingApproval: boolean;
  lastCheck?: HealthCheck;
  checkedToday: boolean;
};

/** Gün anahtarı: son formun geçerliliğinin bittiği gün */
export function formExpiry(lastFormAt: string, months: number) {
  return addDays(lastFormAt, Math.round(months * 30.44));
}

export function formState(
  lastFormAt: string | undefined,
  months: number,
  today = todayKey(),
): FormState {
  if (!lastFormAt) return 'yok';
  return formExpiry(lastFormAt, months) < today ? 'yenileme' : 'guncel';
}

/** "14 ay önce" / "3 hafta önce" */
export function agoLabel(day: string, today = todayKey()) {
  const days = Math.max(
    0,
    Math.round((Date.parse(`${today}T12:00:00`) - Date.parse(`${day}T12:00:00`)) / 864e5),
  );
  if (days < 14) return days === 0 ? 'bugün' : `${days} gün önce`;
  if (days < 60) return `${Math.round(days / 7)} hafta önce`;
  return `${Math.round(days / 30.44)} ay önce`;
}

export function isMajorKind(kind: string | undefined, clinic: ClinicInfo) {
  return !!kind && clinic.anamnez.majorKinds.includes(kind);
}

const CHECK_SELECT =
  'id, changed, source, note, created_at, by:clinic_members!health_checks_clinic_id_created_by_fkey(display_name)';

type CheckRow = {
  id: string;
  changed: boolean;
  source: string;
  note: string | null;
  created_at: string;
  by: { display_name: string } | null;
};

const mapCheck = (r: CheckRow): HealthCheck => ({
  id: r.id,
  changed: r.changed,
  source: r.source as CheckSource,
  note: r.note ?? undefined,
  byName: r.by?.display_name,
  at: r.created_at,
});

export const healthRepository = {
  async record(input: {
    patientId: string;
    appointmentId?: string;
    changed: boolean;
    source: CheckSource;
    note?: string;
  }) {
    const { error } = await supabase.rpc('record_health_check', {
      p_patient: input.patientId,
      p_appointment: (input.appointmentId ?? null) as string,
      p_changed: input.changed,
      p_source: input.source,
      p_note: (input.note?.trim() || null) as string,
    });
    if (error) throw toAppError(error, 'Sağlık teyidi kaydedilemedi.');
  },

  async checks(patientId: string, limit = 30): Promise<HealthCheck[]> {
    const { data, error } = await supabase
      .from('health_checks')
      .select(CHECK_SELECT)
      .eq('patient_id', patientId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw toAppError(error, 'Sağlık geçmişi yüklenemedi.');
    return (data as unknown as CheckRow[]).map(mapCheck);
  },

  async summary(patientId: string): Promise<HealthSummary> {
    const [med, checks] = await Promise.all([
      supabase
        .from('patient_medical')
        .select('allergies, conditions, status, last_form_at')
        .eq('patient_id', patientId)
        .maybeSingle(),
      this.checks(patientId, 1),
    ]);
    if (med.error) throw toAppError(med.error, 'Sağlık bilgisi yüklenemedi.');
    const last = checks[0];
    return {
      lastFormAt: med.data?.last_form_at ?? undefined,
      allergies: med.data?.allergies ?? [],
      conditions: med.data?.conditions ?? [],
      pendingApproval: med.data?.status === 'onay_bekliyor',
      lastCheck: last,
      checkedToday: !!last && toClinicLocal(last.at).slice(0, 10) === todayKey(),
    };
  },

  async saveSettings(clinicId: string, s: ClinicInfo['anamnez']) {
    const { error } = await supabase.rpc('set_anamnez_settings', {
      p_clinic: clinicId,
      p_months: s.validMonths,
      p_ask_each: s.askEach,
      p_major_check: s.majorCheck,
      p_block: s.block,
      p_kinds: s.majorKinds as never,
    });
    if (error) throw toAppError(error, 'Ayarlar kaydedilemedi.');
  },
};

export function useHealthSummary(patientId: string | undefined) {
  const { can } = useClinicSession();
  const enabled = !!patientId && can('saglik.detay.oku');
  const load = useCallback(
    () => (enabled ? healthRepository.summary(patientId!) : Promise.resolve(null)),
    [patientId, enabled],
  );
  return useFocusLoad<HealthSummary | null>(load, null, 'Sağlık bilgisi yüklenemedi.');
}

export function useHealthChecks(patientId: string | undefined) {
  const { can } = useClinicSession();
  const enabled = !!patientId && can('saglik.detay.oku');
  const load = useCallback(
    () => (enabled ? healthRepository.checks(patientId!) : Promise.resolve([])),
    [patientId, enabled],
  );
  return useFocusLoad<HealthCheck[]>(load, [], 'Sağlık geçmişi yüklenemedi.');
}
