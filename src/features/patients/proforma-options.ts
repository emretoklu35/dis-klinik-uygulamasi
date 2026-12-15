/**
 * Proforma seçenekleri: belge dili (Türkçe / İngilizce), türü (fiyatlı teklif / fiyatsız plan),
 * belgede görünen bölümler ve not metni. Klinik varsayılanı yönetimce kaydedilir; ekranda
 * her belge için ayrıca değiştirilebilir.
 */

import { useCallback } from 'react';

import { useClinicSession } from '@/features/session/session-context';
import { toAppError } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';

import type { Treatment, TreatmentStatus } from './types';

export type ProformaLang = 'tr' | 'en';

export type ProformaShow = {
  chart: boolean;
  unit: boolean;
  discount: boolean;
  status: boolean;
  doctor: boolean;
  contact: boolean;
  birthDate: boolean;
  sign: boolean;
};

export type ProformaOptions = {
  lang: ProformaLang;
  priced: boolean;
  show: ProformaShow;
  notes: string;
};

export const DEFAULT_PROFORMA_OPTIONS: ProformaOptions = {
  lang: 'tr',
  priced: true,
  show: {
    chart: true,
    unit: true,
    discount: true,
    status: true,
    doctor: true,
    contact: true,
    birthDate: true,
    sign: true,
  },
  notes: '',
};

export const SHOW_LABELS: {
  key: keyof ProformaShow;
  label: string;
  hint?: string;
  priced?: boolean;
}[] = [
  { key: 'chart', label: 'Diş şeması' },
  { key: 'unit', label: 'Birim fiyat', hint: 'kapalıysa yalnızca toplam', priced: true },
  { key: 'discount', label: 'Liste fiyatı ve indirim', priced: true },
  { key: 'status', label: 'İşlem durumu', hint: 'planlandı / tamamlandı' },
  { key: 'doctor', label: 'Hekim adı' },
  { key: 'contact', label: 'Klinik adres ve telefonu' },
  { key: 'birthDate', label: 'Hastanın doğum tarihi' },
  { key: 'sign', label: 'İmza alanı' },
];

/** Klinikte kayıtlı (bozuk ya da eksik olabilen) JSON'u güvenle okur */
export function readProformaOptions(raw: unknown): ProformaOptions {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const show = (o.show && typeof o.show === 'object' ? o.show : {}) as Record<string, unknown>;
  const d = DEFAULT_PROFORMA_OPTIONS;
  return {
    lang: o.lang === 'en' ? 'en' : 'tr',
    priced: typeof o.priced === 'boolean' ? o.priced : d.priced,
    show: Object.fromEntries(
      (Object.keys(d.show) as (keyof ProformaShow)[]).map((k) => [
        k,
        typeof show[k] === 'boolean' ? show[k] : d.show[k],
      ]),
    ) as ProformaShow,
    notes: typeof o.notes === 'string' ? o.notes.slice(0, 2000) : '',
  };
}

export async function saveProformaOptions(clinicId: string, options: ProformaOptions) {
  const { error } = await supabase.rpc('set_proforma_options', {
    p_clinic: clinicId,
    p_options: options,
  });
  if (error) throw toAppError(error, 'Varsayılan kaydedilemedi.');
}

/** Hazır not kalıpları (seçilen dile göre eklenir; eklendikten sonra düzenlenebilir) */
export const NOTE_SNIPPETS: { label: string; tr: string; en: string }[] = [
  {
    label: 'Fiyata dahil olanlar',
    tr: 'Fiyata dahil: kontrol seansları ve geçici dişler.',
    en: 'Included in the price: check-up visits and temporary teeth.',
  },
  {
    label: 'Ödeme planı',
    tr: 'Ödeme: tedavi başında kapora, kalanı son seansta.',
    en: 'Payment: a deposit at the start of treatment, the balance at the final visit.',
  },
  {
    label: 'Geçerlilik süresi',
    tr: 'Bu teklif 30 gün geçerlidir.',
    en: 'This quotation is valid for 30 days.',
  },
];

// ---------------------------------------------------------------------------------------------
// Belge metinleri
// ---------------------------------------------------------------------------------------------
export type ProformaTexts = {
  title: string;
  planTitle: string;
  date: string;
  patient: string;
  birthDate: string;
  plan: string;
  treatment: string;
  tooth: string;
  status: string;
  completed: string;
  unit: string;
  total: string;
  listPrice: string;
  discount: string;
  notes: string;
  wholeMouth: string;
  sign: string;
  approved: string;
  recordedBy: string;
  disclaimer: string;
  disclaimerPlain: string;
  statuses: Record<TreatmentStatus, string>;
  locale: string;
};

export const PROFORMA_TEXTS: Record<ProformaLang, ProformaTexts> = {
  tr: {
    title: 'PROFORMA',
    planTitle: 'TEDAVİ PLANI',
    date: 'Tarih',
    patient: 'Hasta',
    birthDate: 'Doğum tarihi',
    plan: 'Tedavi planı',
    treatment: 'Tedavi',
    tooth: 'Diş',
    status: 'Durum',
    completed: 'Tamamlanma',
    unit: 'Birim',
    total: 'Toplam',
    listPrice: 'Liste fiyatı',
    discount: 'İndirim',
    notes: 'Notlar',
    wholeMouth: 'Tüm ağız',
    sign: 'Hasta imzası',
    approved: 'Hasta onayı',
    recordedBy: 'Kaydeden',
    disclaimer:
      'Bu belge bir fiyat teklifidir, fatura yerine geçmez. Hasta imzasıyla onaylanan fiyatlar tedavi bitene kadar değişmez.',
    disclaimerPlain: 'Bu belge bilgilendirme amaçlı tedavi planıdır.',
    statuses: { planlandi: 'Planlandı', devam: 'Devam ediyor', tamamlandi: 'Tamamlandı' },
    locale: 'tr-TR',
  },
  en: {
    title: 'QUOTATION',
    planTitle: 'TREATMENT PLAN',
    date: 'Date',
    patient: 'Patient',
    birthDate: 'Date of birth',
    plan: 'Treatment plan',
    treatment: 'Treatment',
    tooth: 'Tooth',
    status: 'Status',
    completed: 'Completed',
    unit: 'Unit',
    total: 'Total',
    listPrice: 'List price',
    discount: 'Discount',
    notes: 'Notes',
    wholeMouth: 'Full mouth',
    sign: 'Patient signature',
    approved: 'Patient approval',
    recordedBy: 'Recorded by',
    disclaimer:
      'This document is a quotation and is not an invoice. Prices approved with the patient’s signature do not change until the treatment is complete.',
    disclaimerPlain: 'This document is a treatment plan for information.',
    statuses: { planlandi: 'Planned', devam: 'In progress', tamamlandi: 'Completed' },
    locale: 'en-GB',
  },
};

// ---------------------------------------------------------------------------------------------
// İşlem adlarının İngilizcesi
// ---------------------------------------------------------------------------------------------
/** Kliniğin girmediği yaygın işlemler için hazır karşılıklar (küçük harfle, tam eşleşme) */
const BUILT_IN_EN: Record<string, string> = {
  'diş çekimi': 'Tooth extraction',
  'cerrahi diş çekimi': 'Surgical extraction',
  'gömülü diş çekimi': 'Impacted tooth extraction',
  'diş taşı temizliği': 'Scaling and polishing',
  dolgu: 'Filling',
  'kompozit dolgu': 'Composite filling',
  implant: 'Dental implant',
  'kanal tedavisi': 'Root canal treatment',
  'kontrol muayenesi': 'Check-up',
  muayene: 'Examination',
  kron: 'Crown',
  'kron (zirkonyum)': 'Zirconia crown',
  'zirkonyum kron': 'Zirconia crown',
  'porselen kron': 'Porcelain crown',
  'e-max kron': 'E-max crown',
  'panoramik röntgen': 'Panoramic X-ray',
  'periapikal röntgen': 'Periapical X-ray',
  köprü: 'Bridge',
  'diş beyazlatma': 'Teeth whitening',
  'gece plağı': 'Night guard',
  'protez (tam)': 'Complete denture',
  'hareketli protez': 'Removable denture',
  'sinüs lifting': 'Sinus lift',
  'kemik grefti': 'Bone graft',
  ortodonti: 'Orthodontic treatment',
  'fissür örtücü': 'Fissure sealant',
  'flor uygulaması': 'Fluoride application',
  kürtaj: 'Curettage',
  gingivektomi: 'Gingivectomy',
  'lamina (yaprak porselen)': 'Porcelain veneer',
};

/** Kliniğin fiyat listesine girdiği İngilizce adlar (proformayı görebilen herkes okur) */
export function useProcedureTranslations() {
  const { clinic } = useClinicSession();
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('procedure_translations', { p_clinic: clinic.id });
    if (error) return { byId: {}, byName: {} } as Translations;
    const t: Translations = { byId: {}, byName: {} };
    for (const r of data ?? []) {
      t.byId[r.id] = r.name_en;
      t.byName[r.name.toLocaleLowerCase('tr')] = r.name_en;
    }
    return t;
  }, [clinic.id]);
  return useFocusLoad<Translations>(load, { byId: {}, byName: {} }, 'Çeviriler yüklenemedi.');
}

export type Translations = { byId: Record<string, string>; byName: Record<string, string> };

/** İşlem adını seçilen dile çevirir; karşılığı yoksa Türkçe adı bırakır */
export function procedureName(t: Treatment, lang: ProformaLang, tr?: Translations) {
  if (lang === 'tr') return t.procedure;
  if (t.priceItemId && tr?.byId[t.priceItemId]) return tr.byId[t.priceItemId];
  const key = t.procedure.trim().toLocaleLowerCase('tr');
  const exact = tr?.byName[key] ?? BUILT_IN_EN[key];
  if (exact) return exact;
  // "Kanal tedavisi (1. seans)" → "Root canal treatment (session 1)"
  const m = key.match(/^(.*?)\s*\((\d+)\.\s*seans\)$/);
  if (m) {
    const base = tr?.byName[m[1]] ?? BUILT_IN_EN[m[1]];
    if (base) return `${base} (session ${m[2]})`;
  }
  return t.procedure;
}

/** Belgedeki tarih: "15 Aralık 2026" / "15 December 2026" (ISO gün de verilebilir) */
export function proformaDate(lang: ProformaLang, d: Date | string = new Date()) {
  const date = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(PROFORMA_TEXTS[lang].locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
