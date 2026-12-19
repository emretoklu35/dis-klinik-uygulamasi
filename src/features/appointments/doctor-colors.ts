/**
 * Takvimde her hekimin kendi rengi. Sahip, Ayarlar › Ekip'teki kişi kartından seçer; seçilmemişse
 * başka hekimlerin kullanmadığı ilk renk verilir (ada göre sırayla). Listede olmayan (pasif) hekim
 * gri görünür.
 * Renkler açıklıkları da farklı olacak şekilde seçildi; yazı rengi zemin üzerinde 4.5:1'i geçer.
 */

import { useMemo } from 'react';

import { useClinicSession } from '@/features/session/session-context';

export type DoctorColor = {
  /** Blok zemini */
  bg: string;
  /** Blok kenarı */
  border: string;
  /** Simge, rozet ve vurgu yazısı */
  fg: string;
};

export const DOCTOR_PALETTE_NAMES = [
  'Yeşil',
  'Mor',
  'Turuncu',
  'Mavi',
  'Pembe',
  'Zeytin',
  'Kiremit',
  'Arduvaz',
];

export const DOCTOR_PALETTE: DoctorColor[] = [
  { bg: '#DDF1EE', border: '#9FD6CE', fg: '#0B5E5A' }, // yeşil
  { bg: '#ECE6FA', border: '#C7B6EE', fg: '#5B33A8' }, // mor
  { bg: '#FCEBD7', border: '#EFC795', fg: '#8A4207' }, // turuncu
  { bg: '#E1ECFB', border: '#A9C6F0', fg: '#1D4F91' }, // mavi
  { bg: '#FBE4EE', border: '#EFB3CC', fg: '#9A2457' }, // pembe
  { bg: '#EAF0D8', border: '#C5D39A', fg: '#4D5E12' }, // zeytin
  { bg: '#F7E2DC', border: '#E3B3A5', fg: '#8B3320' }, // kiremit
  { bg: '#E5E9EE', border: '#B9C3CE', fg: '#33475B' }, // arduvaz
];

const UNKNOWN: DoctorColor = { bg: '#EEF1F0', border: '#D5DCDA', fg: '#56636F' };

/** Hekim kimliği → paletteki sırası (seçilen renk; yoksa boşta kalan ilk renk) */
export function doctorColorIndexes(
  doctors: { id: string }[],
  saved: Record<string, number>,
): Map<string, number> {
  const out = new Map<string, number>();
  const used = new Set<number>();
  for (const d of doctors) {
    const i = saved[d.id];
    if (i != null && i >= 0 && i < DOCTOR_PALETTE.length) {
      out.set(d.id, i);
      used.add(i);
    }
  }
  let next = 0;
  for (const d of doctors) {
    if (out.has(d.id)) continue;
    while (used.has(next % DOCTOR_PALETTE.length) && next < DOCTOR_PALETTE.length) next++;
    const i = next % DOCTOR_PALETTE.length;
    out.set(d.id, i);
    used.add(i);
    next++;
  }
  return out;
}

/** Hekim kimliği → rengi */
export function useDoctorColors() {
  const { doctors, doctorColors } = useClinicSession();
  return useMemo(() => {
    const idx = doctorColorIndexes(doctors, doctorColors);
    return (memberId: string) => {
      const i = idx.get(memberId);
      return i == null ? UNKNOWN : DOCTOR_PALETTE[i];
    };
  }, [doctors, doctorColors]);
}

/** "Dr. Elif Şahin" → "EŞ", "Dr. Emre" → "E" */
export function doctorInitials(name: string) {
  const parts = name
    .replace(/^(dr\.?|dt\.?)\s+/i, '')
    .split(/\s+/)
    .filter(Boolean);
  const first = parts[0]?.charAt(0) ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';
  return `${first}${last}`.toLocaleUpperCase('tr-TR');
}
