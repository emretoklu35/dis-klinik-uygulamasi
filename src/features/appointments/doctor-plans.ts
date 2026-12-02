/**
 * Hekim çalışma planı (Ayarlar → Hekim Çalışma Planı): haftalık günler/saatler, öğle arası,
 * varsayılan koltuk. Yalnızca sahip ve yönetici kaydeder (klinik.yonet).
 */

import type { DoctorPlan } from '@/features/session/session-context';
import { minutesToTime } from '@/lib/dates';
import { toAppError } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';

export const doctorPlanRepository = {
  async save(clinicId: string, memberId: string, plan: DoctorPlan) {
    const hours = Object.entries(plan.hours)
      .filter((e): e is [string, { start: number; end: number }] => !!e[1])
      .map(([weekday, h]) => ({
        weekday: Number(weekday),
        starts: minutesToTime(h.start),
        ends: minutesToTime(h.end),
      }))
      .sort((a, b) => a.weekday - b.weekday);
    const hasBreak = plan.breakStart !== null && plan.breakEnd !== null;
    // RPC değer döndürmez (void); bu yüzden unwrap yerine yalnızca hata kontrolü
    const { error } = await supabase.rpc('save_doctor_plan', {
      p_clinic: clinicId,
      p_member: memberId,
      p_default_chair: (plan.defaultChairId ?? null) as never,
      p_break_start: (hasBreak ? minutesToTime(plan.breakStart!) : null) as never,
      p_break_end: (hasBreak ? minutesToTime(plan.breakEnd!) : null) as never,
      p_hours: hours,
    });
    if (error) throw toAppError(error, 'Çalışma planı kaydedilemedi.');
  },
};
