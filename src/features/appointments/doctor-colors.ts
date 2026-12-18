/**
 * Takvimde her hekimin kendi rengi. Renk, hekimlerin ada göre sıralı listesindeki yerine göre
 * otomatik verilir (ilk hekim yeşil, ikincisi mor…). Listede olmayan (pasif) hekim gri görünür.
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

/** Hekim kimliği → rengi */
export function useDoctorColors() {
  const { doctors } = useClinicSession();
  return useMemo(() => {
    const map = new Map(doctors.map((d, i) => [d.id, DOCTOR_PALETTE[i % DOCTOR_PALETTE.length]]));
    return (memberId: string) => map.get(memberId) ?? UNKNOWN;
  }, [doctors]);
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
