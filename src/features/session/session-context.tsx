import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import type { Database } from '@/lib/database.types';
import { setClinicTimeZone, timeToMinutes } from '@/lib/dates';
import { toAppError } from '@/lib/db-errors';
import { supabase, supabaseConfigError } from '@/lib/supabase';

export type ClinicRole = Database['public']['Enums']['clinic_role'];
type VisitType = Database['public']['Enums']['visit_type'];

/**
 * Yetki adları veritabanındaki role_permissions tablosuyla aynıdır.
 * Ekranlar yalnızca neyi GÖSTERECEĞİNE karar vermek için kullanır;
 * asıl koruma veritabanındaki RLS kurallarıdır.
 */
export type Permission =
  | 'klinik.oku'
  | 'klinik.yonet'
  | 'uye.yonet'
  | 'sahip.ata'
  | 'hekim.ata'
  | 'hasta.temel.oku'
  | 'hasta.temel.yaz'
  | 'hasta.arsivle'
  | 'saglik.detay.oku'
  | 'saglik.detay.yaz'
  | 'saglik.onay'
  | 'saglik.not.oku'
  | 'saglik.not.yaz'
  | 'tedavi.oku'
  | 'tedavi.yaz'
  | 'rontgen.oku'
  | 'rontgen.yaz'
  | 'medya.yukle'
  | 'medya.istek.oku'
  | 'odeme.oku'
  /** Tüm hastaların ödemeleri (hekim yalnızca kendi hastalarını görür) */
  | 'odeme.tumu'
  | 'kasa.oku'
  | 'odeme.yaz'
  | 'fiyat.yaz'
  | 'odeme.iptal'
  | 'stok.oku'
  | 'stok.giris'
  | 'stok.kullanim'
  | 'stok.yonet'
  | 'stok.maliyet'
  | 'randevu.oku'
  | 'randevu.yaz'
  | 'gorev.oku'
  | 'gorev.yaz'
  | 'belge.oku'
  | 'belge.yaz'
  | 'kvkk.takip'
  | 'belge.kvkk'
  | 'belge.anamnez'
  | 'denetim.oku'
  | 'not.oku'
  | 'not.yaz'
  | 'not.klinik.oku'
  | 'not.klinik.yaz'
  | 'not.gizli'
  | 'seans.kapat'
  | 'tedavi.ozet.oku'
  | 'mesai.kendi'
  | 'mesai.yonet'
  | 'mesai.ekran'
  | 'rapor.oku'
  | 'rapor.kendi'
  | 'plan.kilit.ac'
  | 'indirim.yap'
  | 'indirim.sinirsiz'
  | 'maliyet.oku'
  | 'maliyet.yaz'
  | 'prim.yonet'
  | 'hasta.akis'
  | 'iletisim.yonet'
  | 'kasa.kapat'
  | 'kasa.ac'
  | 'lab.takip';

export type ClinicInfo = {
  id: string;
  name: string;
  timezone: string;
  openMin: number;
  closeMin: number;
  slotMin: number;
  /** ISO gün numaraları: 1 = Pazartesi … 7 = Pazar */
  workingDays: number[];
  /** Hekim/yönetici için en yüksek indirim yüzdesi (sahip sınırsız) */
  discountLimitPct: number;
  address?: string;
  phone?: string;
  email?: string;
  /** Randevu süreleri (Ayarlar → Randevu Süreleri): türe ve işleme göre varsayılan dakika */
  durations: {
    byType: Record<VisitType, number>;
    procedures: { name: string; min: number }[];
  };
  /** Anamnez kuralları (Ayarlar → Anamnez) */
  anamnez: {
    validMonths: 6 | 12;
    askEach: boolean;
    majorCheck: boolean;
    block: boolean;
    majorKinds: string[];
  };
  /** Tedavi onamı kuralları (Ayarlar → Onam Kuralları) */
  consent: {
    check: boolean;
    kinds: string[];
  };
  /** Proforma klinik varsayılanı (ham JSON; proforma-options okur) */
  proformaOptions: unknown;
};

export type StaffRef = { id: string; name: string };

/** Hekimin haftalık çalışma planı (dakika cinsinden). Planı olmayan hekim klinik saatlerinde çalışır. */
export type DoctorPlan = {
  defaultChairId: string | null;
  breakStart: number | null;
  breakEnd: number | null;
  /** ISO hafta günü (1 = Pazartesi … 7 = Pazar) → çalışma aralığı; olmayan gün çalışmıyor. */
  hours: Partial<Record<number, { start: number; end: number }>>;
};

export type ReadySession = {
  status: 'ready';
  userId: string;
  email: string;
  clinic: ClinicInfo;
  member: StaffRef;
  roles: ClinicRole[];
  permissions: Set<string>;
  doctors: StaffRef[];
  /** Hekim üye kimliği → takvim rengi (0–7, paletteki sıra; seçilmediyse yok) */
  doctorColors: Record<string, number>;
  chairs: StaffRef[];
  /** Hekim üye kimliği → çalışma planı (Ayarlar → Hekim Çalışma Planı) */
  doctorPlans: Record<string, DoctorPlan>;
};

export type SessionState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'noClinic'; email: string }
  /** Platform yöneticisi (uygulamayı satan taraf): yalnızca yönetici paneli açılır */
  | { status: 'platform'; email: string }
  /** Kliniği platform tarafından durdurulmuş */
  | { status: 'suspended'; email: string; clinics: string[] }
  | { status: 'error'; message: string }
  | ReadySession;

type SessionContextValue = {
  state: SessionState;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  /** Şifremi unuttum: e-postaya 6 haneli kod gönderir */
  requestPasswordCode: (email: string) => Promise<string | null>;
  /** Kodu doğrular ve yeni şifreyi kaydeder; başarılıysa kullanıcı giriş yapmış olur */
  resetPassword: (email: string, code: string, password: string) => Promise<string | null>;
  /** Şifre yenileme yarıda bırakılırsa (kod doğrulandı ama şifre kaydedilmedi) oturum kapanır */
  cancelPasswordReset: () => Promise<void>;
  /** Hekim/koltuk listesi gibi klinik bilgisini yeniden yükler. */
  reload: () => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

const DEFAULT_TYPE_MIN: Record<VisitType, number> = {
  muayene: 30,
  tedavi: 45,
  kontrol: 15,
  cerrahi: 90,
  diger: 30,
};

/** Veritabanındaki jsonb süre ayarlarını güvenle okur (eksik/bozuk değerde varsayılan). */
function readDurations(types: unknown, procedures: unknown): ClinicInfo['durations'] {
  const t = (types && typeof types === 'object' ? types : {}) as Record<string, unknown>;
  const byType = { ...DEFAULT_TYPE_MIN };
  for (const k of Object.keys(byType) as VisitType[]) {
    if (typeof t[k] === 'number') byType[k] = t[k] as number;
  }
  const list = Array.isArray(procedures) ? procedures : [];
  return {
    byType,
    procedures: list
      .filter(
        (p): p is { name: string; min: number } =>
          !!p && typeof p.name === 'string' && typeof p.min === 'number',
      )
      .map((p) => ({ name: p.name, min: p.min })),
  };
}

async function loadClinicSession(userId: string, email: string): Promise<SessionState> {
  const { data: members, error } = await supabase
    .from('clinic_members')
    .select(
      'id, display_name, clinic_id, clinics(id, name, timezone, open_time, close_time, slot_minutes, working_days, discount_limit_pct, address, phone, email, anamnez_valid_months, anamnez_ask_each, anamnez_major_check, anamnez_block, anamnez_major_kinds, consent_check, consent_kinds, proforma_options, visit_durations, procedure_durations), member_roles(role)',
    )
    .eq('user_id', userId)
    .eq('status', 'aktif');
  if (error) throw toAppError(error, 'Klinik bilgisi yüklenemedi.');

  // İlk sürüm tek klinik; ileride burada klinik seçimi yapılacak.
  const m = members?.[0];
  if (!m || !m.clinics) {
    const { data: acc } = await supabase.rpc('account_status');
    const info = (acc ?? {}) as { platform_admin?: boolean; suspended?: string[] };
    if (info.platform_admin) return { status: 'platform', email };
    if (info.suspended?.length) return { status: 'suspended', email, clinics: info.suspended };
    return { status: 'noClinic', email };
  }

  const roles = (m.member_roles ?? []).map((r) => r.role);
  const c = m.clinics;

  const [perms, doctorRows, chairRows, planRows] = await Promise.all([
    roles.length
      ? supabase.from('role_permissions').select('permission').in('role', roles)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from('member_roles')
      .select('member_id, clinic_members(display_name, status, calendar_color)')
      .eq('clinic_id', c.id)
      .eq('role', 'hekim'),
    supabase
      .from('chairs')
      .select('id, name')
      .eq('clinic_id', c.id)
      .eq('active', true)
      .order('name'),
    supabase
      .from('doctor_plans')
      .select(
        'member_id, default_chair_id, break_start, break_end, doctor_hours(weekday, starts, ends)',
      )
      .eq('clinic_id', c.id),
  ]);
  for (const r of [perms, doctorRows, chairRows, planRows]) {
    if (r.error) throw toAppError(r.error, 'Klinik bilgisi yüklenemedi.');
  }

  setClinicTimeZone(c.timezone);

  return {
    status: 'ready',
    userId,
    email,
    clinic: {
      id: c.id,
      name: c.name,
      timezone: c.timezone,
      openMin: timeToMinutes(c.open_time.slice(0, 5)),
      closeMin: timeToMinutes(c.close_time.slice(0, 5)),
      slotMin: c.slot_minutes,
      workingDays: [...c.working_days].sort(),
      discountLimitPct: c.discount_limit_pct,
      address: c.address ?? undefined,
      phone: c.phone ?? undefined,
      email: c.email ?? undefined,
      durations: readDurations(c.visit_durations, c.procedure_durations),
      anamnez: {
        validMonths: c.anamnez_valid_months === 6 ? 6 : 12,
        askEach: c.anamnez_ask_each,
        majorCheck: c.anamnez_major_check,
        block: c.anamnez_block,
        majorKinds: c.anamnez_major_kinds ?? [],
      },
      consent: { check: c.consent_check, kinds: c.consent_kinds ?? [] },
      proformaOptions: c.proforma_options,
    },
    member: { id: m.id, name: m.display_name },
    roles,
    permissions: new Set((perms.data ?? []).map((p) => p.permission)),
    doctors: (doctorRows.data ?? [])
      .filter((d) => d.clinic_members?.status === 'aktif')
      .map((d) => ({ id: d.member_id, name: d.clinic_members!.display_name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'tr')),
    doctorColors: Object.fromEntries(
      (doctorRows.data ?? [])
        .filter((d) => d.clinic_members?.calendar_color != null)
        .map((d) => [d.member_id, d.clinic_members!.calendar_color!]),
    ),
    chairs: (chairRows.data ?? []).map((ch) => ({ id: ch.id, name: ch.name })),
    doctorPlans: Object.fromEntries(
      (planRows.data ?? []).map((p) => {
        const toMin = (t: string | null) => (t ? timeToMinutes(t.slice(0, 5)) : null);
        const hours: DoctorPlan['hours'] = {};
        for (const h of p.doctor_hours ?? []) {
          hours[h.weekday] = { start: toMin(h.starts)!, end: toMin(h.ends)! };
        }
        const plan: DoctorPlan = {
          defaultChairId: p.default_chair_id,
          breakStart: toMin(p.break_start),
          breakEnd: toMin(p.break_end),
          hours,
        };
        return [p.member_id, plan];
      }),
    ),
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [authSession, setAuthSession] = useState<Session | null | undefined>(undefined);
  const [version, setVersion] = useState(0);
  // Şifre yenileme sürerken (kod doğrulandı, yeni şifre henüz kaydedilmedi) uygulama açılmaz
  const [recovering, setRecovering] = useState(false);
  // Yüklenen klinik oturumu, hangi kullanıcı/yükleme için olduğu bilgisiyle saklanır.
  const [loaded, setLoaded] = useState<{ key: string; state: SessionState } | null>(null);

  useEffect(() => {
    if (supabaseConfigError) return;
    supabase.auth.getSession().then(({ data }) => setAuthSession(data.session));
    // Not: bu geri çağırmanın içinde başka bir Supabase çağrısı yapılmıyor; yükleme aşağıdaki effect'te.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) =>
      setAuthSession(session),
    );
    return () => sub.subscription.unsubscribe();
  }, []);

  const userId = authSession?.user.id;
  const email = authSession?.user.email ?? '';
  const loadKey = `${userId}:${version}`;

  useEffect(() => {
    if (supabaseConfigError || !userId) return;
    let active = true;
    loadClinicSession(userId, email)
      .then((s) => active && setLoaded({ key: loadKey, state: s }))
      .catch(
        (e) =>
          active &&
          setLoaded({
            key: loadKey,
            state: { status: 'error', message: e instanceof Error ? e.message : 'Bilinmeyen hata' },
          }),
      );
    return () => {
      active = false;
    };
    // authSession nesnesi her token yenilemede değişir; yalnızca kullanıcı değişince yeniden yükle.
  }, [userId, email, loadKey]);

  // Durum, efektte atanmak yerine buradan türetilir.
  const authLoading = authSession === undefined;
  const state = useMemo<SessionState>(
    () =>
      supabaseConfigError
        ? { status: 'error', message: supabaseConfigError }
        : authLoading
          ? { status: 'loading' }
          : !userId || recovering
            ? { status: 'signedOut' }
            : loaded?.key === loadKey
              ? loaded.state
              : // Aynı kullanıcı için yeniden yüklerken (reload) eski bilgi gösterilmeye devam eder;
                // yoksa ekranlar kapanıp uygulama Ana Sayfa'ya dönerdi.
                loaded && loaded.key.startsWith(`${userId}:`) && loaded.state.status === 'ready'
                ? loaded.state
                : { status: 'loading' },
    [authLoading, userId, loaded, loadKey, recovering],
  );

  const signIn = useCallback(async (mail: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: mail.trim(), password });
    if (!error) return null;
    if (error.message.toLowerCase().includes('invalid login credentials'))
      return 'E-posta veya şifre hatalı.';
    return toAppError(error, 'Giriş yapılamadı.').message;
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const requestPasswordCode = useCallback(async (mail: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(mail.trim());
    // Kayıtlı olmayan e-postada da aynı yanıt verilir (kimin hesabı olduğu belli olmasın)
    if (!error) return null;
    if (error.status === 429 || /rate limit|seconds/i.test(error.message))
      return 'Çok sık kod istendi. Biraz bekleyip yeniden deneyin.';
    return toAppError(error, 'Kod gönderilemedi.').message;
  }, []);

  const resetPassword = useCallback(
    async (mail: string, code: string, password: string) => {
      setRecovering(true);
      // Kod daha önce doğrulandıysa (ör. şifre kurala uymadığı için yeniden deneniyorsa) atlanır
      if (!authSession) {
        const { error } = await supabase.auth.verifyOtp({
          email: mail.trim(),
          token: code.trim(),
          type: 'recovery',
        });
        if (error) {
          setRecovering(false);
          return /expired|invalid/i.test(error.message)
            ? 'Kod hatalı ya da süresi dolmuş. Yeni kod isteyebilirsiniz.'
            : toAppError(error, 'Kod doğrulanamadı.').message;
        }
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        if (/different from the old/i.test(error.message))
          return 'Yeni şifre eskisiyle aynı olamaz.';
        if (/weak|least|characters/i.test(error.message))
          return 'Şifre en az 10 karakter olmalı, harf ve rakam içermeli.';
        return toAppError(error, 'Şifre kaydedilemedi.').message;
      }
      setRecovering(false);
      return null;
    },
    [authSession],
  );

  const cancelPasswordReset = useCallback(async () => {
    if (recovering) await supabase.auth.signOut();
    setRecovering(false);
  }, [recovering]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  const value = useMemo(
    () => ({
      state,
      signIn,
      signOut,
      requestPasswordCode,
      resetPassword,
      cancelPasswordReset,
      reload,
    }),
    [state, signIn, signOut, requestPasswordCode, resetPassword, cancelPasswordReset, reload],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession, SessionProvider içinde kullanılmalı.');
  return ctx;
}

/** Giriş yapılmış ve kliniği yüklenmiş oturum. Yalnızca erişim kapısının içindeki ekranlarda. */
export function useClinicSession() {
  const { state } = useSession();
  if (state.status !== 'ready') throw new Error('Klinik oturumu hazır değil.');
  const can = (perm: Permission) => state.permissions.has(perm);
  return { ...state, can };
}

export const roleLabels: Record<ClinicRole, string> = {
  sahip: 'Sahip',
  yonetici: 'Yönetici',
  hekim: 'Hekim',
  resepsiyonist: 'Resepsiyon',
  asistan: 'Asistan',
  ekran: 'Mesai Ekranı',
  muhasebe: 'Muhasebe',
};
