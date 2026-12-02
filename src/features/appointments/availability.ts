/**
 * Hekime göre randevu uygunluğu: hekimin çalışma planı, randevuları ve boş koltuk.
 * Resepsiyon saati hekime göre seçer; koltuk kendiliğinden atanır (önce hekimin koltuğu).
 * Asıl çakışma koruması veritabanındadır (aynı hekim / aynı koltuk exclusion constraint).
 */

import type { ClinicInfo, DoctorPlan, StaffRef } from '@/features/session/session-context';
import { isoWeekday, minutesToTime, nowLocalDateTime, timeToMinutes } from '@/lib/dates';

import { isWorkingDay } from './clinic';
import { leavesOn, type DoctorLeave } from './leaves';
import { blocksTime } from './rules';
import type { Appointment } from './types';

export type DoctorDay =
  | { working: false; reason: 'klinik' | 'plan' | 'izin' }
  | {
      working: true;
      start: number;
      end: number;
      breakStart: number | null;
      breakEnd: number | null;
      /** O günkü saatli izinler (onaylı) */
      leaves: { start: number; end: number }[];
    };

/**
 * Hekimin o gün çalışıp çalışmadığı ve saatleri. Planı yoksa klinik saatleri geçerli.
 * `leaves`: onaylı izinler (herhangi bir hekim/gün; burada hekime ve güne göre süzülür).
 */
export function doctorDay(
  dayKey: string,
  clinic: ClinicInfo,
  plan: DoctorPlan | undefined,
  leaves: DoctorLeave[] = [],
  memberId?: string,
): DoctorDay {
  if (!isWorkingDay(dayKey, clinic)) return { working: false, reason: 'klinik' };
  const todays = memberId ? leavesOn(leaves, memberId, dayKey) : [];
  if (todays.some((l) => l.start == null || l.end == null))
    return { working: false, reason: 'izin' };
  const hourly = todays.map((l) => ({ start: l.start!, end: l.end! }));
  if (!plan) {
    return {
      working: true,
      start: clinic.openMin,
      end: clinic.closeMin,
      breakStart: null,
      breakEnd: null,
      leaves: hourly,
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
    leaves: hourly,
  };
}

/** "09:00–18:00", "İzinli" ya da "Çalışmıyor" */
export function doctorDayLabel(d: DoctorDay) {
  if (d.working) {
    const base = `${minutesToTime(d.start)}–${minutesToTime(d.end)}`;
    return d.leaves.length ? `${base} · kısmen izinli` : base;
  }
  return d.reason === 'izin' ? 'İzinli' : 'Çalışmıyor';
}

/** Gün kapalıysa nedeni (form uyarıları için) */
export function closedReason(d: DoctorDay, doctorName = 'Hekim') {
  if (d.working) return null;
  if (d.reason === 'klinik') return 'Klinik bu gün kapalı.';
  if (d.reason === 'izin') return `${doctorName} bu gün izinli.`;
  return `${doctorName} bu gün çalışmıyor.`;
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
  if (d.leaves.some((l) => startMin >= l.start && startMin < l.end)) return false;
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
  /** Onaylı izinler (hekime/güne göre burada süzülür) */
  leaves?: DoctorLeave[];
  chairs: StaffRef[];
  dayAppointments: Appointment[];
  ignoreId?: string;
  preferredChairId?: string | null;
  allowPast?: boolean;
}): SlotCheck {
  const { dayKey, startMin, durationMin, doctorId, clinic, plan, chairs } = opts;
  const day = doctorDay(dayKey, clinic, plan, opts.leaves, doctorId);
  if (!day.working) return { ok: false, reason: closedReason(day)! };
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
  const leave = day.leaves.find((l) => startMin < l.end && endMin > l.start);
  if (leave) {
    return {
      ok: false,
      reason: `Hekim ${minutesToTime(leave.start)}–${minutesToTime(leave.end)} arası izinli.`,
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
  if (!d.working)
    return [
      {
        start: clinic.openMin,
        end: clinic.closeMin,
        label: d.reason === 'izin' ? 'İzinli' : 'Çalışmıyor',
      },
    ];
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
  for (const l of d.leaves) {
    const start = Math.max(l.start, d.start);
    const end = Math.min(l.end, d.end);
    if (end > start) out.push({ start, end, label: 'İzinli' });
  }
  return out;
}
