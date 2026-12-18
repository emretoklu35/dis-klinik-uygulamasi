/**
 * Kontroller: açılış/kapanış listeleri, sterilizasyon ve bakım rutinleri, kayıtları.
 * "Kaldı" sonucu veritabanında yönetime kendiliğinden görev açar.
 */

import { useCallback } from 'react';

import { useClinicSession } from '@/features/session/session-context';
import type { Database } from '@/lib/database.types';
import { toAppError, unwrap } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';
import { fetchAll } from '@/lib/fetch-all';

export type CheckGroup = 'acilis' | 'kapanis' | 'kontrol';
export type CheckFreq = 'gunluk' | 'haftalik' | 'aylik';
export type CheckResult = 'yapildi' | 'gecti' | 'kaldi';
type ClinicRole = Database['public']['Enums']['clinic_role'];

export type DayCheck = {
  routineId: string;
  title: string;
  group: CheckGroup;
  freq: CheckFreq;
  role: ClinicRole;
  needsResult: boolean;
  isMine: boolean;
  result?: CheckResult;
  lot?: string;
  note?: string;
  doneByName?: string;
  doneAt?: string;
};

export type Routine = {
  id: string;
  title: string;
  group: CheckGroup;
  freq: CheckFreq;
  weekday?: number;
  monthday?: number;
  role: ClinicRole;
  needsResult: boolean;
  active: boolean;
};

export type CalendarCell = {
  routineId: string;
  title: string;
  freq: CheckFreq;
  day: string;
  due: boolean;
  result?: CheckResult;
  doneByName?: string;
};

export const groupLabels: Record<CheckGroup, string> = {
  acilis: 'Açılış listesi',
  kontrol: 'Kontroller',
  kapanis: 'Kapanış listesi',
};

const weekdayNames = [
  '',
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
  'Pazar',
];

export function freqLabel(r: Pick<Routine, 'freq' | 'weekday' | 'monthday'>) {
  if (r.freq === 'gunluk') return 'Her iş günü';
  if (r.freq === 'haftalik') return `Her ${weekdayNames[r.weekday ?? 1]}`;
  return r.monthday && r.monthday >= 28 ? 'Her ay sonu' : `Her ayın ${r.monthday}'i`;
}

export const checksRepository = {
  async day(clinicId: string, day: string): Promise<DayCheck[]> {
    const { data, error } = await supabase.rpc('day_checks', { p_clinic: clinicId, p_day: day });
    if (error) throw toAppError(error, 'Kontroller yüklenemedi.');
    return (data ?? []).map((r) => ({
      routineId: r.routine_id,
      title: r.title,
      group: r.grp as CheckGroup,
      freq: r.freq as CheckFreq,
      role: r.role,
      needsResult: r.needs_result,
      isMine: r.is_mine,
      result: (r.result as CheckResult | null) ?? undefined,
      lot: r.lot ?? undefined,
      note: r.note ?? undefined,
      doneByName: r.done_by_name ?? undefined,
      doneAt: r.done_at ?? undefined,
    }));
  },

  async log(routineId: string, day: string, result: CheckResult, lot?: string, note?: string) {
    const { error } = await supabase.rpc('log_check', {
      p_routine: routineId,
      p_day: day,
      p_result: result,
      p_lot: (lot || null) as string,
      p_note: (note || null) as string,
    });
    if (error) throw toAppError(error, 'Kontrol kaydedilemedi.');
  },

  async undo(routineId: string, day: string) {
    const { error } = await supabase.rpc('undo_check', { p_routine: routineId, p_day: day });
    if (error) throw toAppError(error, 'Kayıt geri alınamadı.');
  },

  async routines(clinicId: string): Promise<Routine[]> {
    const rows = unwrap(
      await supabase
        .from('check_routines')
        .select('id, title, grp, freq, weekday, monthday, role, needs_result, active')
        .eq('clinic_id', clinicId)
        .order('grp')
        .order('sort'),
      'Rutinler yüklenemedi.',
    );
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      group: r.grp as CheckGroup,
      freq: r.freq as CheckFreq,
      weekday: r.weekday ?? undefined,
      monthday: r.monthday ?? undefined,
      role: r.role,
      needsResult: r.needs_result,
      active: r.active,
    }));
  },

  async setActive(routineId: string, active: boolean) {
    const { error } = await supabase.rpc('set_routine_active', {
      p_routine: routineId,
      p_active: active,
    });
    if (error) throw toAppError(error, 'Rutin güncellenemedi.');
  },

  async calendar(clinicId: string, from: string, to: string): Promise<CalendarCell[]> {
    const { data, error } = await fetchAll((a, b) =>
      supabase
        .rpc('check_calendar', {
          p_clinic: clinicId,
          p_from: from,
          p_to: to,
        })
        .range(a, b),
    );
    if (error) throw toAppError(error, 'Kontrol takvimi yüklenemedi.');
    return (data ?? []).map((r) => ({
      routineId: r.routine_id,
      title: r.title,
      freq: r.freq as CheckFreq,
      day: r.day,
      due: r.due,
      result: (r.result as CheckResult | null) ?? undefined,
      doneByName: r.done_by_name ?? undefined,
    }));
  },
};

export function useDayChecks(day: string) {
  const { clinic, can } = useClinicSession();
  const enabled = can('gorev.oku');
  const load = useCallback(
    () => (enabled ? checksRepository.day(clinic.id, day) : Promise.resolve([])),
    [clinic.id, day, enabled],
  );
  return useFocusLoad<DayCheck[]>(load, [], 'Kontroller yüklenemedi.');
}

export function useRoutines(enabled: boolean) {
  const { clinic } = useClinicSession();
  const load = useCallback(
    () => (enabled ? checksRepository.routines(clinic.id) : Promise.resolve([])),
    [clinic.id, enabled],
  );
  return useFocusLoad<Routine[]>(load, [], 'Rutinler yüklenemedi.');
}

export function useCheckCalendar(from: string, to: string, enabled: boolean) {
  const { clinic } = useClinicSession();
  const load = useCallback(
    () => (enabled ? checksRepository.calendar(clinic.id, from, to) : Promise.resolve([])),
    [clinic.id, from, to, enabled],
  );
  return useFocusLoad<CalendarCell[]>(load, [], 'Kontrol takvimi yüklenemedi.');
}
