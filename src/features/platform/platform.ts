/**
 * Yönetici paneli (platform): klinikleri listeler, yeni klinik açar, durdurur / yeniden açar.
 * Yalnızca platform yöneticisi kullanır; hasta verisi görünmez, yalnızca sayılar.
 */

import { useCallback, useEffect, useState } from 'react';

import { toAppError } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';

export type PlatformClinic = {
  id: string;
  name: string;
  createdAt: string;
  suspendedAt?: string;
  suspendedNote?: string;
  ownerName?: string;
  ownerEmail?: string;
  members: number;
  patients: number;
  appointments30d: number;
  lastActivity?: string;
};

export type NewClinicInput = {
  clinicName: string;
  ownerName: string;
  ownerEmail: string;
  ownerIsDoctor: boolean;
  chairs: number;
};

export type NewClinicResult = { clinicId: string; newAccount: boolean; mailSent: boolean };

export const platformRepository = {
  async list(): Promise<PlatformClinic[]> {
    const { data, error } = await supabase.rpc('platform_clinics');
    if (error) throw toAppError(error, 'Klinikler yüklenemedi.');
    return (data ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      createdAt: r.created_at,
      suspendedAt: r.suspended_at ?? undefined,
      suspendedNote: r.suspended_note ?? undefined,
      ownerName: r.owner_name ?? undefined,
      ownerEmail: r.owner_email ?? undefined,
      members: r.members ?? 0,
      patients: r.patients ?? 0,
      appointments30d: r.appointments_30d ?? 0,
      lastActivity: r.last_activity ?? undefined,
    }));
  },

  async create(input: NewClinicInput): Promise<NewClinicResult> {
    const { data, error } = await supabase.functions.invoke<NewClinicResult & { error?: string }>(
      'admin-create-clinic',
      { body: input },
    );
    if (error) {
      let message = 'Klinik açılamadı. Sunucuya ulaşılabildiğinden emin olun.';
      const ctx = (error as { context?: Response }).context;
      try {
        const body = ctx ? await ctx.json() : null;
        if (body?.error) message = body.error;
      } catch {
        // gövde okunamadıysa genel mesaj
      }
      throw new Error(message);
    }
    if (!data?.clinicId) throw new Error(data?.error ?? 'Klinik açılamadı.');
    return data;
  },

  async setSuspended(clinicId: string, suspend: boolean, note?: string) {
    const { error } = await supabase.rpc('platform_set_clinic_suspended', {
      p_clinic: clinicId,
      p_suspend: suspend,
      p_note: (note ?? null) as string,
    });
    if (error) throw toAppError(error, suspend ? 'Klinik durdurulamadı.' : 'Klinik açılamadı.');
  },
};

/** Panel gezinme dışında açıldığı için odak yerine sürümle yenilenir */
export function usePlatformClinics() {
  const [state, setState] = useState<{
    data: PlatformClinic[];
    loading: boolean;
    error: string | null;
  }>({ data: [], loading: true, error: null });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    platformRepository
      .list()
      .then((data) => active && setState({ data, loading: false, error: null }))
      .catch(
        (e) =>
          active &&
          setState((s) => ({
            ...s,
            loading: false,
            error: e instanceof Error ? e.message : 'Klinikler yüklenemedi.',
          })),
      );
    return () => {
      active = false;
    };
  }, [version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}
