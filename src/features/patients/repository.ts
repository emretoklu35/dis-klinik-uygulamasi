/**
 * Hasta veri erişim katmanı (Supabase).
 * Ekranlar yalnızca bu dosyadaki `patientRepository` üzerinden veri okur/yazar.
 * Hangi satırın görüneceğine veritabanındaki RLS kuralları karar verir.
 */

import type { Database, Json } from '@/lib/database.types';
import { toClinicLocal } from '@/lib/dates';
import { toAppError, unwrap, unwrapMaybe } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';

import type {
  NewPatientInput,
  Patient,
  PatientMedical,
  PatientPrefs,
  PatientSummary,
  TreatmentInput,
  PlanApproval,
  Signature,
  TreatmentPlan,
} from './types';
import { fullName, normalizeForSearch } from './utils';
import { fetchAll } from '@/lib/fetch-all';

export interface PatientRepository {
  list(clinicId: string, query?: string): Promise<PatientSummary[]>;
  /** canSeeMedical: sağlık ayrıntısı/tedavi yetkisi (yoksa bu alanlar null döner). */
  get(
    clinicId: string,
    id: string,
    access: { medical: boolean; treatments: boolean; clinicalNotes: boolean },
  ): Promise<Patient | null>;
  create(clinicId: string, input: NewPatientInput): Promise<string>;
  /** Sağlık bilgisini kaydeder (yoksa ekler). Yalnızca hekim; RLS ayrıca denetler. */
  saveMedical(clinicId: string, patientId: string, medical: PatientMedical): Promise<void>;
  saveClinicalNote(clinicId: string, patientId: string, note: string): Promise<void>;
  approveMedical(patientId: string): Promise<void>;
  /** İletişim izinleri / KVKK / kontrol süresi / kaynak (hasta.temel.yaz; RLS denetler). */
  updateContactPrefs(id: string, prefs: Partial<PatientPrefs>): Promise<void>;
  /** Bakiyesi (ücret − ödeme) olan hastalar: hasta kimliği → kalan (kuruş). Yalnızca odeme.oku. */
  balances(clinicId: string): Promise<Record<string, number>>;
  /** Tedavi kaydı ekler. doctorMemberId aktif hekim olmalı (veritabanı denetler). */
  addTreatment(
    clinicId: string,
    patientId: string,
    doctorMemberId: string,
    input: TreatmentInput,
  ): Promise<void>;
  updateTreatment(id: string, input: TreatmentInput): Promise<void>;
  /** Yalnızca ücreti ve bağlı fiyat kalemini yazar (fiyat listesinden doldurma) */
  setTreatmentPrice(
    id: string,
    amount: number,
    priceItemId: string,
    source?: { institutionId?: string; tdbCode?: string },
  ): Promise<void>;
  listPlans(patientId: string): Promise<TreatmentPlan[]>;
  /** Yeni plan; hastanın uygulanan planı yoksa bu plan uygulanır. Kimliğini döner. */
  createPlan(
    clinicId: string,
    patientId: string,
    doctorMemberId: string,
    title: string,
    activate: boolean,
  ): Promise<string>;
  renamePlan(id: string, title: string): Promise<void>;
  setActivePlan(id: string): Promise<void>;
  copyPlan(id: string, title: string): Promise<string>;
  deletePlan(id: string): Promise<void>;
  /** Henüz başlanmamış işlemi (kilitsiz plandan) çıkarır; bağlı kaydı olan işlem çıkarılamaz */
  removePlannedTreatment(id: string): Promise<void>;
  /** Hasta onayı: plan kilitlenir (fiyatlar ve işlemler değişmez) */
  lockPlan(id: string): Promise<void>;
  /** Yalnızca plan.kilit.ac yetkisi (klinik sahibi) */
  unlockPlan(id: string): Promise<void>;
  /**
   * İndirim: yüzde (0–100) ya da tutar (kuruş). ids boşsa planın tamamlanmamış ücretli tüm
   * işlemleri. Sınırı veritabanı denetler. 0 indirimi kaldırır.
   */
  applyDiscount(
    planId: string,
    treatmentIds: string[] | null,
    mode: 'yuzde' | 'tutar',
    value: number,
  ): Promise<void>;
  /** Planın imzalı onayları, en yenisi önce */
  listApprovals(planId: string): Promise<PlanApproval[]>;
  /** Hastanın imzası; plan kilitlenir. Onay kimliğini döner. */
  signPlan(planId: string, signature: Signature): Promise<string>;
}

const nn = <T>(v: T | null | undefined) => v ?? undefined;

class SupabasePatientRepository implements PatientRepository {
  async list(clinicId: string, query = '') {
    // Kliniğin tüm hastaları (1.000'lik sayfalarla) ve hasta başına son / sıradaki ziyaret
    // (sunucuda özetlenir; tüm randevular indirilmez)
    const [patients, visits] = await Promise.all([
      fetchAll((a, b) =>
        supabase
          .from('patients')
          .select(
            'id, first_name, last_name, phone, has_allergy_alert, birth_date, created_at, sms_ok, whatsapp_ok, kvkk_signed_at',
          )
          .eq('clinic_id', clinicId)
          .is('archived_at', null)
          .order('id')
          .range(a, b),
      ),
      fetchAll((a, b) => supabase.rpc('patient_visit_dates', { p_clinic: clinicId }).range(a, b)),
    ]);

    const rows = unwrap(patients, 'Hastalar yüklenemedi.');
    const next = new Map<string, string>();
    const last = new Map<string, string>();
    for (const v of unwrap(visits, 'Randevular yüklenemedi.')) {
      if (v.next_at) next.set(v.patient_id, toClinicLocal(v.next_at));
      if (v.last_at) last.set(v.patient_id, toClinicLocal(v.last_at).slice(0, 10));
    }

    // Türkçe harflerde doğru eşleşme için arama uygulamada yapılır (yük testinde 5.000 hasta
    // listesi 1 sn altında geldi; çok daha büyük kliniklerde sunucu tarafı arama gerekir).
    const q = normalizeForSearch(query);
    const digits = query.replace(/\D/g, '');
    return rows
      .map((p): PatientSummary => ({
        id: p.id,
        firstName: p.first_name,
        lastName: p.last_name,
        phone: p.phone,
        kvkkMissing: !p.kvkk_signed_at,
        hasAllergyAlert: p.has_allergy_alert,
        birthDate: nn(p.birth_date),
        createdAt: p.created_at,
        smsOk: p.sms_ok,
        whatsappOk: p.whatsapp_ok,
        lastVisit: last.get(p.id),
        nextAppointment: next.get(p.id),
      }))
      .filter((p) => {
        if (!q) return true;
        if (normalizeForSearch(fullName(p)).includes(q)) return true;
        return digits.length >= 3 && p.phone.replace(/\D/g, '').includes(digits);
      })
      .sort((a, b) => fullName(a).localeCompare(fullName(b), 'tr'));
  }

  async get(
    clinicId: string,
    id: string,
    access: { medical: boolean; treatments: boolean; clinicalNotes: boolean },
  ) {
    const p = unwrapMaybe(
      await supabase
        .from('patients')
        .select(
          'id, first_name, last_name, phone, email, birth_date, gender, admin_note, has_allergy_alert, created_at, sms_ok, whatsapp_ok, call_ok, kvkk_signed_at, recall_months, referral_source, institution_id, policy_no, policy_ends_on',
        )
        .eq('clinic_id', clinicId)
        .eq('id', id)
        .maybeSingle(),
      'Hasta yüklenemedi.',
    );
    if (!p) return null;

    let medical: Patient['medical'] = null;
    let treatments: Patient['treatments'] = null;
    {
      const [m, t, n] = await Promise.all([
        access.medical
          ? supabase
              .from('patient_medical')
              .select(
                'allergies, conditions, anamnesis, status, entered_at, approved_at, enterer:clinic_members!patient_medical_clinic_id_entered_by_fkey(display_name), approver:clinic_members!patient_medical_clinic_id_approved_by_fkey(display_name)',
              )
              .eq('patient_id', id)
              .maybeSingle()
          : null,
        access.treatments
          ? supabase
              .from('treatments')
              .select(
                'id, performed_on, procedure, kind, tooth, status, note, plan_id, amount, list_amount, price_item_id, institution_id, tdb_code, doctor_member_id, clinic_members(display_name)',
              )
              .eq('patient_id', id)
              .order('performed_on', { ascending: false })
          : null,
        access.clinicalNotes
          ? supabase.from('patient_medical_notes').select('note').eq('patient_id', id).maybeSingle()
          : null,
      ]);
      if (m) {
        const med = unwrapMaybe(m, 'Sağlık bilgisi yüklenemedi.');
        const note = n ? unwrapMaybe(n, 'Klinik not yüklenemedi.') : null;
        medical = {
          allergies: med?.allergies ?? [],
          conditions: med?.conditions ?? [],
          anamnesis: (med?.anamnesis as PatientMedical['anamnesis']) ?? {},
          status: (med?.status as PatientMedical['status']) ?? 'onayli',
          enteredByName: (med?.enterer as { display_name: string } | null)?.display_name,
          enteredAt: nn(med?.entered_at),
          approvedByName: (med?.approver as { display_name: string } | null)?.display_name,
          approvedAt: nn(med?.approved_at),
          clinicalNotes: nn(note?.note),
        };
      }
      if (t)
        treatments = unwrap(t, 'Tedaviler yüklenemedi.').map((r) => ({
          id: r.id,
          date: r.performed_on,
          procedure: r.procedure,
          kind: r.kind,
          tooth: nn(r.tooth),
          doctorMemberId: r.doctor_member_id,
          doctorName: r.clinic_members?.display_name ?? '—',
          status: r.status,
          note: nn(r.note),
          planId: r.plan_id,
          amount: nn(r.amount),
          listAmount: nn(r.list_amount),
          priceItemId: nn(r.price_item_id),
          institutionId: nn(r.institution_id),
          tdbCode: nn(r.tdb_code),
        }));
    }

    return {
      id: p.id,
      firstName: p.first_name,
      lastName: p.last_name,
      phone: p.phone,
      email: nn(p.email),
      birthDate: nn(p.birth_date),
      gender: p.gender,
      adminNote: nn(p.admin_note),
      hasAllergyAlert: p.has_allergy_alert,
      createdAt: p.created_at,
      prefs: {
        smsOk: p.sms_ok,
        whatsappOk: p.whatsapp_ok,
        callOk: p.call_ok,
        kvkkSignedAt: nn(p.kvkk_signed_at),
        recallMonths: p.recall_months,
        referralSource: nn(p.referral_source),
      },
      institution: {
        id: nn(p.institution_id),
        policyNo: nn(p.policy_no),
        policyEndsOn: nn(p.policy_ends_on),
      },
      medical,
      treatments,
    };
  }

  async create(clinicId: string, input: NewPatientInput) {
    const created = unwrap(
      await supabase
        .from('patients')
        .insert({
          clinic_id: clinicId,
          first_name: input.firstName,
          last_name: input.lastName,
          phone: input.phone,
          email: input.email ?? null,
          birth_date: input.birthDate ?? null,
          gender: input.gender,
          admin_note: input.adminNote ?? null,
        })
        .select('id')
        .single(),
      'Hasta kaydedilemedi.',
    );

    const m = input.medical;
    if (
      m &&
      (m.allergies.length ||
        m.conditions.length ||
        m.clinicalNotes ||
        Object.keys(m.anamnesis ?? {}).length)
    ) {
      // Sağlık bilgisi ayrı tabloda. Bu adım başarısız olursa hasta kaydı yine de oluşmuştur.
      // (İleride iki adım tek veritabanı işlemine alınacak.)
      if (m.allergies.length || m.conditions.length || Object.keys(m.anamnesis ?? {}).length) {
        unwrap(
          await supabase.from('patient_medical').insert({
            patient_id: created.id,
            clinic_id: clinicId,
            allergies: m.allergies,
            conditions: m.conditions,
            anamnesis: (m.anamnesis ?? {}) as NonNullable<Json>,
          }),
          'Hasta kaydedildi ama sağlık bilgisi kaydedilemedi.',
        );
      }
      if (m.clinicalNotes) await this.saveClinicalNote(clinicId, created.id, m.clinicalNotes);
    }
    return created.id;
  }

  async saveMedical(clinicId: string, patientId: string, medical: PatientMedical) {
    const values = {
      allergies: medical.allergies,
      conditions: medical.conditions,
      anamnesis: (medical.anamnesis ?? {}) as NonNullable<Json>,
    };
    const existing = unwrapMaybe(
      await supabase
        .from('patient_medical')
        .select('patient_id')
        .eq('patient_id', patientId)
        .maybeSingle(),
      'Sağlık bilgisi yüklenemedi.',
    );
    if (existing) {
      unwrap(
        await supabase
          .from('patient_medical')
          .update(values)
          .eq('patient_id', patientId)
          .select('patient_id')
          .single(),
        'Sağlık bilgisi kaydedilemedi.',
      );
    } else {
      unwrap(
        await supabase
          .from('patient_medical')
          .insert({ patient_id: patientId, clinic_id: clinicId, ...values })
          .select('patient_id')
          .single(),
        'Sağlık bilgisi kaydedilemedi.',
      );
    }
  }

  /** Klinik not (yalnızca hekim). Boşsa silinir. */
  async saveClinicalNote(clinicId: string, patientId: string, note: string) {
    const text = note.trim();
    if (!text) {
      const { error } = await supabase
        .from('patient_medical_notes')
        .delete()
        .eq('patient_id', patientId);
      if (error) throw toAppError(error, 'Klinik not silinemedi.');
      return;
    }
    const existing = unwrapMaybe(
      await supabase
        .from('patient_medical_notes')
        .select('patient_id')
        .eq('patient_id', patientId)
        .maybeSingle(),
      'Klinik not yüklenemedi.',
    );
    if (existing) {
      unwrap(
        await supabase
          .from('patient_medical_notes')
          .update({ note: text })
          .eq('patient_id', patientId)
          .select('patient_id')
          .single(),
        'Klinik not kaydedilemedi.',
      );
    } else {
      unwrap(
        await supabase
          .from('patient_medical_notes')
          .insert({ patient_id: patientId, clinic_id: clinicId, note: text })
          .select('patient_id')
          .single(),
        'Klinik not kaydedilemedi.',
      );
    }
  }

  /** Hekim onayı: kayıt onaylanır, "Anamnezi doğrula" görevi kapanır */
  async approveMedical(patientId: string) {
    const { error } = await supabase.rpc('approve_medical', { p_patient: patientId });
    if (error) throw toAppError(error, 'Onaylanamadı.');
  }

  async updateContactPrefs(id: string, prefs: Partial<PatientPrefs>) {
    const values: Database['public']['Tables']['patients']['Update'] = {};
    if (prefs.smsOk !== undefined) values.sms_ok = prefs.smsOk;
    if (prefs.whatsappOk !== undefined) values.whatsapp_ok = prefs.whatsappOk;
    if (prefs.callOk !== undefined) values.call_ok = prefs.callOk;
    if (prefs.recallMonths !== undefined) values.recall_months = prefs.recallMonths;
    if ('referralSource' in prefs) values.referral_source = prefs.referralSource?.trim() || null;
    unwrap(
      await supabase.from('patients').update(values).eq('id', id).select('id').single(),
      'Hasta bilgisi güncellenemedi.',
    );
  }

  async balances(clinicId: string) {
    // Yalnızca borcu olan hastalar, sunucuda hesaplanır
    const rows = unwrap(
      await fetchAll((a, b) => supabase.rpc('patient_debts', { p_clinic: clinicId }).range(a, b)),
      'Bakiyeler yüklenemedi.',
    );
    const out: Record<string, number> = {};
    for (const r of rows) out[r.patient_id] = r.remaining;
    return out;
  }

  async addTreatment(
    clinicId: string,
    patientId: string,
    doctorMemberId: string,
    input: TreatmentInput,
  ) {
    unwrap(
      await supabase
        .from('treatments')
        .insert({
          clinic_id: clinicId,
          patient_id: patientId,
          doctor_member_id: doctorMemberId,
          performed_on: input.date,
          procedure: input.procedure,
          kind: input.kind,
          tooth: input.tooth ?? null,
          status: input.status,
          note: input.note ?? null,
          // Boşsa gönderilmez; veritabanı uygulanan plana bağlar (tetikleyici).
          plan_id: input.planId as string,
          amount: input.amount ?? null,
          price_item_id: input.priceItemId ?? null,
          institution_id: input.institutionId ?? null,
          tdb_code: input.tdbCode ?? null,
        })
        .select('id')
        .single(),
      'Tedavi kaydedilemedi.',
    );
  }

  async setTreatmentPrice(
    id: string,
    amount: number,
    priceItemId: string,
    source: { institutionId?: string; tdbCode?: string } = {},
  ) {
    unwrap(
      await supabase
        .from('treatments')
        .update({
          amount,
          price_item_id: priceItemId,
          institution_id: source.institutionId ?? null,
          tdb_code: source.tdbCode ?? null,
        })
        .eq('id', id)
        .select('id')
        .single(),
      'Ücret kaydedilemedi.',
    );
  }

  async updateTreatment(id: string, input: TreatmentInput) {
    unwrap(
      await supabase
        .from('treatments')
        .update({
          performed_on: input.date,
          procedure: input.procedure,
          kind: input.kind,
          tooth: input.tooth ?? null,
          status: input.status,
          note: input.note ?? null,
          amount: input.amount ?? null,
          price_item_id: input.priceItemId ?? null,
          institution_id: input.institutionId ?? null,
          tdb_code: input.tdbCode ?? null,
        })
        .eq('id', id)
        .select('id')
        .single(),
      'Tedavi güncellenemedi.',
    );
  }

  async listPlans(patientId: string) {
    const rows = unwrap(
      await supabase
        .from('treatment_plans')
        .select(
          'id, title, is_active, created_at, locked_at, locked_by_name, clinic_members(display_name)',
        )
        .eq('patient_id', patientId)
        .order('created_at', { ascending: true }),
      'Tedavi planları yüklenemedi.',
    );
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      isActive: r.is_active,
      createdAt: r.created_at,
      doctorName: r.clinic_members?.display_name ?? '—',
      lockedAt: nn(r.locked_at),
      lockedByName: nn(r.locked_by_name),
    }));
  }

  async createPlan(
    clinicId: string,
    patientId: string,
    doctorMemberId: string,
    title: string,
    activate: boolean,
  ) {
    const row = unwrap(
      await supabase
        .from('treatment_plans')
        .insert({
          clinic_id: clinicId,
          patient_id: patientId,
          doctor_member_id: doctorMemberId,
          title: title.trim(),
          is_active: activate,
        })
        .select('id')
        .single(),
      'Tedavi planı oluşturulamadı.',
    );
    return row.id;
  }

  async renamePlan(id: string, title: string) {
    unwrap(
      await supabase
        .from('treatment_plans')
        .update({ title: title.trim() })
        .eq('id', id)
        .select('id')
        .single(),
      'Plan adı değiştirilemedi.',
    );
  }

  async setActivePlan(id: string) {
    const { error } = await supabase.rpc('set_active_treatment_plan', { p_plan: id });
    if (error) throw new Error(error.message || 'Plan uygulanamadı.');
  }

  async copyPlan(id: string, title: string) {
    const { data, error } = await supabase.rpc('copy_treatment_plan', {
      p_plan: id,
      p_title: title.trim(),
    });
    if (error || !data) throw new Error(error?.message || 'Plan kopyalanamadı.');
    return data;
  }

  async deletePlan(id: string) {
    const { error } = await supabase.rpc('delete_treatment_plan', { p_plan: id });
    if (error) throw new Error(error.message || 'Plan silinemedi.');
  }

  async removePlannedTreatment(id: string) {
    const { error } = await supabase.rpc('remove_planned_treatment', { p_treatment: id });
    if (error) throw new Error(error.message || 'İşlem plandan çıkarılamadı.');
  }

  async lockPlan(id: string) {
    const { error } = await supabase.rpc('lock_treatment_plan', { p_plan: id });
    if (error) throw new Error(error.message || 'Plan kilitlenemedi.');
  }

  async applyDiscount(
    planId: string,
    treatmentIds: string[] | null,
    mode: 'yuzde' | 'tutar',
    value: number,
  ) {
    const { error } = await supabase.rpc('apply_plan_discount', {
      p_plan: planId,
      p_treatments: treatmentIds as string[],
      p_mode: mode,
      p_value: value,
    });
    if (error) throw new Error(error.message || 'İndirim uygulanamadı.');
  }

  async listApprovals(planId: string) {
    const rows = unwrap(
      await supabase
        .from('treatment_plan_approvals')
        .select('id, plan_id, signature, items, total, signed_at, recorded_by_name')
        .eq('plan_id', planId)
        .order('signed_at', { ascending: false }),
      'Plan onayları yüklenemedi.',
    );
    return rows.map((r) => ({
      id: r.id,
      planId: r.plan_id,
      signature: r.signature as Signature,
      items: r.items as PlanApproval['items'],
      total: r.total,
      signedAt: r.signed_at,
      recordedByName: nn(r.recorded_by_name),
    }));
  }

  async signPlan(planId: string, signature: Signature) {
    const { data, error } = await supabase.rpc('sign_treatment_plan', {
      p_plan: planId,
      p_signature: signature,
    });
    if (error || !data) throw new Error(error?.message || 'İmza kaydedilemedi.');
    return data;
  }

  async unlockPlan(id: string) {
    const { error } = await supabase.rpc('unlock_treatment_plan', { p_plan: id });
    if (error) throw new Error(error.message || 'Plan kilidi açılamadı.');
  }
}

export const patientRepository: PatientRepository = new SupabasePatientRepository();
