/**
 * Randevu süreleri: randevu türüne ve işleme göre varsayılan süre.
 * Formda tür ya da işlem seçilince süre buradan gelir; yönetim Ayarlar'dan düzenler.
 */

import type { ClinicInfo } from '@/features/session/session-context';
import { toAppError } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';

import type { VisitType } from './types';

export type Durations = ClinicInfo['durations'];

/** Yazılan işlem adına karşılık gelen süre (büyük/küçük harf ve baştaki/sondaki boşluk önemsiz) */
export function procedureDuration(durations: Durations, procedure: string) {
  const key = procedure.trim().toLocaleLowerCase('tr-TR');
  if (!key) return undefined;
  return durations.procedures.find((p) => p.name.toLocaleLowerCase('tr-TR') === key)?.min;
}

export function typeDuration(durations: Durations, type: VisitType) {
  return durations.byType[type];
}

export const durationRepository = {
  async save(clinicId: string, d: Durations) {
    const { error } = await supabase.rpc('set_appointment_durations', {
      p_clinic: clinicId,
      p_types: d.byType,
      p_procedures: d.procedures.map((p) => ({ name: p.name.trim(), min: p.min })),
    });
    if (error) throw toAppError(error, 'Süreler kaydedilemedi.');
  },
};
