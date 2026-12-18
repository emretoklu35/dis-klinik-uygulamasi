/**
 * İletişim: otomasyon ayarları, gönderim kuyruğu, kontrol çağrısı (recall) listesi,
 * bekleme listesi ve online randevu talepleri.
 *
 * Not: Mesajlar henüz gerçek bir WhatsApp/SMS sağlayıcısına gitmez; message_outbox'a
 * "kuyrukta" olarak yazılır. Ekranlar bunu açıkça belirtir.
 */

import { useCallback } from 'react';

import { useClinicSession } from '@/features/session/session-context';
import { toClinicLocal } from '@/lib/dates';
import { unwrap } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';
import { fetchAll } from '@/lib/fetch-all';

export type AutomationKind =
  'randevu_24s' | 'randevu_2s' | 'form' | 'recall' | 'taksit' | 'anket' | 'dogum_gunu';

export const automationInfo: Record<AutomationKind, { title: string; when: string }> = {
  randevu_24s: {
    title: 'Randevu hatırlatma',
    when: '24 saat önce · "Evet / Değiştir" yanıtlı',
  },
  randevu_2s: { title: 'Yola çıkma hatırlatması', when: '2 saat önce · konum linkiyle' },
  form: { title: 'Dijital anamnez ve KVKK formu', when: 'Yeni hastaya randevu oluşunca' },
  recall: { title: 'Kontrol çağrısı', when: 'Son ziyaretten kontrol süresi kadar sonra' },
  taksit: { title: 'Taksit hatırlatma', when: 'Vadeden 3 gün önce ve gecikmenin 1. günü' },
  anket: { title: 'Memnuniyet anketi', when: 'Seanstan 3 saat sonra' },
  dogum_gunu: { title: 'Doğum günü mesajı', when: 'Sabah 10:00' },
};

export const AUTOMATION_ORDER = Object.keys(automationInfo) as AutomationKind[];

export type Channel = 'whatsapp' | 'sms';

export type OutboxMessage = {
  id: string;
  patientId: string;
  channel: Channel;
  kind: string;
  body: string;
  status: 'kuyrukta' | 'gonderildi' | 'basarisiz';
  createdAt: string;
};

export type RecallPatient = {
  patientId: string;
  fullName: string;
  phone: string;
  lastVisit: string;
  dueDate: string;
  smsOk: boolean;
  whatsappOk: boolean;
};

export type WaitlistEntry = {
  id: string;
  patientId: string;
  patientName: string;
  procedure: string;
  preference?: string;
  createdAt: string;
};

export type AppointmentRequest = {
  id: string;
  fullName: string;
  phone: string;
  procedure?: string;
  /** Klinik yerel tarih-saat */
  preferredStart?: string;
  source: string;
  createdAt: string;
};

export const messagingRepository = {
  async automations(clinicId: string) {
    const rows = unwrap(
      await supabase.from('message_automations').select('kind, enabled').eq('clinic_id', clinicId),
      'Otomasyonlar yüklenemedi.',
    );
    const map = Object.fromEntries(AUTOMATION_ORDER.map((k) => [k, false])) as Record<
      AutomationKind,
      boolean
    >;
    for (const r of rows) map[r.kind as AutomationKind] = r.enabled;
    return map;
  },

  async setAutomation(clinicId: string, kind: AutomationKind, enabled: boolean) {
    const { error } = await supabase.rpc('set_message_automation', {
      p_clinic: clinicId,
      p_kind: kind,
      p_enabled: enabled,
    });
    if (error) throw new Error(error.message || 'Ayar kaydedilemedi.');
  },

  /** İzni olmayan hasta atlanır; {ad} hastanın adıyla değişir. */
  async queue(
    clinicId: string,
    patientIds: string[],
    channel: Channel,
    kind: string,
    body: string,
  ) {
    const { data, error } = await supabase.rpc('queue_messages', {
      p_clinic: clinicId,
      p_patients: patientIds,
      p_channel: channel,
      p_kind: kind,
      p_body: body,
    });
    if (error) throw new Error(error.message || 'Mesaj kuyruğa alınamadı.');
    const r = data?.[0];
    return { queued: r?.queued ?? 0, skipped: r?.skipped ?? 0 };
  },

  async outbox(clinicId: string, patientId?: string, limit = 50): Promise<OutboxMessage[]> {
    let q = supabase
      .from('message_outbox')
      .select('id, patient_id, channel, kind, body, status, created_at')
      .eq('clinic_id', clinicId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (patientId) q = q.eq('patient_id', patientId);
    const rows = unwrap(await q, 'Mesajlar yüklenemedi.');
    return rows.map((r) => ({
      id: r.id,
      patientId: r.patient_id,
      channel: r.channel as Channel,
      kind: r.kind,
      body: r.body,
      status: r.status as OutboxMessage['status'],
      createdAt: r.created_at,
    }));
  },

  async recallDue(clinicId: string): Promise<RecallPatient[]> {
    const { data, error } = await fetchAll((a, b) =>
      supabase.rpc('recall_due', { p_clinic: clinicId }).range(a, b),
    );
    if (error) throw new Error(error.message || 'Kontrol listesi yüklenemedi.');
    return (data ?? []).map((r) => ({
      patientId: r.patient_id,
      fullName: r.full_name,
      phone: r.phone,
      lastVisit: r.last_visit,
      dueDate: r.due_date,
      smsOk: r.sms_ok,
      whatsappOk: r.whatsapp_ok,
    }));
  },

  async waitlist(clinicId: string): Promise<WaitlistEntry[]> {
    const rows = unwrap(
      await supabase
        .from('waitlist_entries')
        .select(
          'id, patient_id, procedure, preference, created_at, patients(first_name, last_name)',
        )
        .eq('clinic_id', clinicId)
        .is('resolved_at', null)
        .order('created_at'),
      'Bekleme listesi yüklenemedi.',
    );
    return rows.map((r) => ({
      id: r.id,
      patientId: r.patient_id,
      patientName: r.patients ? `${r.patients.first_name} ${r.patients.last_name}` : '—',
      procedure: r.procedure,
      preference: r.preference ?? undefined,
      createdAt: r.created_at,
    }));
  },

  async addToWaitlist(clinicId: string, patientId: string, procedure: string, preference?: string) {
    unwrap(
      await supabase
        .from('waitlist_entries')
        .insert({
          clinic_id: clinicId,
          patient_id: patientId,
          procedure,
          preference: preference || null,
        })
        .select('id')
        .single(),
      'Bekleme listesine eklenemedi.',
    );
  },

  async resolveWaitlist(id: string) {
    unwrap(
      await supabase
        .from('waitlist_entries')
        .update({ resolved_at: new Date().toISOString() })
        .eq('id', id)
        .select('id')
        .single(),
      'Bekleme listesi güncellenemedi.',
    );
  },

  async requests(clinicId: string): Promise<AppointmentRequest[]> {
    const rows = unwrap(
      await supabase
        .from('appointment_requests')
        .select('id, full_name, phone, procedure, preferred_start, source, created_at')
        .eq('clinic_id', clinicId)
        .eq('status', 'bekliyor')
        .order('created_at'),
      'Online talepler yüklenemedi.',
    );
    return rows.map((r) => ({
      id: r.id,
      fullName: r.full_name,
      phone: r.phone,
      procedure: r.procedure ?? undefined,
      preferredStart: r.preferred_start ? toClinicLocal(r.preferred_start) : undefined,
      source: r.source,
      createdAt: r.created_at,
    }));
  },

  /** Onay: önce randevu oluşturulur, sonra talep o randevuya bağlanır. */
  async handleRequest(id: string, approve: boolean, appointmentId: string | null) {
    const { error } = await supabase.rpc('handle_appointment_request', {
      p_request: id,
      p_approve: approve,
      p_appointment: appointmentId as string, // null: reddetme (RPC null kabul eder)
    });
    if (error) throw new Error(error.message || 'Talep güncellenemedi.');
  },
};

export function useAutomations() {
  const { clinic } = useClinicSession();
  const load = useCallback(() => messagingRepository.automations(clinic.id), [clinic.id]);
  return useFocusLoad(
    load,
    Object.fromEntries(AUTOMATION_ORDER.map((k) => [k, false])) as Record<AutomationKind, boolean>,
    'Otomasyonlar yüklenemedi.',
  );
}

export function useRecallDue(enabled = true) {
  const { clinic } = useClinicSession();
  const load = useCallback(
    () => (enabled ? messagingRepository.recallDue(clinic.id) : Promise.resolve([])),
    [clinic.id, enabled],
  );
  return useFocusLoad<RecallPatient[]>(load, [], 'Kontrol listesi yüklenemedi.');
}

export function useWaitlist() {
  const { clinic } = useClinicSession();
  const load = useCallback(() => messagingRepository.waitlist(clinic.id), [clinic.id]);
  return useFocusLoad<WaitlistEntry[]>(load, [], 'Bekleme listesi yüklenemedi.');
}

export function useAppointmentRequests() {
  const { clinic } = useClinicSession();
  const load = useCallback(() => messagingRepository.requests(clinic.id), [clinic.id]);
  return useFocusLoad<AppointmentRequest[]>(load, [], 'Online talepler yüklenemedi.');
}

export function useOutbox(patientId?: string) {
  const { clinic } = useClinicSession();
  const load = useCallback(
    () => messagingRepository.outbox(clinic.id, patientId),
    [clinic.id, patientId],
  );
  return useFocusLoad<OutboxMessage[]>(load, [], 'Mesajlar yüklenemedi.');
}
