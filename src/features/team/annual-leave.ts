/**
 * Yıllık izin hesabı (İş Kanunu md. 53): hak işe başlama yıldönümünde doğar.
 *  - 1–5 yıl (5 dahil) 14 gün · 5–15 yıl 20 gün · 15 yıl ve üzeri 26 gün
 *  - 18 yaş ve altı ile 50 yaş ve üstü en az 20 gün; klinik daha fazlasını verebilir
 *  - Kullanılmayan izin devreder; kullanım en eski yılın hakkından düşülür
 * Hesap veritabanında yapılır (leave_balances); burada yalnızca okunur ve gösterilir.
 * Talep formundaki "bakiyeden düşecek" önizlemesi aynı kuralla istemcide hesaplanır.
 */

import { useCallback } from 'react';

import { fetchLeaveHistory, type LeaveHalf, type StaffLeave } from '@/features/appointments/leaves';
import { useClinicSession } from '@/features/session/session-context';
import { addDays, isoWeekday } from '@/lib/dates';
import { toAppError } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';

export type LeaveYear = {
  /** Hakkın doğduğu gün (işe başlama yıldönümü) */
  start: string;
  /** Kıdem yılı */
  year: number;
  days: number;
  rule: string;
  used: number;
  left: number;
};

export type LeaveBalance = {
  memberId: string;
  name: string;
  active: boolean;
  tracked: boolean;
  startedOn: string | null;
  birthDate: string | null;
  age: number | null;
  /** Sisteme geçmeden önce kullanılan gün */
  opening: number;
  /** Klinik kanundan fazla veriyorsa yıllık gün */
  override: number | null;
  entitled: number;
  used: number;
  pending: number;
  remaining: number;
  /** Son yıldan önceki yıllarda kullanılmamış gün */
  unusedOld: number;
  years: LeaveYear[];
  nextOn: string | null;
  nextDays: number | null;
};

const num = (v: unknown) => (v == null ? 0 : Number(v));

/** Yönetim tüm ekibi, çalışan yalnızca kendini alır. */
export function useLeaveBalances() {
  const { clinic } = useClinicSession();
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('leave_balances', { p_clinic: clinic.id });
    if (error) throw toAppError(error, 'İzin bakiyeleri yüklenemedi.');
    return (data ?? []).map((r): LeaveBalance => ({
      memberId: r.member_id,
      name: r.display_name,
      active: r.status === 'aktif',
      tracked: r.tracked,
      startedOn: r.started_on,
      birthDate: r.birth_date,
      age: r.age,
      opening: num(r.opening),
      override: r.annual_override,
      entitled: num(r.entitled),
      used: num(r.used),
      pending: num(r.pending),
      remaining: num(r.remaining),
      unusedOld: num(r.unused_old),
      years: ((r.years as unknown as LeaveYear[] | null) ?? []).map((y) => ({
        ...y,
        days: num(y.days),
        used: num(y.used),
        left: num(y.left),
      })),
      nextOn: r.next_on,
      nextDays: r.next_days,
    }));
  }, [clinic.id]);
  return useFocusLoad<LeaveBalance[] | null>(load, null, 'İzin bakiyeleri yüklenemedi.');
}

/** Kişinin izin geçmişi (kendisi ya da yönetim) */
export function useLeaveHistory(memberId: string) {
  const { clinic } = useClinicSession();
  const load = useCallback(() => fetchLeaveHistory(clinic.id, memberId), [clinic.id, memberId]);
  return useFocusLoad<StaffLeave[]>(load, [], 'İzin geçmişi yüklenemedi.');
}

export type Holiday = { day: string; name: string; half: boolean };

export function useHolidays() {
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('public_holidays').select('day, name, half');
    if (error) throw toAppError(error, 'Resmi tatiller yüklenemedi.');
    return new Map((data ?? []).map((h) => [h.day, h as Holiday]));
  }, []);
  return useFocusLoad<Map<string, Holiday>>(load, new Map(), 'Resmi tatiller yüklenemedi.');
}

/**
 * Bakiyeden düşecek gün (veritabanındaki leave_day_count ile aynı kural):
 * kliniğin çalışma günleri, resmi tatil hariç, arife ve yarım gün 0,5.
 */
export function leaveDayCount(
  first: string,
  last: string,
  half: LeaveHalf | null,
  workingDays: number[],
  holidays: Map<string, Holiday>,
) {
  let total = 0;
  const end = half ? first : last;
  for (let d = first; d <= end; d = addDays(d, 1)) {
    if (!workingDays.includes(isoWeekday(d))) continue;
    const h = holidays.get(d);
    if (h && !h.half) continue;
    total += h?.half || half ? 0.5 : 1;
  }
  return total;
}

export const leaveSettingsRepository = {
  async save(
    clinicId: string,
    memberId: string,
    s: { tracked: boolean; opening: number; override: number | null },
  ) {
    const { error } = await supabase.rpc('set_leave_settings', {
      p_clinic: clinicId,
      p_member: memberId,
      p_tracked: s.tracked,
      p_opening: s.opening,
      p_override: s.override as number,
    });
    if (error) throw toAppError(error, 'İzin ayarları kaydedilemedi.');
  },
};

/** "1 Şubat 2027" */
export function formatLongDate(key: string) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
