/**
 * Hekime göre randevu uygunluğu: hekimin çalışma planı, randevuları ve boş koltuk.
 * Resepsiyon saati hekime göre seçer; koltuk kendiliğinden atanır (önce hekimin koltuğu).
 * Asıl çakışma koruması veritabanındadır (aynı hekim / aynı koltuk exclusion constraint).
 */

import type { ClinicInfo, DoctorPlan, StaffRef } from '@/features/session/session-context';
import { isoWeekday, minutesToTime, nowLocalDateTime, timeToMinutes } from '@/lib/dates';

import { isWorkingDay } from './clinic';
import { blocksTime } from './rules';
import type { Appointment } from './types';

export type DoctorDay =
  | { working: false; reason: 'klinik' | 'plan' }
  | {
      working: true;
      start: number;
      end: number;
      breakStart: number | null;
      breakEnd: number | null;
    };

/** Hekimin o gün çalışıp çalışmadığı ve saatleri. Planı yoksa klinik saatleri geçerli. */
export function doctorDay(
  dayKey: string,
  clinic: ClinicInfo,
  plan: DoctorPlan | undefined,
): DoctorDay {
  if (!isWorkingDay(dayKey, clinic)) return { working: false, reason: 'klinik' };
  if (!plan) {
    return {
      working: true,
      start: clinic.openMin,
      end: clinic.closeMin,
      breakStart: null,
      breakEnd: null,
    };
  }
  const h = plan.hours[isoWeekday(dayKey)];
  if (!h) return { working: false, reason: 'plan' };
  return {
    working: true,
    start: Math.max(h.start, clinic.openMin),
    end: Math.min(h.end, clinic.closeMin),
    breakStart: plan.breakStart,
    breakEnd: plan.breakEnd,
  };
}

/** "09:00–18:00" ya da "Çalışmıyor" */
export function doctorDayLabel(d: DoctorDay) {
  return d.working ? `${minutesToTime(d.start)}–${minutesToTime(d.end)}` : 'Çalışmıyor';
}

/** Saat hekimin mesaisi içinde mi (öğle arası hariç)? Gösterilmeyecek saatler için false. */
export function insideShift(d: DoctorDay, startMin: number) {
  if (!d.working) return false;
  if (startMin < d.start || startMin >= d.end) return false;
  if (
    d.breakStart != null &&
    d.breakEnd != null &&
    startMin >= d.breakStart &&
    startMin < d.breakEnd
  )
    return false;
  return true;
}

const overlaps = (s: number, e: number, a: Appointment) => {
  const as = timeToMinutes(a.start.split('T')[1]);
  return s < as + a.durationMin && e > as;
};

export type SlotCheck =
  { ok: true; chairId: string; freeChairIds: string[] } | { ok: false; reason: string };

/**
 * Bir başlangıç saatinin hekim için uygunluğu ve atanacak koltuk.
 * `preferredChairId`: elle seçilen koltuk (boşsa o verilir), yoksa hekimin varsayılanı.
 */
export function checkSlot(opts: {
  dayKey: string;
  startMin: number;
  durationMin: number;
  doctorId: string;
  clinic: ClinicInfo;
  plan: DoctorPlan | undefined;
  chairs: StaffRef[];
  dayAppointments: Appointment[];
  ignoreId?: string;
  preferredChairId?: string | null;
  allowPast?: boolean;
}): SlotCheck {
  const { dayKey, startMin, durationMin, doctorId, clinic, plan, chairs } = opts;
  const day = doctorDay(dayKey, clinic, plan);
  if (!day.working) {
    return {
      ok: false,
      reason: day.reason === 'klinik' ? 'Klinik bu gün kapalı.' : 'Hekim bu gün çalışmıyor.',
    };
  }
  const endMin = startMin + durationMin;
  if (startMin < day.start)
    return { ok: false, reason: `Hekim ${minutesToTime(day.start)}’da başlıyor.` };
  if (endMin > day.end)
    return { ok: false, reason: `Süre hekimin mesaisine (${minutesToTime(day.end)}) sığmıyor.` };
  if (
    day.breakStart != null &&
    day.breakEnd != null &&
    startMin < day.breakEnd &&
    endMin > day.breakStart
  ) {
    return {
      ok: false,
      reason: `Öğle arasına (${minutesToTime(day.breakStart)}–${minutesToTime(day.breakEnd)}) denk geliyor.`,
    };
  }
  if (!opts.allowPast && `${dayKey}T${minutesToTime(startMin)}` < nowLocalDateTime()) {
    return { ok: false, reason: 'Geçmiş bir saate randevu verilemez.' };
  }

  const same = opts.dayAppointments.filter(
    (a) =>
      a.id !== opts.ignoreId &&
      blocksTime(a) &&
      a.start.startsWith(dayKey) &&
      overlaps(startMin, endMin, a),
  );
  const busy = same.find((a) => a.doctorMemberId === doctorId);
  if (busy) {
    return {
      ok: false,
      reason: `${busy.doctorName} ${busy.start.split('T')[1]}’de ${busy.patientName} ile meşgul.`,
    };
  }
  const taken = new Set(same.map((a) => a.chairId));
  const free = chairs.filter((c) => !taken.has(c.id)).map((c) => c.id);
  if (free.length === 0) return { ok: false, reason: 'Bu saatte boş koltuk yok.' };

  const pick = [opts.preferredChairId, plan?.defaultChairId].find((c) => c && free.includes(c));
  return { ok: true, chairId: pick ?? free[0], freeChairIds: free };
}

/** Takvimde hekim sütununda gri gösterilecek aralıklar (dakika). */
export function offBlocks(d: DoctorDay, clinic: ClinicInfo) {
  if (!d.working) return [{ start: clinic.openMin, end: clinic.closeMin, label: 'Çalışmıyor' }];
  const out: { start: number; end: number; label: string }[] = [];
  if (d.start > clinic.openMin)
    out.push({
      start: clinic.openMin,
      end: d.start,
      label: `${minutesToTime(d.start)}’da başlıyor`,
    });
  if (d.end < clinic.closeMin)
    out.push({ start: d.end, end: clinic.closeMin, label: `${minutesToTime(d.end)}’de çıkıyor` });
  if (d.breakStart != null && d.breakEnd != null && d.breakStart >= d.start && d.breakEnd <= d.end)
    out.push({ start: d.breakStart, end: d.breakEnd, label: 'Öğle arası' });
  return out;
}
