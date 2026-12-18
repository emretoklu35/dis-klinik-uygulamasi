/**
 * Hasta modülünün uygulama içi tipleri. Veritabanı satırlarından repository.ts'de dönüştürülür.
 *
 * Yetki modeli:
 *  - Temel bilgi + alerji İŞARETİ: tüm klinik personeli
 *  - Sağlık ayrıntısı (alerji adları, kronik hastalık, klinik not) ve tedaviler: yalnızca hekim
 * Yetkisi olmayan kullanıcı için `medical` ve `treatments` alanları `null` gelir
 * ("kayıt yok" anlamına gelen boş diziden farklıdır).
 */

import type { Database } from '@/lib/database.types';

type Enums = Database['public']['Enums'];

export type Gender = Enums['gender'];
export type TreatmentStatus = Enums['treatment_status'];
export type TreatmentKind = Enums['treatment_kind'];

export type Treatment = {
  id: string;
  date: string; // gün anahtarı
  procedure: string;
  /** Diş şeması rengi bu türden okunur */
  kind: TreatmentKind;
  tooth?: string;
  doctorMemberId: string;
  doctorName: string;
  status: TreatmentStatus;
  note?: string;
  /** Ait olduğu tedavi planı */
  planId: string;
  /** Plandaki ücret (kuruş); tamamlanınca hastanın borcuna eklenir */
  amount?: number;
  /** İndirimden önceki liste fiyatı (amount'tan büyükse indirim var) */
  listAmount?: number;
  priceItemId?: string;
  /** Ücret bir anlaşmalı kurumun fiyatıysa o kurum */
  institutionId?: string;
  /** Ücretin dayandığı TDB kodu (ör. "2-4"); proformada gösterilir */
  tdbCode?: string;
};

/** Hastanın tedavi planı. Aynı anda yalnızca biri uygulanır. */
export type TreatmentPlan = {
  id: string;
  title: string;
  doctorName: string;
  isActive: boolean;
  createdAt: string;
  /** Kilitliyse: hasta onayladı, fiyatlar ve işlemler değişmez */
  lockedAt?: string;
  lockedByName?: string;
};

/** Elle atılan imza: SVG yol verisi ve çizildiği alanın boyutu */
export type Signature = { w: number; h: number; d: string };

/** Hastanın proformayı imzaladığı an ve o anda onayladığı içerik */
export type PlanApproval = {
  id: string;
  planId: string;
  signature: Signature;
  items: { procedure: string; tooth?: string | null; status: string; amount?: number | null }[];
  total: number;
  signedAt: string;
  recordedByName?: string;
};

/** Tedavi ekleme/düzenleme girdisi (yalnızca hekim). */
export type TreatmentInput = {
  date: string; // gün anahtarı
  procedure: string;
  kind: TreatmentKind;
  tooth?: string;
  status: TreatmentStatus;
  note?: string;
  /** Boşsa uygulanan plana girer */
  planId?: string;
  amount?: number;
  priceItemId?: string;
  institutionId?: string;
  tdbCode?: string;
};

export type PatientMedical = {
  allergies: string[];
  conditions: string[];
  /** Anamnez yanıtları (evet/hayır ve metin alanları) */
  anamnesis?: Record<string, boolean | string | undefined>;
  /** Hekim dışında biri girdiyse hekim onayı bekler */
  status?: 'onayli' | 'onay_bekliyor';
  enteredByName?: string;
  enteredAt?: string;
  approvedByName?: string;
  approvedAt?: string;
  /** Yalnızca hekim (klinik not ayrı tabloda) */
  clinicalNotes?: string;
};

export type Patient = {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  email?: string;
  birthDate?: string; // gün anahtarı
  gender: Gender;
  /** İdari not (ör. "veli ile geliyor"). Herkes görür. */
  adminNote?: string;
  /** Alerji kaydı var mı? (Sağlık bilgisi yetkisi olmayanlar için tek işaret.) */
  hasAllergyAlert: boolean;
  createdAt: string;
  /** İletişim izinleri, KVKK, kontrol süresi ve kaynak */
  prefs: PatientPrefs;
  /** Yetki yoksa null. */
  medical: PatientMedical | null;
  /** Yetki yoksa null. */
  treatments: Treatment[] | null;
  /** Anlaşmalı kurum (yoksa id boş): tedavi fiyatı bu kuruma göre gelir */
  institution: PatientInstitution;
};

export type PatientInstitution = {
  id?: string;
  policyNo?: string;
  /** Poliçe / kart geçerlilik sonu (YYYY-AA-GG) */
  policyEndsOn?: string;
};

/** İletişim izinleri ve form bilgileri (hasta.temel.yaz ile düzenlenir). */
export type PatientPrefs = {
  smsOk: boolean;
  whatsappOk: boolean;
  callOk: boolean;
  /** KVKK onamının imzalandığı an (ISO); imzalanmadıysa undefined */
  kvkkSignedAt?: string;
  /** Kontrol çağrısı aralığı (ay); 0 = kapalı */
  recallMonths: number;
  /** Hastanın kliniği nereden duyduğu */
  referralSource?: string;
};

export type NewPatientInput = {
  firstName: string;
  lastName: string;
  phone: string;
  email?: string;
  birthDate?: string;
  gender: Gender;
  adminNote?: string;
  /** Sağlık bilgisi girme yetkisi olanlar gönderir. */
  medical?: PatientMedical;
};

/** Listede gösterilen özet. */
export type PatientSummary = {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  hasAllergyAlert: boolean;
  birthDate?: string;
  /** Kayıt anı (ISO) */
  createdAt?: string;
  smsOk?: boolean;
  whatsappOk?: boolean;
  /** KVKK formu imzalanmamış */
  kvkkMissing?: boolean;
  /** Son tamamlanan randevunun günü. */
  lastVisit?: string;
  /** Klinik yerel tarih-saat. */
  nextAppointment?: string;
};
