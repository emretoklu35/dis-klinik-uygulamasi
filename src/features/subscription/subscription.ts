/**
 * Paket ve abonelik (klinik tarafı): paket, durum, hekim/personel doluluğu, yükseltme talebi
 * ve kişi daveti. Sınırlar ve salt okunur durum veritabanında uygulanır; buradaki bilgi
 * yalnızca göstermek içindir.
 */

import { useCallback } from 'react';

import type { Database } from '@/lib/database.types';
import { toAppError } from '@/lib/db-errors';
import { invokeFunction } from '@/lib/functions';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';
import { useClinicSession, type ClinicRole } from '@/features/session/session-context';

export type SubscriptionState =
  'deneme' | 'deneme_bitti' | 'aktif' | 'gecikti' | 'salt_okunur' | 'iptal' | 'durduruldu';

export type BillingPeriod = Database['public']['Enums']['billing_period'];
export type UpgradeKind = Database['public']['Enums']['upgrade_kind'];

/** Tutarlar TL, KDV hariç (fiyat alanları yalnızca sahibe ve panele gelir) */
export type Subscription = {
  planCode: string;
  planName: string;
  state: SubscriptionState;
  period: BillingPeriod;
  doctorSeats: number;
  includedDoctors: number;
  maxDoctors: number | null;
  storageGb: number;
  trialEndsAt: string | null;
  paidUntil: string | null;
  doctorLimit: number | null;
  staffLimit: number | null;
  doctorsUsed: number;
  staffUsed: number;
  overrideUntil: string | null;
  openRequests: number;
  agreedPrice?: number | null;
  agreedExtraDoctor?: number | null;
  amount?: number | null;
  listPrice?: number | null;
  listExtra?: number | null;
  repriceOn?: string | null;
  discountPct?: number | null;
  discountUntil?: string | null;
  discountNote?: string | null;
  doctorLimitOverride?: number | null;
  staffLimitOverride?: number | null;
  overrideUntilDate?: string | null;
};

export const STATE_LABEL: Record<SubscriptionState, string> = {
  deneme: 'Deneme',
  deneme_bitti: 'Deneme bitti',
  aktif: 'Aktif',
  gecikti: 'Ödeme gecikti',
  salt_okunur: 'Salt okunur',
  iptal: 'İptal',
  durduruldu: 'Durduruldu',
};

export const STATE_TONE: Record<
  SubscriptionState,
  'primary' | 'success' | 'warning' | 'danger' | 'muted'
> = {
  deneme: 'primary',
  deneme_bitti: 'danger',
  aktif: 'success',
  gecikti: 'warning',
  salt_okunur: 'danger',
  iptal: 'muted',
  durduruldu: 'danger',
};

export const PERIOD_LABEL: Record<BillingPeriod, string> = { aylik: 'Aylık', yillik: 'Yıllık' };

/** Yazma yapılabilen durumlar (veritabanındaki clinic_writable ile aynı) */
export function isWritable(state: SubscriptionState) {
  return state === 'deneme' || state === 'aktif' || state === 'gecikti';
}

type Json = Record<string, unknown>;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function parseSubscription(raw: unknown): Subscription | null {
  if (!raw || typeof raw !== 'object') return null;
  const j = raw as Json;
  return {
    planCode: String(j.plan_code),
    planName: String(j.plan_name),
    state: j.state as SubscriptionState,
    period: j.period as BillingPeriod,
    doctorSeats: Number(j.doctor_seats),
    includedDoctors: Number(j.included_doctors),
    maxDoctors: num(j.max_doctors),
    storageGb: Number(j.storage_gb),
    trialEndsAt: str(j.trial_ends_at),
    paidUntil: str(j.paid_until),
    doctorLimit: num(j.doctor_limit),
    staffLimit: num(j.staff_limit),
    doctorsUsed: Number(j.doctors_used ?? 0),
    staffUsed: Number(j.staff_used ?? 0),
    overrideUntil: str(j.override_until),
    openRequests: Number(j.open_requests ?? 0),
    agreedPrice: num(j.agreed_price),
    agreedExtraDoctor: num(j.agreed_extra_doctor),
    amount: num(j.amount),
    listPrice: num(j.list_price),
    listExtra: num(j.list_extra),
    repriceOn: str(j.reprice_on),
    discountPct: num(j.discount_pct),
    discountUntil: str(j.discount_until),
    discountNote: str(j.discount_note),
    doctorLimitOverride: num(j.doctor_limit_override),
    staffLimitOverride: num(j.staff_limit_override),
    overrideUntilDate: str(j.override_until_date),
  };
}

/** TL tutarı: 2950 → "₺2.950" (kuruş varsa gösterilir) */
export function formatLira(value: number | null | undefined) {
  if (value === null || value === undefined) return '—';
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/** "2026-12-17T…" ya da "2026-12-17" → kalan gün (bugün biterse 0) */
export function daysLeft(dateOrIso: string | null, now = new Date()) {
  if (!dateOrIso) return null;
  const end = new Date(dateOrIso.length === 10 ? `${dateOrIso}T23:59:59` : dateOrIso);
  return Math.ceil((end.getTime() - now.getTime()) / 86_400_000);
}

export const subscriptionRepository = {
  async get(clinicId: string): Promise<Subscription | null> {
    const { data, error } = await supabase.rpc('clinic_plan', { p_clinic: clinicId });
    if (error) throw toAppError(error, 'Paket bilgisi yüklenemedi.');
    return parseSubscription(data);
  },
  async requestUpgrade(clinicId: string, kind: UpgradeKind, message: string) {
    const { error } = await supabase.rpc('request_upgrade', {
      p_clinic: clinicId,
      p_kind: kind,
      p_message: message,
    });
    if (error) throw toAppError(error, 'Talep gönderilemedi.');
  },
  invite(input: { clinicId: string; name: string; email: string; roles: ClinicRole[] }) {
    return invokeFunction<{ memberId: string; newAccount: boolean; mailSent: boolean }>(
      'invite-member',
      input,
      'Kişi eklenemedi. Sunucuya ulaşılabildiğinden emin olun.',
    );
  },
};

export function useSubscription() {
  const { clinic } = useClinicSession();
  const load = useCallback(() => subscriptionRepository.get(clinic.id), [clinic.id]);
  return useFocusLoad(load, null as Subscription | null, 'Paket bilgisi yüklenemedi.');
}
