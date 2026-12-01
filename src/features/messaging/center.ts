/**
 * İletişim merkezi ekranının ek sorguları: hasta adıyla son mesajlar, kuyruk sayısı
 * ve iletişim izni oranı. (Temel depo: messaging.ts)
 */

import { useCallback } from 'react';

import { useClinicSession } from '@/features/session/session-context';
import { unwrap } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';

import type { Channel, OutboxMessage } from './messaging';

export type OutboxRow = OutboxMessage & { patientName: string };

export type CenterStats = {
  /** Kuyrukta bekleyen mesaj sayısı */
  queued: number;
  /** Arşivlenmemiş hasta sayısı */
  patients: number;
  /** SMS ya da WhatsApp izni olan hasta sayısı */
  consented: number;
};

export const messagingCenterRepository = {
  async recent(clinicId: string, limit = 20): Promise<OutboxRow[]> {
    const rows = unwrap(
      await supabase
        .from('message_outbox')
        .select(
          'id, patient_id, channel, kind, body, status, created_at, patients(first_name, last_name)',
        )
        .eq('clinic_id', clinicId)
        .order('created_at', { ascending: false })
        .limit(limit),
      'Mesajlar yüklenemedi.',
    );
    return rows.map((r) => ({
      id: r.id,
      patientId: r.patient_id,
      patientName: r.patients ? `${r.patients.first_name} ${r.patients.last_name}` : '—',
      channel: r.channel as Channel,
      kind: r.kind,
      body: r.body,
      status: r.status as OutboxMessage['status'],
      createdAt: r.created_at,
    }));
  },

  async stats(clinicId: string): Promise<CenterStats> {
    const [queued, patients, consented] = await Promise.all([
      supabase
        .from('message_outbox')
        .select('id', { count: 'exact', head: true })
        .eq('clinic_id', clinicId)
        .eq('status', 'kuyrukta'),
      supabase
        .from('patients')
        .select('id', { count: 'exact', head: true })
        .eq('clinic_id', clinicId)
        .is('archived_at', null),
      supabase
        .from('patients')
        .select('id', { count: 'exact', head: true })
        .eq('clinic_id', clinicId)
        .is('archived_at', null)
        .or('sms_ok.eq.true,whatsapp_ok.eq.true'),
    ]);
    for (const r of [queued, patients, consented]) if (r.error) throw r.error;
    return {
      queued: queued.count ?? 0,
      patients: patients.count ?? 0,
      consented: consented.count ?? 0,
    };
  },
};

export function useRecentMessages(enabled = true) {
  const { clinic } = useClinicSession();
  const load = useCallback(
    () => (enabled ? messagingCenterRepository.recent(clinic.id) : Promise.resolve([])),
    [clinic.id, enabled],
  );
  return useFocusLoad<OutboxRow[]>(load, [], 'Mesajlar yüklenemedi.');
}

export function useCenterStats(enabled = true) {
  const { clinic } = useClinicSession();
  const load = useCallback(
    () =>
      enabled
        ? messagingCenterRepository.stats(clinic.id)
        : Promise.resolve({ queued: 0, patients: 0, consented: 0 }),
    [clinic.id, enabled],
  );
  return useFocusLoad<CenterStats>(
    load,
    { queued: 0, patients: 0, consented: 0 },
    'Özet yüklenemedi.',
  );
}
