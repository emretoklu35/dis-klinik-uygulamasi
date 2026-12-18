/**
 * Aranacaklar: sistemin randevu, tedavi, taksit ve plan kayıtlarından çıkardığı arama listesi.
 * Arama sonucu kaydedilir; ulaşılamayan hasta ertesi gün yeniden listeye düşer.
 */

import { useCallback } from 'react';

import { useClinicSession } from '@/features/session/session-context';
import { toAppError } from '@/lib/db-errors';
import { formatTL } from '@/lib/money';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';
import { fetchAll } from '@/lib/fetch-all';

export type CallReason = 'gelmedi' | 'sonraki' | 'sonrasi' | 'kontrol' | 'taksit' | 'yarim';
export type CallOutcome = 'randevu' | 'ulasilamadi' | 'sonra' | 'istemiyor';

export type CallItem = {
  key: string;
  patientId: string;
  name: string;
  phone?: string;
  reason: CallReason;
  refId?: string;
  refAt?: string;
  label?: string;
  amount?: number;
  n1?: number;
  n2?: number;
  attempts: number;
  lastOutcome?: CallOutcome;
};

export const reasonInfo: Record<
  CallReason,
  { label: string; color: string; soft: string; source: string }
> = {
  gelmedi: {
    label: 'Gelmedi',
    color: '#B42318',
    soft: '#FDE8E6',
    source: 'Son 7 günde randevusuna gelmeyen, yeni randevusu olmayan hasta',
  },
  sonraki: {
    label: 'Sonraki seans',
    color: '#1E4FBF',
    soft: '#EEF2FB',
    source: 'Hekimin istediği sonraki seans için randevu verilmeden çıkan hasta',
  },
  sonrasi: {
    label: 'Tedavi sonrası',
    color: '#0B5E5A',
    soft: '#E8F5F3',
    source: 'Çekim, implant ve cerrahi sonrası ertesi gün “nasılsınız” araması',
  },
  taksit: {
    label: 'Taksit',
    color: '#8A3A06',
    soft: '#FDF0E1',
    source: 'Vadesi 3 günden fazla geçen taksit',
  },
  yarim: {
    label: 'Yarım plan',
    color: '#6B3FA0',
    soft: '#F4EEFB',
    source: 'Tedavisi başlamış ama randevusu olmayan plan',
  },
  kontrol: {
    label: 'Kontrol zamanı',
    color: '#1E4FBF',
    soft: '#EEF2FB',
    source: 'Son ziyaretinden bu yana kontrol süresi dolan hasta',
  },
};

export const outcomeInfo: Record<CallOutcome, string> = {
  randevu: 'Randevu verildi',
  ulasilamadi: 'Ulaşılamadı · yarın tekrar listede',
  sonra: 'Daha sonra · 2 gün sonra listede',
  istemiyor: 'İstemiyor · listeden çıktı',
};

const day = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }) : '';
const time = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '';

/** Arama nedeninin kısa açıklaması */
export function callContext(c: CallItem) {
  switch (c.reason) {
    case 'gelmedi':
      return `${day(c.refAt)} ${time(c.refAt)} · ${c.label ?? ''} randevusuna gelmedi`;
    case 'sonraki': {
      const target =
        c.refAt && c.n1 !== undefined ? new Date(Date.parse(c.refAt) + c.n1 * 864e5) : undefined;
      return `Hekim istedi: ${c.label ?? 'sonraki seans'} · ${c.n2 ?? '?'} dk${
        target
          ? ` · ${target.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })} civarı`
          : ''
      } · randevu verilmedi`;
    }
    case 'sonrasi':
      return `${day(c.refAt)} · ${c.label ?? 'tedavi'} · ağrı, kanama, şişlik sorulacak`;
    case 'taksit': {
      const days = c.refAt ? Math.floor((Date.now() - Date.parse(c.refAt)) / 864e5) : 0;
      return `${c.label ?? 'Ödeme planı'} · ${c.n1}/${c.n2}. taksit · ${formatTL(c.amount ?? 0)} · ${days} gün gecikti`;
    }
    case 'yarim':
      return `${c.label ?? 'Plan'} · ${c.n1}/${c.n2} işlem yapıldı · randevusu yok`;
    case 'kontrol':
      return `Son ziyaret ${day(c.refAt)} · kontrol zamanı geldi`;
  }
}

export const callsRepository = {
  async list(clinicId: string): Promise<CallItem[]> {
    const { data, error } = await fetchAll((a, b) =>
      supabase.rpc('call_list', { p_clinic: clinicId }).range(a, b),
    );
    if (error) throw toAppError(error, 'Arama listesi yüklenemedi.');
    return (data ?? []).map((r) => ({
      key: `${r.patient_id}:${r.reason}:${r.ref_id ?? ''}`,
      patientId: r.patient_id,
      name: r.full_name,
      phone: r.phone ?? undefined,
      reason: r.reason as CallReason,
      refId: r.ref_id ?? undefined,
      refAt: r.ref_at ?? undefined,
      label: r.label ?? undefined,
      amount: r.amount ?? undefined,
      n1: r.n1 ?? undefined,
      n2: r.n2 ?? undefined,
      attempts: r.attempts,
      lastOutcome: (r.last_outcome as CallOutcome | null) ?? undefined,
    }));
  },

  async log(clinicId: string, c: CallItem, outcome: CallOutcome, note?: string) {
    const { error } = await supabase.rpc('log_call', {
      p_clinic: clinicId,
      p_patient: c.patientId,
      p_reason: c.reason,
      p_ref: (c.refId ?? null) as string,
      p_outcome: outcome,
      p_note: (note || null) as string,
    });
    if (error) throw toAppError(error, 'Arama kaydedilemedi.');
  },
};

export function useCallList(enabled: boolean) {
  const { clinic } = useClinicSession();
  const load = useCallback(
    () => (enabled ? callsRepository.list(clinic.id) : Promise.resolve([])),
    [clinic.id, enabled],
  );
  return useFocusLoad<CallItem[]>(load, [], 'Arama listesi yüklenemedi.');
}
