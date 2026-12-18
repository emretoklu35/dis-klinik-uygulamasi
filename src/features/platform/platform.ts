/**
 * Yönetici paneli (platform): klinikler, paketler ve fiyatlar, abonelikler, yükseltme talepleri.
 * Yalnızca platform yöneticisi kullanır; hasta verisi görünmez, yalnızca sayılar.
 * Tutarlar TL, KDV hariç.
 */

import { useCallback, useEffect, useState } from 'react';

import type { Database } from '@/lib/database.types';
import { toAppError } from '@/lib/db-errors';
import { invokeFunction } from '@/lib/functions';
import { supabase } from '@/lib/supabase';
import {
  parseSubscription,
  type BillingPeriod,
  type Subscription,
  type UpgradeKind,
} from '@/features/subscription/subscription';
import { fetchAll } from '@/lib/fetch-all';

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
  subscription: Subscription | null;
  note?: string;
};

export type NewClinicInput = {
  clinicName: string;
  ownerName: string;
  ownerEmail: string;
  ownerIsDoctor: boolean;
  chairs: number;
  plan: string;
  trialDays: number;
  /** Deneme/demo için içine sahte hastalar, randevular, fiyatlar ve stok konur. */
  sampleData: boolean;
};

export type NewClinicResult = {
  clinicId: string;
  newAccount: boolean;
  mailSent: boolean;
  sampleAdded?: boolean;
};

export type DeleteClinicResult = { files: number; fileErrors: number; accounts: number };

type PlanRow = Database['public']['Tables']['plans']['Row'];

export type Plan = {
  code: string;
  name: string;
  tagline: string;
  monthlyPrice: number | null;
  yearlyPrice: number | null;
  extraDoctorMonthly: number | null;
  extraDoctorYearly: number | null;
  includedDoctors: number;
  maxDoctors: number | null;
  staffPerDoctor: number;
  storageGb: number;
  onSale: boolean;
  updatedAt: string;
};

const toPlan = (r: PlanRow): Plan => ({
  code: r.code,
  name: r.name,
  tagline: r.tagline ?? '',
  monthlyPrice: r.monthly_price,
  yearlyPrice: r.yearly_price,
  extraDoctorMonthly: r.extra_doctor_monthly,
  extraDoctorYearly: r.extra_doctor_yearly,
  includedDoctors: r.included_doctors,
  maxDoctors: r.max_doctors,
  staffPerDoctor: r.staff_per_doctor,
  storageGb: r.storage_gb,
  onSale: r.on_sale,
  updatedAt: r.updated_at,
});

export type PlanChange = {
  id: number;
  planCode: string;
  changedAt: string;
  changedBy?: string;
  oldValues: Record<string, unknown>;
  newValues: Record<string, unknown>;
};

export type SubscriptionInput = {
  plan: string;
  period: BillingPeriod;
  doctorSeats: number;
  agreedPrice: number | null;
  agreedExtra: number | null;
  discountPct: number | null;
  discountUntil: string | null;
  discountNote: string;
  doctorOverride: number | null;
  staffOverride: number | null;
  overrideUntil: string | null;
  note: string;
};

export type UpgradeRequest = {
  id: string;
  clinicId: string;
  clinicName: string;
  memberName?: string;
  kind: UpgradeKind;
  message?: string;
  status: Database['public']['Enums']['upgrade_status'];
  createdAt: string;
  resolvedAt?: string;
  resolvedNote?: string;
};

export type SubscriptionPayment = {
  id: number;
  amount: number | null;
  period: BillingPeriod;
  coversFrom: string;
  coversTo: string;
  recordedAt: string;
  note?: string;
};

// Supabase istemcisi undefined parametreleri göndermez; boş değerler null olarak gider.
const nul = <T>(v: T | null | undefined) => (v ?? null) as T;

export const platformRepository = {
  async list(): Promise<PlatformClinic[]> {
    const { data, error } = await fetchAll((a, b) =>
      supabase.rpc('platform_clinics').range(a, b),
    );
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
      subscription: parseSubscription(r.subscription),
      note: r.note ?? undefined,
    }));
  },

  async create(input: NewClinicInput): Promise<NewClinicResult> {
    const data = await invokeFunction<NewClinicResult>(
      'admin-create-clinic',
      input,
      'Klinik açılamadı. Sunucuya ulaşılabildiğinden emin olun.',
    );
    if (!data.clinicId) throw new Error('Klinik açılamadı.');
    return data;
  },

  /** Kliniği tüm verisi, dosyaları ve yalnızca ona bağlı hesaplarla siler. Geri alınamaz. */
  async remove(clinicId: string, confirmName: string): Promise<DeleteClinicResult> {
    return invokeFunction<DeleteClinicResult>(
      'admin-delete-clinic',
      { clinicId, confirmName },
      'Klinik silinemedi. Sunucuya ulaşılabildiğinden emin olun.',
    );
  },

  async setSuspended(clinicId: string, suspend: boolean, note?: string) {
    const { error } = await supabase.rpc('platform_set_clinic_suspended', {
      p_clinic: clinicId,
      p_suspend: suspend,
      p_note: nul(note),
    });
    if (error) throw toAppError(error, suspend ? 'Klinik durdurulamadı.' : 'Klinik açılamadı.');
  },

  async plans(): Promise<Plan[]> {
    const { data, error } = await supabase.from('plans').select('*').order('sort');
    if (error) throw toAppError(error, 'Paketler yüklenemedi.');
    return (data ?? []).map(toPlan);
  },

  async savePlan(p: Plan) {
    const { error } = await supabase.rpc('platform_save_plan', {
      p_code: p.code,
      p_name: p.name,
      p_tagline: p.tagline,
      p_monthly: nul(p.monthlyPrice),
      p_yearly: nul(p.yearlyPrice),
      p_extra_monthly: nul(p.extraDoctorMonthly),
      p_extra_yearly: nul(p.extraDoctorYearly),
      p_included: p.includedDoctors,
      p_max: nul(p.maxDoctors),
      p_staff_per_doctor: p.staffPerDoctor,
      p_storage_gb: p.storageGb,
      p_on_sale: p.onSale,
    });
    if (error) throw toAppError(error, 'Paket kaydedilemedi.');
  },

  async planHistory(): Promise<PlanChange[]> {
    const { data, error } = await supabase.rpc('platform_plan_history');
    if (error) throw toAppError(error, 'Fiyat geçmişi yüklenemedi.');
    return (data ?? []).map((r) => ({
      id: r.id,
      planCode: r.plan_code,
      changedAt: r.changed_at,
      changedBy: r.changed_by ?? undefined,
      oldValues: (r.old_values ?? {}) as Record<string, unknown>,
      newValues: (r.new_values ?? {}) as Record<string, unknown>,
    }));
  },

  async saveSubscription(clinicId: string, s: SubscriptionInput) {
    const { error } = await supabase.rpc('platform_save_subscription', {
      p_clinic: clinicId,
      p_plan: s.plan,
      p_period: s.period,
      p_doctor_seats: s.doctorSeats,
      p_agreed_price: nul(s.agreedPrice),
      p_agreed_extra: nul(s.agreedExtra),
      p_discount_pct: nul(s.discountPct),
      p_discount_until: nul(s.discountUntil),
      p_discount_note: s.discountNote,
      p_doctor_override: nul(s.doctorOverride),
      p_staff_override: nul(s.staffOverride),
      p_override_until: nul(s.overrideUntil),
      p_note: s.note,
    });
    if (error) throw toAppError(error, 'Abonelik kaydedilemedi.');
  },

  async setStatus(
    clinicId: string,
    status: Database['public']['Enums']['subscription_status'],
    trialDays?: number,
  ) {
    const { error } = await supabase.rpc('platform_set_subscription_status', {
      p_clinic: clinicId,
      p_status: status,
      p_trial_days: nul(trialDays),
    });
    if (error) throw toAppError(error, 'Durum değiştirilemedi.');
  },

  async recordPayment(clinicId: string, note?: string): Promise<string> {
    const { data, error } = await supabase.rpc('platform_record_payment', {
      p_clinic: clinicId,
      p_note: nul(note),
    });
    if (error) throw toAppError(error, 'Ödeme kaydedilemedi.');
    return data;
  },

  async scheduleReprice(clinicId: string, enable: boolean): Promise<string | null> {
    const { data, error } = await supabase.rpc('platform_schedule_reprice', {
      p_clinic: clinicId,
      p_enable: enable,
    });
    if (error) throw toAppError(error, 'Fiyat geçişi planlanamadı.');
    return data ?? null;
  },

  async payments(clinicId: string): Promise<SubscriptionPayment[]> {
    const { data, error } = await fetchAll((a, b) =>
      supabase.rpc('platform_payments', { p_clinic: clinicId }).range(a, b),
    );
    if (error) throw toAppError(error, 'Ödemeler yüklenemedi.');
    return (data ?? []).map((r) => ({
      id: r.id,
      amount: r.amount,
      period: r.period,
      coversFrom: r.covers_from,
      coversTo: r.covers_to,
      recordedAt: r.recorded_at,
      note: r.note ?? undefined,
    }));
  },

  async requests(): Promise<UpgradeRequest[]> {
    const { data, error } = await fetchAll((a, b) =>
      supabase.rpc('platform_upgrade_requests').range(a, b),
    );
    if (error) throw toAppError(error, 'Talepler yüklenemedi.');
    return (data ?? []).map((r) => ({
      id: r.id,
      clinicId: r.clinic_id,
      clinicName: r.clinic_name,
      memberName: r.member_name ?? undefined,
      kind: r.kind,
      message: r.message ?? undefined,
      status: r.status,
      createdAt: r.created_at,
      resolvedAt: r.resolved_at ?? undefined,
      resolvedNote: r.resolved_note ?? undefined,
    }));
  },

  async resolveRequest(id: string, done: boolean, note?: string) {
    const { error } = await supabase.rpc('platform_resolve_upgrade', {
      p_id: id,
      p_status: done ? 'tamamlandi' : 'reddedildi',
      p_note: nul(note),
    });
    if (error) throw toAppError(error, 'Talep kapatılamadı.');
  },
};

/**
 * Panel gezinme dışında açıldığı için odak yerine sürümle yenilenir.
 * `load` useCallback ile sabitlenmeli ya da modül düzeyinde olmalı.
 */
export function usePlatformData<T>(load: () => Promise<T>, initial: T, errorMessage: string) {
  const [state, setState] = useState<{ data: T; loading: boolean; error: string | null }>({
    data: initial,
    loading: true,
    error: null,
  });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    load()
      .then((data) => active && setState({ data, loading: false, error: null }))
      .catch(
        (e) =>
          active &&
          setState((s) => ({
            ...s,
            loading: false,
            error: e instanceof Error ? e.message : errorMessage,
          })),
      );
    return () => {
      active = false;
    };
  }, [load, errorMessage, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}

const EMPTY_CLINICS: PlatformClinic[] = [];
const listClinics = () => platformRepository.list();

export function usePlatformClinics() {
  return usePlatformData(listClinics, EMPTY_CLINICS, 'Klinikler yüklenemedi.');
}
