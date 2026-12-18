/**
 * Laboratuvar iş takibi: ölçü / prova / bitmiş iş hangi laboratuvarda, ne zaman dönecek.
 * Durumlar: labda → provada → labda … → hazir → takildi (her aşamada gerekçeyle iptal).
 * Tutar yok; laboratuvar faturası ayrı (Raporlar › Laboratuvar).
 */

import { useCallback } from 'react';

import { useClinicSession } from '@/features/session/session-context';
import { toClinicLocal, todayKey } from '@/lib/dates';
import { toAppError } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';
import { fetchAll } from '@/lib/fetch-all';

export type LabJobStatus = 'labda' | 'provada' | 'hazir' | 'takildi' | 'iptal';

export const labStatusInfo: Record<
  LabJobStatus,
  { label: string; tone: 'primary' | 'warning' | 'success' | 'muted' | 'danger' }
> = {
  labda: { label: 'Laboratuvarda', tone: 'primary' },
  provada: { label: 'Provada', tone: 'warning' },
  hazir: { label: 'Geldi · takılacak', tone: 'success' },
  takildi: { label: 'Takıldı', tone: 'muted' },
  iptal: { label: 'İptal', tone: 'danger' },
};

/** Bir durumdan gidilebilecek durumlar ve düğme adları */
export const labNextSteps: Record<
  LabJobStatus,
  { to: LabJobStatus; label: string; needsDue?: boolean }[]
> = {
  labda: [
    { to: 'provada', label: 'Prova geldi' },
    { to: 'hazir', label: 'Bitmiş iş geldi' },
  ],
  provada: [{ to: 'labda', label: 'Provadan sonra geri gönderildi', needsDue: true }],
  hazir: [
    { to: 'takildi', label: 'Hastaya takıldı' },
    { to: 'labda', label: 'Düzeltmeye geri gönderildi', needsDue: true },
  ],
  takildi: [],
  iptal: [],
};

export type LabJob = {
  id: string;
  patientId: string;
  patientName: string;
  treatmentId?: string;
  labId: string;
  labName: string;
  doctorId?: string;
  doctorName?: string;
  work: string;
  tooth?: string;
  shade?: string;
  status: LabJobStatus;
  sentOn: string;
  dueOn?: string;
  note?: string;
  updatedAt: string;
  /** Hastanın sıradaki randevusu (klinik yerel tarih-saat) */
  nextStart?: string;
};

/** Gecikmiş: laboratuvarda ve dönüş günü geçmiş */
export const isLate = (j: LabJob, today = todayKey()) =>
  j.status === 'labda' && !!j.dueOn && j.dueOn < today;

/** Randevu, iş dönmeden önce: hasta gelir ama iş hazır olmaz */
export const appointmentBeforeReturn = (j: LabJob) =>
  j.status === 'labda' && !!j.dueOn && !!j.nextStart && j.nextStart.slice(0, 10) < j.dueOn;

export const isOpen = (j: LabJob) => j.status !== 'takildi' && j.status !== 'iptal';

async function list(clinicId: string, patientId?: string): Promise<LabJob[]> {
  const { data, error } = await fetchAll((a, b) =>
    supabase
      .rpc('lab_job_list', {
        p_clinic: clinicId,
        p_patient: patientId,
      })
      .range(a, b),
  );
  if (error) throw toAppError(error, 'Laboratuvar işleri yüklenemedi.');
  return (data ?? []).map((r) => ({
    id: r.id,
    patientId: r.patient_id,
    patientName: r.patient_name,
    treatmentId: r.treatment_id ?? undefined,
    labId: r.lab_id,
    labName: r.lab_name,
    doctorId: r.doctor_member_id ?? undefined,
    doctorName: r.doctor_name ?? undefined,
    work: r.work,
    tooth: r.tooth ?? undefined,
    shade: r.shade ?? undefined,
    status: r.status as LabJobStatus,
    sentOn: r.sent_on,
    dueOn: r.due_on ?? undefined,
    note: r.note ?? undefined,
    updatedAt: r.updated_at,
    nextStart: r.next_start ? toClinicLocal(r.next_start) : undefined,
  }));
}

export type NewLabJob = {
  patientId: string;
  treatmentId?: string;
  labId?: string;
  labName?: string;
  work: string;
  tooth?: string;
  shade?: string;
  doctorId?: string;
  sentOn: string;
  dueOn?: string;
  note?: string;
};

export const labJobRepository = {
  list,

  async labs(clinicId: string) {
    const { data, error } = await supabase
      .from('labs')
      .select('id, name')
      .eq('clinic_id', clinicId)
      .eq('active', true)
      .order('name');
    if (error) throw toAppError(error, 'Laboratuvarlar yüklenemedi.');
    return data ?? [];
  },

  async create(clinicId: string, j: NewLabJob) {
    const { data, error } = await supabase.rpc('create_lab_job', {
      p_clinic: clinicId,
      p_patient: j.patientId,
      p_treatment: (j.treatmentId ?? null) as string,
      p_lab: (j.labId ?? null) as string,
      p_lab_name: (j.labName ?? null) as string,
      p_work: j.work,
      p_tooth: (j.tooth ?? null) as string,
      p_shade: (j.shade ?? null) as string,
      p_doctor: (j.doctorId ?? null) as string,
      p_sent_on: j.sentOn,
      p_due_on: (j.dueOn ?? null) as string,
      p_note: (j.note ?? null) as string,
    });
    if (error) throw toAppError(error, 'İş kaydedilemedi.');
    return data;
  },

  async setStatus(jobId: string, status: LabJobStatus, dueOn?: string, note?: string) {
    const { error } = await supabase.rpc('set_lab_job_status', {
      p_job: jobId,
      p_status: status,
      p_due_on: (dueOn ?? null) as string,
      p_note: (note ?? null) as string,
    });
    if (error) throw toAppError(error, 'Durum güncellenemedi.');
  },

  async history(jobId: string) {
    const { data, error } = await supabase
      .from('lab_job_events')
      .select(
        'id, status, due_on, note, at, by:clinic_members!lab_job_events_clinic_id_by_member_fkey(display_name)',
      )
      .eq('job_id', jobId)
      .order('at');
    if (error) throw toAppError(error, 'Geçmiş yüklenemedi.');
    return (data ?? []).map((e) => ({
      id: e.id,
      status: e.status as LabJobStatus,
      dueOn: e.due_on ?? undefined,
      note: e.note ?? undefined,
      at: e.at,
      by: (e.by as { display_name: string } | null)?.display_name,
    }));
  },
};

/** Açık işler (hastaId verilirse o hastanın tüm işleri) */
export function useLabJobs(patientId?: string) {
  const { clinic, can } = useClinicSession();
  const enabled = can('lab.takip');
  const load = useCallback(
    () => (enabled ? list(clinic.id, patientId) : Promise.resolve([] as LabJob[])),
    [clinic.id, patientId, enabled],
  );
  return useFocusLoad<LabJob[]>(load, [], 'Laboratuvar işleri yüklenemedi.');
}
