/**
 * Klinik görevleri: tipler, veri erişimi (Supabase) ve kancalar.
 *
 * Kural (veritabanında tetikleyiciyle uygulanır):
 *  - Sahip/Yönetici herkese, hekim asistan ve resepsiyona görev verir; diğerleri yalnızca kendine.
 *  - Tamamlayan: görevin atandığı kişi ya da yönetim. Düzenleyen/silen: görevi veren ya da yönetim.
 */

import { useCallback } from 'react';

import { useClinicSession } from '@/features/session/session-context';
import type { Database } from '@/lib/database.types';
import { addDays, formatDayShort, todayKey } from '@/lib/dates';
import { toAppError, unwrap } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';

export type TaskPriority = Database['public']['Enums']['task_priority'];
export type TaskSource = 'elle' | 'kontrol' | 'sistem';

export type Task = {
  id: string;
  title: string;
  dueDate?: string; // gün anahtarı
  priority: TaskPriority;
  done: boolean;
  doneAt?: string;
  doneByName?: string;
  note?: string;
  source: TaskSource;
  assigneeId?: string;
  assigneeName?: string;
  assignedById?: string;
  assignedByName?: string;
  patientId?: string;
  patientName?: string;
  patientPhone?: string;
  createdAt: string;
};

export type Assignee = {
  memberId: string;
  name: string;
  roles: string[];
  /** 1 yönetim, 2 hekim, 3 ekip */
  level: number;
  isMe: boolean;
};

const SELECT = `id, title, due_date, priority, done_at, note, source, created_at,
  assignee_member_id, assigned_by, patient_id,
  assignee:clinic_members!tasks_clinic_id_assignee_member_id_fkey(display_name),
  giver:clinic_members!tasks_clinic_id_assigned_by_fkey(display_name),
  doer:clinic_members!tasks_clinic_id_done_by_member_fkey(display_name),
  patient:patients!tasks_clinic_id_patient_id_fkey(first_name, last_name, phone)`;

type Row = {
  id: string;
  title: string;
  due_date: string | null;
  priority: TaskPriority;
  done_at: string | null;
  note: string | null;
  source: string;
  created_at: string;
  assignee_member_id: string | null;
  assigned_by: string | null;
  patient_id: string | null;
  assignee: { display_name: string } | null;
  giver: { display_name: string } | null;
  doer: { display_name: string } | null;
  patient: { first_name: string; last_name: string; phone: string | null } | null;
};

function mapRow(r: Row): Task {
  return {
    id: r.id,
    title: r.title,
    dueDate: r.due_date ?? undefined,
    priority: r.priority,
    done: r.done_at !== null,
    doneAt: r.done_at ?? undefined,
    doneByName: r.doer?.display_name,
    note: r.note ?? undefined,
    source: (r.source as TaskSource) ?? 'elle',
    assigneeId: r.assignee_member_id ?? undefined,
    assigneeName: r.assignee?.display_name,
    assignedById: r.assigned_by ?? undefined,
    assignedByName: r.giver?.display_name,
    patientId: r.patient_id ?? undefined,
    patientName: r.patient ? `${r.patient.first_name} ${r.patient.last_name}` : undefined,
    patientPhone: r.patient?.phone ?? undefined,
    createdAt: r.created_at,
  };
}

export type NewTaskInput = {
  title: string;
  dueDate?: string;
  priority: TaskPriority;
  assigneeId?: string;
  patientId?: string;
  note?: string;
};

export const taskRepository = {
  async list(clinicId: string, opts: { patientId?: string } = {}): Promise<Task[]> {
    let q = supabase.from('tasks').select(SELECT).eq('clinic_id', clinicId);
    if (opts.patientId) q = q.eq('patient_id', opts.patientId);
    const rows = unwrap(
      await q
        .order('done_at', { ascending: false, nullsFirst: true })
        .order('due_date', { ascending: true, nullsFirst: false })
        .order('created_at')
        .limit(400),
      'Görevler yüklenemedi.',
    );
    return (rows as unknown as Row[]).map(mapRow);
  },

  async setDone(id: string, done: boolean) {
    unwrap(
      await supabase
        .from('tasks')
        .update({ done_at: done ? new Date().toISOString() : null })
        .eq('id', id)
        .select('id')
        .single(),
      'Görev güncellenemedi.',
    );
  },

  async create(clinicId: string, input: NewTaskInput) {
    unwrap(
      await supabase
        .from('tasks')
        .insert({
          clinic_id: clinicId,
          title: input.title,
          due_date: input.dueDate ?? null,
          priority: input.priority,
          assignee_member_id: input.assigneeId ?? null,
          patient_id: input.patientId ?? null,
          note: input.note?.trim() || null,
        })
        .select('id')
        .single(),
      'Görev eklenemedi.',
    );
  },

  async remove(id: string) {
    const { error } = await supabase.from('tasks').delete().eq('id', id);
    if (error) throw toAppError(error, 'Görev silinemedi.');
  },

  async assignees(clinicId: string): Promise<Assignee[]> {
    const { data, error } = await supabase.rpc('task_assignees', { p_clinic: clinicId });
    if (error) throw toAppError(error, 'Kişiler yüklenemedi.');
    return (data ?? []).map((r) => ({
      memberId: r.member_id,
      name: r.display_name,
      roles: r.roles ?? [],
      level: r.level,
      isMe: r.is_me,
    }));
  },
};

export function useTasks() {
  const { clinic } = useClinicSession();
  const load = useCallback(() => taskRepository.list(clinic.id), [clinic.id]);
  return useFocusLoad<Task[]>(load, [], 'Görevler yüklenemedi.');
}

export function usePatientTasks(patientId: string) {
  const { clinic, can } = useClinicSession();
  const enabled = can('gorev.oku');
  const load = useCallback(
    () => (enabled ? taskRepository.list(clinic.id, { patientId }) : Promise.resolve([])),
    [clinic.id, patientId, enabled],
  );
  return useFocusLoad<Task[]>(load, [], 'Görevler yüklenemedi.');
}

export function useAssignees() {
  const { clinic, can } = useClinicSession();
  const enabled = can('gorev.yaz');
  const load = useCallback(
    () => (enabled ? taskRepository.assignees(clinic.id) : Promise.resolve([])),
    [clinic.id, enabled],
  );
  return useFocusLoad<Assignee[]>(load, [], 'Kişiler yüklenemedi.');
}

/** "Bugün", "Yarın", "Gecikti · Pzt 9 Kas", "Per 12 Kas" */
export function dueLabel(dueDate?: string) {
  if (!dueDate) return 'Tarihsiz';
  const today = todayKey();
  if (dueDate === today) return 'Bugün';
  if (dueDate === addDays(today, 1)) return 'Yarın';
  if (dueDate < today) return `Gecikti · ${formatDayShort(dueDate)}`;
  return formatDayShort(dueDate);
}

export type TaskGroup = 'gecikti' | 'bugun' | 'yakin' | 'tarihsiz';

export function taskGroup(t: Task, today = todayKey()): TaskGroup {
  if (!t.dueDate) return 'tarihsiz';
  if (t.dueDate < today) return 'gecikti';
  if (t.dueDate === today) return 'bugun';
  return 'yakin';
}

export const roleLabels: Record<string, string> = {
  sahip: 'Sahip',
  yonetici: 'Yönetici',
  hekim: 'Hekim',
  resepsiyonist: 'Resepsiyon',
  asistan: 'Asistan',
  muhasebe: 'Muhasebe',
  ekran: 'Ekran',
};
