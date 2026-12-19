/**
 * Ekip: rehber, çalışan profili, roller, "kim ne görür" ve doğum günü kutlaması.
 *  - Rehberi herkes görür ama yalnızca paylaşılabilir alanlarla (team_directory).
 *  - Profilin tamamını kişinin kendisi ve yönetim (uye.yonet) görür.
 *  - Cep telefonu ve doğum günü yalnızca kişi paylaşmayı seçtiyse ekipte görünür.
 */

import { useCallback } from 'react';

import { fetchApprovedLeaves, leavesOn } from '@/features/appointments/leaves';
import {
  useClinicSession,
  type ClinicRole,
  type DoctorPlan,
} from '@/features/session/session-context';
import { isoWeekday, todayKey } from '@/lib/dates';
import { toAppError, unwrap } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';

export type MemberStatus = 'aktif' | 'pasif';
/** Rehberde bugünkü durum */
export type TodayState = 'calisiyor' | 'izinli' | 'calismiyor' | 'pasif';

export const todayStateLabels: Record<TodayState, string> = {
  calisiyor: 'Bugün çalışıyor',
  izinli: 'Bugün izinli',
  calismiyor: 'Bugün çalışmıyor',
  pasif: 'Pasif',
};

export type TeamMember = {
  id: string;
  name: string;
  status: MemberStatus;
  roles: ClinicRole[];
  title: string | null;
  workPhone: string | null;
  /** Yalnızca kişi paylaştıysa, kendisi ya da yönetim bakıyorsa dolu */
  mobile: string | null;
  /** Yalnızca kişi paylaştıysa ya da kendisiyse dolu (yıl tutulmaz) */
  birthday: { day: number; month: number } | null;
  isMe: boolean;
  today: TodayState;
};

/** Ekipte gösterilen roller (Mesai Ekranı tableti bir kişi değildir) */
export const TEAM_ROLES: ClinicRole[] = [
  'sahip',
  'yonetici',
  'hekim',
  'resepsiyonist',
  'asistan',
  'muhasebe',
];

export const monthNames = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

/** Tam yaş (YYYY-MM-DD) */
export function ageOn(birth: string, on: string) {
  const years = Number(on.slice(0, 4)) - Number(birth.slice(0, 4));
  return on.slice(5) < birth.slice(5) ? years - 1 : years;
}

export function initialsOf(name: string) {
  const parts = name
    .replace(/^(Dr|Dt|Uzm)\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toLocaleUpperCase('tr-TR') || '?';
}

/** "Demo Asistan" → "Demo Asistan'ın" (Türkçe iyelik eki, son ünlüye göre) */
export function possessive(name: string) {
  const vowels = name.toLocaleLowerCase('tr-TR').match(/[aeıioöuü]/g);
  const last = vowels?.[vowels.length - 1] ?? 'e';
  const suffix = { a: 'ın', ı: 'ın', e: 'in', i: 'in', o: 'un', u: 'un', ö: 'ün', ü: 'ün' }[last];
  const endsWithVowel = /[aeıioöuü]$/i.test(name);
  return `${name}'${endsWithVowel ? 'n' : ''}${suffix}`;
}

function todayStateOf(
  m: { id: string; status: MemberStatus; roles: ClinicRole[] },
  todayLeaves: Set<string>,
  plans: Record<string, DoctorPlan>,
  clinicDays: number[],
  today: string,
): TodayState {
  if (m.status === 'pasif') return 'pasif';
  if (todayLeaves.has(m.id)) return 'izinli';
  const wd = isoWeekday(today);
  const plan = m.roles.includes('hekim') ? plans[m.id] : undefined;
  if (plan ? !plan.hours[wd] : !clinicDays.includes(wd)) return 'calismiyor';
  return 'calisiyor';
}

// ----------------------------------------------------------------------------
// Rehber
// ----------------------------------------------------------------------------
export function useTeamDirectory() {
  const { clinic, doctorPlans } = useClinicSession();
  const load = useCallback(async (): Promise<TeamMember[]> => {
    const today = todayKey();
    const [rows, leaves] = await Promise.all([
      supabase.rpc('team_directory', { p_clinic: clinic.id }),
      fetchApprovedLeaves(clinic.id, today, today),
    ]);
    const list = unwrap(rows, 'Ekip yüklenemedi.');
    const onLeave = new Set(
      list.filter((r) => leavesOn(leaves, r.member_id, today).length > 0).map((r) => r.member_id),
    );
    return list
      .map((r): TeamMember => {
        const roles = (r.roles ?? []) as ClinicRole[];
        const base = { id: r.member_id, status: r.status, roles };
        return {
          ...base,
          name: r.display_name,
          title: r.title,
          workPhone: r.work_phone,
          mobile: r.mobile_phone,
          birthday:
            r.birthday_day && r.birthday_month
              ? { day: r.birthday_day, month: r.birthday_month }
              : null,
          isMe: r.is_me,
          today: todayStateOf(base, onLeave, doctorPlans, clinic.workingDays, today),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'tr-TR'));
  }, [clinic.id, clinic.workingDays, doctorPlans]);
  return useFocusLoad<TeamMember[]>(load, [], 'Ekip yüklenemedi.');
}

// ----------------------------------------------------------------------------
// Profil (kişinin kendisi ve yönetim)
// ----------------------------------------------------------------------------
export type MemberProfile = {
  memberId: string;
  title: string;
  workPhone: string;
  mobile: string;
  mobileShared: boolean;
  emergency: string;
  /** YYYY-MM-DD ya da boş */
  startedOn: string;
  /** YYYY-MM-DD ya da boş. Tamamını yalnızca kişi ve yönetim görür; ekip gün/ay görür. */
  birthDate: string;
  birthdayShared: boolean;
};

export const emptyProfile = (memberId: string): MemberProfile => ({
  memberId,
  title: '',
  workPhone: '',
  mobile: '',
  mobileShared: false,
  emergency: '',
  startedOn: '',
  birthDate: '',
  birthdayShared: false,
});

type ProfileRow = {
  member_id: string;
  title: string | null;
  work_phone: string | null;
  mobile_phone: string | null;
  mobile_shared: boolean;
  emergency_contact: string | null;
  started_on: string | null;
  birth_date: string | null;
  birthday_shared: boolean;
};

const toProfile = (r: ProfileRow): MemberProfile => ({
  memberId: r.member_id,
  title: r.title ?? '',
  workPhone: r.work_phone ?? '',
  mobile: r.mobile_phone ?? '',
  mobileShared: r.mobile_shared,
  emergency: r.emergency_contact ?? '',
  startedOn: r.started_on ?? '',
  birthDate: r.birth_date ?? '',
  birthdayShared: r.birthday_shared,
});

/** RLS: kişi yalnızca kendi satırını, yönetim kliniğin tüm satırlarını okur. */
export function useProfiles() {
  const { clinic } = useClinicSession();
  const load = useCallback(async () => {
    const rows = unwrap(
      await supabase
        .from('member_profiles')
        .select(
          'member_id, title, work_phone, mobile_phone, mobile_shared, emergency_contact, started_on, birth_date, birthday_shared',
        )
        .eq('clinic_id', clinic.id),
      'Profil bilgileri yüklenemedi.',
    );
    return Object.fromEntries(rows.map((r) => [r.member_id, toProfile(r)])) as Record<
      string,
      MemberProfile
    >;
  }, [clinic.id]);
  // İlk yüklemeye kadar null: formlar ancak gerçek veriyle açılır
  return useFocusLoad<Record<string, MemberProfile> | null>(
    load,
    null,
    'Profil bilgileri yüklenemedi.',
  );
}

// ----------------------------------------------------------------------------
// Kim ne görür: veritabanındaki gerçek rol yetkilerinden hesaplanır
// ----------------------------------------------------------------------------
export type Access = 'tam' | 'gorur' | 'kendi' | 'yok';

export const accessLabels: Record<Access, string> = {
  tam: 'Tam',
  gorur: 'Görür',
  kendi: 'Kendi',
  yok: '—',
};

type CapabilityRow = {
  label: string;
  write: string[];
  read: string[];
  own?: string[];
  /** Verilirse: bu yetki yoksa tam/görür yerine "kendi" (ör. hekim yalnızca kendi hastaları) */
  all?: string[];
};

export const CAPABILITIES: CapabilityRow[] = [
  { label: 'Hasta kimlik ve iletişim', write: ['hasta.temel.yaz'], read: ['hasta.temel.oku'] },
  { label: 'Sağlık geçmişi (anamnez)', write: ['saglik.detay.yaz'], read: ['saglik.detay.oku'] },
  {
    label: 'Tedavi planı ve işlemler',
    write: ['tedavi.yaz'],
    read: ['tedavi.oku', 'tedavi.ozet.oku'],
  },
  { label: 'Klinik notlar', write: ['not.klinik.yaz'], read: ['not.klinik.oku'] },
  {
    label: 'Röntgen ve fotoğraf',
    write: ['rontgen.yaz', 'medya.yukle'],
    read: ['rontgen.oku', 'medya.istek.oku'],
  },
  { label: 'Randevular', write: ['randevu.yaz'], read: ['randevu.oku'] },
  {
    label: 'Ödeme ve tahsilat',
    write: ['odeme.yaz'],
    read: ['odeme.oku'],
    all: ['odeme.tumu'],
  },
  { label: 'Kasa ve gün sonu', write: ['kasa.kapat', 'kasa.ac'], read: ['kasa.oku'] },
  { label: 'Raporlar', write: [], read: ['rapor.oku'], own: ['rapor.kendi'] },
  { label: 'Stok', write: ['stok.yonet'], read: ['stok.oku'] },
  { label: 'Maliyet', write: ['maliyet.yaz'], read: ['maliyet.oku'] },
  { label: 'Görevler', write: ['gorev.yaz'], read: ['gorev.oku'] },
  { label: 'Mesai kayıtları', write: ['mesai.yonet'], read: [], own: ['mesai.kendi'] },
  { label: 'Hasta mesajları ve hatırlatma', write: ['iletisim.yonet'], read: [] },
  { label: 'Ekip ve roller', write: ['uye.yonet'], read: [] },
  { label: 'Klinik ayarları', write: ['klinik.yonet'], read: [] },
  { label: 'Prim oranları', write: ['prim.yonet'], read: [] },
];

export function accessOf(perms: Set<string> | undefined, row: CapabilityRow): Access {
  if (!perms) return 'yok';
  const has = (list: string[]) => list.some((p) => perms.has(p));
  if (row.all && !has(row.all) && (has(row.write) || has(row.read))) return 'kendi';
  if (row.write.some((p) => perms.has(p))) return 'tam';
  if (row.read.some((p) => perms.has(p))) return 'gorur';
  if (row.own?.some((p) => perms.has(p))) return 'kendi';
  return 'yok';
}

export function useRolePermissions() {
  const load = useCallback(async () => {
    const rows = unwrap(
      await supabase.from('role_permissions').select('role, permission'),
      'Rol yetkileri yüklenemedi.',
    );
    const map: Partial<Record<ClinicRole, Set<string>>> = {};
    for (const r of rows) (map[r.role] ??= new Set()).add(r.permission);
    return map;
  }, []);
  return useFocusLoad<Partial<Record<ClinicRole, Set<string>>>>(
    load,
    {},
    'Rol yetkileri yüklenemedi.',
  );
}

// ----------------------------------------------------------------------------
// Doğum günü (Ana Sayfa şeridi)
// ----------------------------------------------------------------------------
export type BirthdayToday = {
  /** Bugün doğum günü olan, paylaşmayı seçmiş aktif ekip arkadaşları (ben hariç) */
  mates: { id: string; name: string; wished: boolean }[];
  /** Benim doğum günümse: beni kutlayanların adları */
  mine: { name: string; wishers: string[] } | null;
};

const EMPTY_BIRTHDAY: BirthdayToday = { mates: [], mine: null };

export function useBirthdayToday() {
  const { clinic, member } = useClinicSession();
  const load = useCallback(async (): Promise<BirthdayToday> => {
    const today = todayKey();
    const day = Number(today.slice(8, 10));
    const month = Number(today.slice(5, 7));
    const year = Number(today.slice(0, 4));
    const list = unwrap(
      await supabase.rpc('team_directory', { p_clinic: clinic.id }),
      'Ekip yüklenemedi.',
    );
    const todays = list.filter(
      (r) => r.status === 'aktif' && r.birthday_day === day && r.birthday_month === month,
    );
    if (todays.length === 0) return EMPTY_BIRTHDAY;
    const me = todays.find((r) => r.is_me);
    // Kendi doğum günü paylaşılmadıysa şerit çıkmaz (kimse kutlayamaz)
    const { data: mineRow } = me
      ? await supabase
          .from('member_profiles')
          .select('birthday_shared')
          .eq('member_id', member.id)
          .maybeSingle()
      : { data: null };
    const wishes = unwrap(
      await supabase
        .from('birthday_wishes')
        .select('member_id, from_member')
        .eq('clinic_id', clinic.id)
        .eq('year', year),
      'Kutlamalar yüklenemedi.',
    );
    const names = new Map(list.map((r) => [r.member_id, r.display_name]));
    return {
      mates: todays
        .filter((r) => !r.is_me)
        .map((r) => ({
          id: r.member_id,
          name: r.display_name,
          wished: wishes.some((w) => w.member_id === r.member_id && w.from_member === member.id),
        })),
      mine:
        me && mineRow?.birthday_shared
          ? {
              name: me.display_name,
              wishers: wishes
                .filter((w) => w.member_id === member.id)
                .map((w) => names.get(w.from_member) ?? 'Ekip arkadaşınız'),
            }
          : null,
    };
  }, [clinic.id, member.id]);
  return useFocusLoad<BirthdayToday>(load, EMPTY_BIRTHDAY, 'Doğum günleri yüklenemedi.');
}

// ----------------------------------------------------------------------------
// Yazma
// ----------------------------------------------------------------------------
export const teamRepository = {
  /** Kişi kendi profilini ve paylaşım tercihlerini kaydeder. */
  async saveMine(clinicId: string, p: MemberProfile) {
    const { error } = await supabase.rpc('save_my_profile', {
      p_clinic: clinicId,
      p_work_phone: p.workPhone,
      p_mobile: p.mobile,
      p_mobile_shared: p.mobileShared,
      p_emergency: p.emergency,
      p_birth_date: (p.birthDate || null) as string,
      p_bday_shared: p.birthdayShared && !!p.birthDate,
    });
    if (error) throw toAppError(error, 'Profil kaydedilemedi.');
  },
  /** Yönetim çalışanın iş bilgilerini kaydeder (paylaşım tercihlerine dokunmaz). */
  async saveMember(clinicId: string, p: MemberProfile) {
    const { error } = await supabase.rpc('save_member_profile', {
      p_clinic: clinicId,
      p_member: p.memberId,
      p_title: p.title,
      p_work_phone: p.workPhone,
      p_mobile: p.mobile,
      p_emergency: p.emergency,
      p_started_on: (p.startedOn || null) as string,
      p_birth_date: (p.birthDate || null) as string,
    });
    if (error) throw toAppError(error, 'Çalışan bilgileri kaydedilemedi.');
  },
  /** Hekimin takvim rengi (0–7, paletteki sıra) */
  async setCalendarColor(memberId: string, color: number) {
    const { error } = await supabase
      .from('clinic_members')
      .update({ calendar_color: color })
      .eq('id', memberId);
    if (error) throw toAppError(error, 'Takvim rengi kaydedilemedi.');
  },
  async setStatus(memberId: string, status: MemberStatus) {
    const { error } = await supabase.from('clinic_members').update({ status }).eq('id', memberId);
    if (error) throw toAppError(error, 'Üyelik durumu değiştirilemedi.');
  },
  async addRole(clinicId: string, memberId: string, role: ClinicRole) {
    const { error } = await supabase
      .from('member_roles')
      .insert({ clinic_id: clinicId, member_id: memberId, role });
    if (error) throw toAppError(error, 'Rol verilemedi.');
  },
  async removeRole(memberId: string, role: ClinicRole) {
    const { error } = await supabase
      .from('member_roles')
      .delete()
      .eq('member_id', memberId)
      .eq('role', role);
    if (error) throw toAppError(error, 'Rol geri alınamadı.');
  },
  async wish(clinicId: string, memberId: string) {
    const { error } = await supabase.rpc('wish_birthday', {
      p_clinic: clinicId,
      p_member: memberId,
    });
    if (error) throw toAppError(error, 'Kutlama gönderilemedi.');
  },
};
