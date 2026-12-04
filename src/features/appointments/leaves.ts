/**
 * Ekip izinleri: çalışan kendi için talep eder, sahip/yönetici onaylar ya da reddeder.
 * Yönetim doğrudan da izin girebilir (onaylı kaydedilir). Hekimin onaylı iznine randevu
 * verilemez (veritabanı da engeller); izinden önce verilmiş randevular resepsiyonun iş kutusuna düşer.
 *
 * Görünürlük: kaydın tamamını (tür, not) yalnızca kişi ve yönetim görür. Takvim ve ekip
 * onaylı izinleri team_leaves() ile görür; türü "izin" olarak gizlenir (rapor sağlık bilgisidir).
 */

import { useCallback } from 'react';

import { useClinicSession } from '@/features/session/session-context';
import {
  addDays,
  formatDayShort,
  fromClinicLocal,
  minutesToTime,
  timeToMinutes,
  toClinicLocal,
  todayKey,
} from '@/lib/dates';
import { toAppError } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';

export type LeaveReason = 'yillik' | 'mazeret' | 'rapor' | 'ucretsiz' | 'kongre' | 'diger';
/** Ekip arkadaşının izni türü gizli gelir */
export type LeaveKind = LeaveReason | 'izin';
export type LeaveHalf = 'sabah' | 'ogle';
export type LeaveStatus = 'bekliyor' | 'onaylandi' | 'reddedildi';

export const leaveReasonLabels: Record<LeaveKind, string> = {
  yillik: 'Yıllık izin',
  mazeret: 'Mazeret',
  rapor: 'Rapor',
  ucretsiz: 'Ücretsiz',
  kongre: 'Kongre / eğitim',
  diger: 'Diğer',
  izin: 'İzinli',
};

export const LEAVE_REASONS: LeaveReason[] = [
  'yillik',
  'mazeret',
  'rapor',
  'ucretsiz',
  'kongre',
  'diger',
];

export const leaveHalfLabels: Record<LeaveHalf, string> = {
  sabah: 'Sabah',
  ogle: 'Öğleden sonra',
};

/** 0.5 → "½", 1 → "1", 4.5 → "4,5" */
export function formatDays(n: number) {
  if (n === 0.5) return '½';
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ',');
}

export const leaveStatusLabels: Record<LeaveStatus, string> = {
  bekliyor: 'Onay bekliyor',
  onaylandi: 'Onaylandı',
  reddedildi: 'Reddedildi',
};

export type StaffLeave = {
  id: string;
  memberId: string;
  firstDay: string;
  lastDay: string;
  /** Saatli ya da yarım gün izin (dakika); tüm gün izinde null */
  start: number | null;
  end: number | null;
  half: LeaveHalf | null;
  /** Bakiyeden düşen iş günü (yalnızca kişi ve yönetim görür) */
  dayCount: number | null;
  reason: LeaveKind;
  note: string | null;
  status: LeaveStatus;
  decisionNote: string | null;
  requestedBy: string;
  decidedBy: string | null;
  decidedAt: string | null;
  /** Talep sahibi yanıtı Onay ve Hatırlatmalar'da gördü */
  seenAt: string | null;
  createdAt: string;
};
/** Eski ad: hekim izinleri tüm ekibe genişledi */
export type DoctorLeave = StaffLeave;

const COLUMNS =
  'id, member_id, first_day, last_day, starts, ends, half, day_count, reason, note, status, decision_note, requested_by, decided_by, decided_at, seen_at, created_at';

type Row = {
  id: string;
  member_id: string;
  first_day: string;
  last_day: string;
  starts: string | null;
  ends: string | null;
  half: string | null;
  day_count: number | null;
  reason: string;
  note: string | null;
  status: LeaveStatus;
  decision_note: string | null;
  requested_by: string;
  decided_by: string | null;
  decided_at: string | null;
  seen_at: string | null;
  created_at: string;
};

const toLeave = (r: Row): DoctorLeave => ({
  id: r.id,
  memberId: r.member_id,
  firstDay: r.first_day,
  lastDay: r.last_day,
  start: r.starts ? timeToMinutes(r.starts.slice(0, 5)) : null,
  end: r.ends ? timeToMinutes(r.ends.slice(0, 5)) : null,
  half: (r.half as LeaveHalf | null) ?? null,
  dayCount: r.day_count == null ? null : Number(r.day_count),
  reason: r.reason as LeaveKind,
  note: r.note,
  status: r.status,
  decisionNote: r.decision_note,
  requestedBy: r.requested_by,
  decidedBy: r.decided_by,
  decidedAt: r.decided_at,
  seenAt: r.seen_at,
  createdAt: r.created_at,
});

/** Hekimin o güne denk gelen onaylı izinleri */
export function leavesOn(leaves: DoctorLeave[], memberId: string, dayKey: string) {
  return leaves.filter(
    (l) =>
      l.status === 'onaylandi' &&
      l.memberId === memberId &&
      l.firstDay <= dayKey &&
      l.lastDay >= dayKey,
  );
}

/** "9 Ara Çar · tüm gün", "9–12 Ara", "9 Ara Çar · sabah", "9 Ara Çar · 14:00–18:00" */
export function leaveRangeLabel(
  l: Pick<DoctorLeave, 'firstDay' | 'lastDay' | 'start' | 'end'> & { half?: LeaveHalf | null },
) {
  if (l.half) return `${formatDayShort(l.firstDay)} · ${leaveHalfLabels[l.half].toLowerCase()}`;
  if (l.start != null && l.end != null) {
    return `${formatDayShort(l.firstDay)} · ${minutesToTime(l.start)}–${minutesToTime(l.end)}`;
  }
  if (l.firstDay === l.lastDay) return `${formatDayShort(l.firstDay)} · tüm gün`;
  return `${formatDayShort(l.firstDay)} – ${formatDayShort(l.lastDay)}`;
}

/** Bir randevu (klinik yerel başlangıç + süre) onaylı izne denk geliyor mu? */
export function appointmentHitsLeave(
  leaves: DoctorLeave[],
  memberId: string,
  startLocal: string,
  durationMin: number,
) {
  const day = startLocal.slice(0, 10);
  const s = timeToMinutes(startLocal.slice(11, 16));
  const e = s + durationMin;
  return leavesOn(leaves, memberId, day).find(
    (l) => l.start == null || l.end == null || (s < l.end && e > l.start),
  );
}

// ----------------------------------------------------------------------------
// Okuma
// ----------------------------------------------------------------------------

/**
 * Tarih aralığına denk gelen izinler (takvim, randevu formu, ekip çizelgesi).
 * Yönetim bekleyen talepleri de gerçek türüyle alır; diğerleri onaylıları, türü gizli.
 */
export async function fetchTeamLeaves(clinicId: string, fromKey: string, toKey: string) {
  const { data, error } = await supabase.rpc('team_leaves', {
    p_clinic: clinicId,
    p_from: fromKey,
    p_to: toKey,
  });
  if (error) throw toAppError(error, 'İzinler yüklenemedi.');
  return (data ?? []).map((r) =>
    toLeave({
      ...r,
      note: null,
      decision_note: null,
      requested_by: '',
      decided_by: null,
      decided_at: null,
      seen_at: null,
      created_at: '',
    }),
  );
}

/** Tarih aralığına denk gelen onaylı izinler (randevu formu ve takvim) */
export async function fetchApprovedLeaves(clinicId: string, fromKey: string, toKey: string) {
  const all = await fetchTeamLeaves(clinicId, fromKey, toKey);
  return all.filter((l) => l.status === 'onaylandi');
}

/** Kişinin izin geçmişi, yeniden eskiye (RLS: kendisi ya da yönetim) */
export async function fetchLeaveHistory(clinicId: string, memberId: string) {
  const { data, error } = await supabase
    .from('staff_leaves')
    .select(COLUMNS)
    .eq('clinic_id', clinicId)
    .eq('member_id', memberId)
    .order('first_day', { ascending: false });
  if (error) throw toAppError(error, 'İzin geçmişi yüklenemedi.');
  return (data ?? []).map(toLeave);
}

export function useApprovedLeaves(fromKey: string, toKey: string) {
  const { clinic } = useClinicSession();
  const load = useCallback(
    () => fetchApprovedLeaves(clinic.id, fromKey, toKey),
    [clinic.id, fromKey, toKey],
  );
  return useFocusLoad<DoctorLeave[]>(load, [], 'İzinler yüklenemedi.');
}

/**
 * İzinler ekranı: son 30 gün ve sonrası. Kendi kayıtları ve (yönetimse) herkesinki tam;
 * ekip arkadaşlarının onaylı izinleri türü gizli olarak eklenir.
 */
export function useLeaves() {
  const { clinic } = useClinicSession();
  const load = useCallback(async () => {
    const from = addDays(todayKey(), -30);
    const [{ data, error }, team] = await Promise.all([
      supabase
        .from('staff_leaves')
        .select(COLUMNS)
        .eq('clinic_id', clinic.id)
        .gte('last_day', from)
        .order('first_day')
        .order('starts', { nullsFirst: true }),
      fetchTeamLeaves(clinic.id, from, addDays(todayKey(), 400)),
    ]);
    if (error) throw toAppError(error, 'İzinler yüklenemedi.');
    const own = (data ?? []).map(toLeave);
    const ids = new Set(own.map((l) => l.id));
    return [...own, ...team.filter((l) => !ids.has(l.id))].sort((a, b) =>
      a.firstDay === b.firstDay
        ? (a.start ?? -1) - (b.start ?? -1)
        : a.firstDay.localeCompare(b.firstDay),
    );
  }, [clinic.id]);
  return useFocusLoad<DoctorLeave[]>(load, [], 'İzinler yüklenemedi.');
}

export type AffectedAppointment = {
  appointmentId: string;
  patientId: string | null;
  patientName: string;
  doctorName: string;
  /** Klinik yerel tarih-saat */
  start: string;
};

/**
 * İş kutusu: yönetimin yanıtlayacağı talep sayısı ve onaylı izne denk gelen
 * (yeni saat verilmesi gereken) yaklaşan randevular.
 */
/** İzin yanıtları görüldü: Onay ve Hatırlatmalar'dan düşer */
export async function markLeavesSeen(ids: string[]) {
  if (ids.length === 0) return;
  const { error } = await supabase.rpc('mark_leaves_seen', { p_ids: ids });
  if (error) throw toAppError(error, 'Bildirim güncellenemedi.');
}

export function useLeaveInbox() {
  const { clinic, can, doctors, member, roles } = useClinicSession();
  const canDecide = can('klinik.yonet');
  // Hastayı arayıp randevuyu taşımak resepsiyonun işi (her rol yalnızca kendi işini görür)
  const canMove = can('randevu.yaz') && roles.includes('resepsiyonist');
  const load = useCallback(async () => {
    const today = todayKey();
    const { data, error } = await supabase
      .from('staff_leaves')
      .select(COLUMNS)
      .eq('clinic_id', clinic.id)
      .gte('last_day', today);
    if (error) throw toAppError(error, 'İzinler yüklenemedi.');
    const leaves = (data ?? []).map(toLeave);
    const doctorIds = new Set(doctors.map((d) => d.id));
    const pending = canDecide ? leaves.filter((l) => l.status === 'bekliyor').length : 0;
    // Kişiye: son 3 günde yönetimin yanıtladığı, henüz görmediği kendi talepleri
    const since = Date.now() - 3 * 864e5;
    const decided = leaves.filter(
      (l) =>
        l.memberId === member.id &&
        l.requestedBy === member.id &&
        l.decidedBy !== member.id &&
        l.status !== 'bekliyor' &&
        !l.seenAt &&
        !!l.decidedAt &&
        Date.parse(l.decidedAt) >= since,
    );
    if (!canMove) return { pending, decided, affected: [] };
    // Resepsiyon hekim izinlerinin kaydını görmez; onaylıları takvim gibi alır
    const approved = (await fetchApprovedLeaves(clinic.id, today, addDays(today, 400))).filter(
      (l) => doctorIds.has(l.memberId),
    );
    if (approved.length === 0) return { pending, decided, affected: [] };

    const last = approved.reduce((m, l) => (l.lastDay > m ? l.lastDay : m), today);
    const { data: appts, error: apptError } = await supabase
      .from('appointments')
      .select(
        'id, patient_id, doctor_member_id, starts_at, ends_at, patients(first_name, last_name)',
      )
      .eq('clinic_id', clinic.id)
      .in('status', ['bekliyor', 'onaylandi'])
      .in('doctor_member_id', [...new Set(approved.map((l) => l.memberId))])
      .gte('starts_at', new Date().toISOString())
      .lt('starts_at', fromClinicLocal(`${addDays(last, 1)}T00:00`))
      .order('starts_at');
    if (apptError) throw toAppError(apptError, 'Randevular yüklenemedi.');
    const names = new Map(doctors.map((d) => [d.id, d.name]));
    const affected = (appts ?? [])
      .filter((a) => {
        const start = toClinicLocal(a.starts_at);
        const dur = Math.round((Date.parse(a.ends_at) - Date.parse(a.starts_at)) / 60000);
        return !!appointmentHitsLeave(approved, a.doctor_member_id, start, dur);
      })
      .map((a): AffectedAppointment => ({
        appointmentId: a.id,
        patientId: a.patient_id,
        patientName: a.patients ? `${a.patients.first_name} ${a.patients.last_name}` : 'Hastasız',
        doctorName: names.get(a.doctor_member_id) ?? 'Hekim',
        start: toClinicLocal(a.starts_at),
      }));
    return { pending, decided, affected };
  }, [clinic.id, canDecide, canMove, doctors, member.id]);
  return useFocusLoad(
    load,
    {
      pending: 0,
      decided: [] as DoctorLeave[],
      affected: [] as AffectedAppointment[],
    },
    'İzinler yüklenemedi.',
  );
}

// ----------------------------------------------------------------------------
// Yazma (yalnızca veritabanı fonksiyonlarıyla)
// ----------------------------------------------------------------------------
export const leaveRepository = {
  /** Çalışan kendi için talep eder; yönetim doğrudan (onaylı) girer. */
  async request(
    clinicId: string,
    input: {
      memberId: string;
      firstDay: string;
      lastDay: string;
      /** Yarım gün: saatleri veritabanı klinik saatinden belirler */
      half?: LeaveHalf | null;
      start: number | null;
      end: number | null;
      reason: LeaveReason;
      note: string;
    },
  ) {
    const half = input.half ?? null;
    const hourly = !half && input.start != null && input.end != null;
    const { error } = await supabase.rpc('request_leave', {
      p_clinic: clinicId,
      p_member: input.memberId,
      p_first: input.firstDay,
      p_last: hourly || half ? input.firstDay : input.lastDay,
      p_half: half as never,
      p_starts: (hourly ? minutesToTime(input.start!) : null) as never,
      p_ends: (hourly ? minutesToTime(input.end!) : null) as never,
      p_reason: input.reason,
      p_note: input.note,
    });
    if (error) throw toAppError(error, 'İzin kaydedilemedi.');
  },
  async decide(leaveId: string, approve: boolean, note: string) {
    const { error } = await supabase.rpc('decide_leave', {
      p_leave: leaveId,
      p_approve: approve,
      p_note: note,
    });
    if (error) throw toAppError(error, 'Talep yanıtlanamadı.');
  },
  async remove(leaveId: string) {
    const { error } = await supabase.rpc('delete_leave', { p_leave: leaveId });
    if (error) throw toAppError(error, 'İzin silinemedi.');
  },
};
