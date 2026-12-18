/**
 * Fiyat tarifeleri ve anlaşmalı kurumlar.
 *
 *  - TDB tarifesi tüm kliniklere ortak, salt okunur başvuru verisidir. "Güncel tarife",
 *    yürürlük tarihi bugüne kadar olan en yeni tarifedir. Tutarlar KDV dahil, kuruş.
 *  - Kurum fiyatı ya TDB'den ya da kliniğin fiyat listesinden gelir; indirim ve
 *    yuvarlama uygulanır. Kural veritabanındaki public.institution_rule ile aynıdır.
 *  - Tedaviye yazılan ücret anlık görüntüdür: tarife ya da kurum değişse de değişmez.
 */

import { useCallback } from 'react';

import type { PriceItem } from '@/features/payments/payments';
import { normalizeForSearch } from '@/features/patients/utils';
import { useClinicSession } from '@/features/session/session-context';
import { toAppError, unwrap } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';

export type TariffUnit = 'dis' | 'kanal' | 'seans' | 'cene' | 'islem';

export const unitLabels: Record<TariffUnit, string> = {
  dis: 'diş başına',
  kanal: 'kanal başına',
  seans: 'seans başına',
  cene: 'çene başına',
  islem: 'işlem başına',
};

export const sectionLabels: Record<number, string> = {
  1: 'Teşhis',
  2: 'Tedavi ve endodonti',
  3: 'Pedodonti',
  4: 'Protez',
  5: 'Cerrahi',
  6: 'Periodontoloji',
  7: 'Ortodonti',
};

export type TariffItem = {
  code: string;
  section: number;
  name: string;
  /** KDV dahil, kuruş */
  amount: number;
  unit: TariffUnit;
  note?: string;
};

export type Tariff = {
  id: string;
  title: string;
  year: number;
  validFrom: string;
  items: TariffItem[];
  byCode: Record<string, TariffItem>;
};

export type InstitutionBase = 'tdb' | 'klinik';

export type Institution = {
  id: string;
  name: string;
  base: InstitutionBase;
  /** Yüzde indirim (0–99,99) */
  discountPct: number;
  /** Yuvarlama adımı, kuruş: 0, 500 (5 TL) ya da 1000 (10 TL) */
  roundTo: 0 | 500 | 1000;
  endsOn?: string;
  note?: string;
  active: boolean;
};

export type InstitutionInput = Omit<Institution, 'id'>;

/** İndirim ve yuvarlama (veritabanındaki public.institution_rule ile aynı). */
export function applyInstitutionRule(amount: number, discountPct: number, roundTo: number) {
  const discounted = Math.round((amount * (100 - discountPct)) / 100);
  return roundTo > 0 ? Math.round(discounted / roundTo) * roundTo : discounted;
}

/** "TDB − %15", "Klinik fiyatı − %10", "TDB aynen" */
export function describeInstitution(i: Pick<Institution, 'base' | 'discountPct'>) {
  const base = i.base === 'tdb' ? 'TDB' : 'Klinik fiyatı';
  if (!i.discountPct) return i.base === 'tdb' ? 'TDB aynen' : 'Klinik fiyatı aynen';
  return `${base} − %${String(i.discountPct).replace('.', ',')}`;
}

/** Anlaşmanın süresi geçti mi? (bitiş günü dahil geçerlidir) */
export function institutionExpired(i: Pick<Institution, 'endsOn'>, today: string) {
  return !!i.endsOn && i.endsOn < today;
}

export type PriceQuote = {
  /** Birim fiyat (kuruş) */
  amount: number;
  /** Fiyatın geldiği TDB kodu */
  tdbCode?: string;
  /** Kurum fiyatıysa kurum */
  institutionId?: string;
  /** Kısa açıklama: "TDB 2-4 · ₺3.375 − %15" gibi ekranda gösterilir */
  source: 'tdb' | 'klinik' | 'kurum-tdb' | 'kurum-klinik';
  /** Kurum TDB'ye bağlı ama işlemin TDB karşılığı yok: klinik fiyatı indirimsiz */
  fallback?: boolean;
};

/**
 * Bir işlemin hastanın kurumuna göre birim fiyatı.
 *  - item: kliniğin fiyat kalemi (TDB kodu eşleştirilmiş olabilir)
 *  - tdb: doğrudan seçilen TDB kalemi
 */
export function quotePrice({
  institution,
  item,
  tdb,
  tariff,
}: {
  institution?: Institution | null;
  item?: PriceItem | null;
  tdb?: TariffItem | null;
  tariff?: Tariff | null;
}): PriceQuote | null {
  const code = tdb?.code ?? item?.tdbCode;
  const tdbItem = tdb ?? (code && tariff ? tariff.byCode[code] : undefined);
  if (!institution) {
    if (item) return { amount: item.amount, tdbCode: code, source: 'klinik' };
    if (tdbItem) return { amount: tdbItem.amount, tdbCode: tdbItem.code, source: 'tdb' };
    return null;
  }
  const rule = (amount: number) =>
    applyInstitutionRule(amount, institution.discountPct, institution.roundTo);
  if (institution.base === 'tdb' && tdbItem) {
    return {
      amount: rule(tdbItem.amount),
      tdbCode: tdbItem.code,
      institutionId: institution.id,
      source: 'kurum-tdb',
    };
  }
  if (item) {
    if (institution.base === 'klinik') {
      return { amount: rule(item.amount), tdbCode: code, institutionId: institution.id, source: 'kurum-klinik' };
    }
    return { amount: item.amount, source: 'klinik', fallback: true };
  }
  if (tdbItem) return { amount: tdbItem.amount, tdbCode: tdbItem.code, source: 'tdb' };
  return null;
}

/** Diş sayısı ("36, 37" → 2); diş girilmemişse 1. */
export function toothCount(tooth?: string) {
  const n = (tooth ?? '').split(/[,\s]+/).filter(Boolean).length;
  return Math.max(1, n);
}

/**
 * Fiyat diş başına mı: TDB'den geldi ve kalemin birimi diş. Kliniğin kendi fiyatları
 * girildiği tutarla kalır. Veritabanındaki private.institution_price ile aynı kural.
 */
export function isPerTooth(q: PriceQuote, tariff?: Tariff | null) {
  if (q.source !== 'kurum-tdb' && q.source !== 'tdb') return false;
  return !!q.tdbCode && tariff?.byCode[q.tdbCode]?.unit === 'dis';
}

/** İşlemin toplam ücreti: diş başına fiyatta diş sayısıyla çarpılır */
export function quoteTotal(q: PriceQuote, tariff: Tariff | null | undefined, tooth?: string) {
  const perTooth = isPerTooth(q, tariff);
  const count = perTooth ? toothCount(tooth) : 1;
  return { total: q.amount * count, perTooth, count };
}

export function searchTariff(items: TariffItem[], query: string, section?: number) {
  const q = normalizeForSearch(query.trim());
  return items.filter(
    (i) =>
      (section === undefined || i.section === section) &&
      (!q || i.code.startsWith(q) || normalizeForSearch(i.name).includes(q)),
  );
}

// ---------------------------------------------------------------- Veri erişimi

type InstitutionRow = {
  id: string;
  name: string;
  base: string;
  discount_pct: number;
  round_to: number;
  ends_on: string | null;
  note: string | null;
  active: boolean;
};

function toInstitution(r: InstitutionRow): Institution {
  return {
    id: r.id,
    name: r.name,
    base: r.base as InstitutionBase,
    discountPct: Number(r.discount_pct),
    roundTo: (r.round_to === 500 || r.round_to === 1000 ? r.round_to : 0) as Institution['roundTo'],
    endsOn: r.ends_on ?? undefined,
    note: r.note ?? undefined,
    active: r.active,
  };
}

function toRow(input: InstitutionInput) {
  return {
    name: input.name.trim(),
    base: input.base,
    discount_pct: input.discountPct,
    round_to: input.roundTo,
    ends_on: input.endsOn ?? null,
    note: input.note?.trim() || null,
    active: input.active,
  };
}

/** Tarife yılda bir değişir: uygulama açıkken bellekte tutulur. */
let tariffCache: { day: string; value: Promise<Tariff | null> } | null = null;

export const pricingRepository = {
  async currentTariff(): Promise<Tariff | null> {
    const day = new Date().toISOString().slice(0, 10);
    if (tariffCache?.day === day) return tariffCache.value;
    const value = (async () => {
      const { data: id, error } = await supabase.rpc('current_tariff', { p_code: 'TDB' });
      if (error) throw toAppError(error, 'TDB tarifesi yüklenemedi.');
      if (!id) return null;
      const [tariff, items] = await Promise.all([
        supabase.from('tariffs').select('id, title, year, valid_from').eq('id', id).single(),
        supabase
          .from('tariff_items')
          .select('code, section, name, amount, unit, note')
          .eq('tariff_id', id)
          .order('sort'),
      ]);
      const t = unwrap(tariff, 'TDB tarifesi yüklenemedi.');
      const list: TariffItem[] = unwrap(items, 'TDB tarifesi yüklenemedi.').map((r) => ({
        code: r.code,
        section: r.section,
        name: r.name,
        amount: r.amount,
        unit: r.unit as TariffUnit,
        note: r.note ?? undefined,
      }));
      return {
        id: t.id,
        title: t.title,
        year: t.year,
        validFrom: t.valid_from,
        items: list,
        byCode: Object.fromEntries(list.map((i) => [i.code, i])),
      };
    })();
    tariffCache = { day, value };
    value.catch(() => {
      tariffCache = null;
    });
    return value;
  },

  async listInstitutions(clinicId: string): Promise<Institution[]> {
    const rows = unwrap(
      await supabase
        .from('institutions')
        .select('id, name, base, discount_pct, round_to, ends_on, note, active')
        .eq('clinic_id', clinicId)
        .order('name'),
      'Anlaşmalı kurumlar yüklenemedi.',
    );
    return rows.map(toInstitution);
  },

  /** Kurum başına hasta sayısı */
  async institutionPatientCounts(clinicId: string): Promise<Record<string, number>> {
    const rows = unwrap(
      await supabase
        .from('patients')
        .select('institution_id')
        .eq('clinic_id', clinicId)
        .is('archived_at', null)
        .not('institution_id', 'is', null),
      'Hasta sayıları yüklenemedi.',
    );
    const counts: Record<string, number> = {};
    for (const r of rows) if (r.institution_id) counts[r.institution_id] = (counts[r.institution_id] ?? 0) + 1;
    return counts;
  },

  async createInstitution(clinicId: string, input: InstitutionInput) {
    unwrap(
      await supabase
        .from('institutions')
        .insert({ clinic_id: clinicId, ...toRow(input) })
        .select('id')
        .single(),
      'Kurum eklenemedi.',
    );
  },

  async updateInstitution(id: string, input: InstitutionInput) {
    unwrap(
      await supabase.from('institutions').update(toRow(input)).eq('id', id).select('id').single(),
      'Kurum güncellenemedi.',
    );
  },

  async setPriceItemTdbCode(itemId: string, code: string | null) {
    unwrap(
      await supabase
        .from('price_list_items')
        .update({ tdb_code: code })
        .eq('id', itemId)
        .select('id')
        .single(),
      'TDB karşılığı kaydedilemedi.',
    );
  },

  async setPatientInstitution(
    patientId: string,
    values: { institutionId: string | null; policyNo?: string; policyEndsOn?: string },
  ) {
    unwrap(
      await supabase
        .from('patients')
        .update({
          institution_id: values.institutionId,
          policy_no: values.institutionId ? values.policyNo?.trim() || null : null,
          policy_ends_on: values.institutionId ? (values.policyEndsOn ?? null) : null,
        })
        .eq('id', patientId)
        .select('id')
        .single(),
      'Anlaşmalı kurum kaydedilemedi.',
    );
  },

  /** Açık plandaki planlanmış işlemleri hastanın kurumuna göre yeniden fiyatlar. */
  async repriceOpenTreatments(patientId: string): Promise<number> {
    const { data, error } = await supabase.rpc('reprice_open_treatments', { p_patient: patientId });
    if (error) throw toAppError(error, 'İşlem fiyatları güncellenemedi.');
    return data ?? 0;
  },
};

export function useTariff(enabled = true) {
  const load = useCallback(
    () => (enabled ? pricingRepository.currentTariff() : Promise.resolve(null)),
    [enabled],
  );
  return useFocusLoad<Tariff | null>(load, null, 'TDB tarifesi yüklenemedi.');
}

export function useInstitutions(enabled = true) {
  const { clinic } = useClinicSession();
  const load = useCallback(
    () =>
      enabled ? pricingRepository.listInstitutions(clinic.id) : Promise.resolve([] as Institution[]),
    [clinic.id, enabled],
  );
  return useFocusLoad<Institution[]>(load, [], 'Anlaşmalı kurumlar yüklenemedi.');
}

/**
 * Hastanın kurumuna göre fiyat veren yardımcı. Kurum kullanımdan kaldırılmışsa klinik
 * fiyatları uygulanır. Anlaşmanın süresi dolmuşsa yine kurum fiyatı verilir; ekranlar
 * uyarı gösterip klinik fiyatına geçmeyi önerir.
 */
export function usePatientPricer(institutionId: string | undefined, enabled = true) {
  const { data: institutions } = useInstitutions(enabled && !!institutionId);
  const { data: tariff } = useTariff(enabled);
  const institution = institutionId
    ? (institutions.find((i) => i.id === institutionId && i.active) ?? null)
    : null;
  const quote = useCallback(
    (item?: PriceItem | null, tdb?: TariffItem | null, useInstitution = true) =>
      quotePrice({ institution: useInstitution ? institution : null, item, tdb, tariff }),
    [institution, tariff],
  );
  return { institution, tariff, quote };
}
