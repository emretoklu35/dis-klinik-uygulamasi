/**
 * Ana Sayfa.
 * Yerleşim: karşılama kartı (hafta şeridi + özet), bilgi bandı, hasta akışı (bugün),
 * hızlı işlemler.
 * Veri mevcut kancalardan gelir (randevu, görev); burada kopyalanmaz.
 * Telefonda alt sekme çubuğu, geniş webde sol menü aynen korunur (_layout.tsx).
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter, type Href } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Colors, Fonts, MaxContentWidth, Spacing } from '@/constants/theme';
import { useAppointmentsRange } from '@/features/appointments/hooks';
import type { Appointment } from '@/features/appointments/types';
import { flowStage } from '@/features/flow/flow';
import { InboxStrip } from '@/features/flow/home-panels';
import { PatientFlow } from '@/features/flow/patient-flow';
import { MediaHomeCard } from '@/features/radiographs/media-home-card';
import {
  useClinicSession,
  type ClinicRole,
  type Permission,
} from '@/features/session/session-context';
import { useStockItems } from '@/features/stock/stock';
import { useUnreadCount } from '@/features/notifications/notifications';
import { useTasks } from '@/features/tasks/tasks';
import { BirthdayStrip } from '@/features/team/birthday-strip';
import { SubscriptionBanner } from '@/features/subscription/components';
import { PhotoViewer } from '@/features/team/photo-viewer';
import { useMemberPhoto } from '@/features/team/photos';
import { FROM_HOME } from '@/hooks/use-home-back';
import { useIsWideLayout } from '@/hooks/use-is-wide-layout';
import { isLocalBackend } from '@/lib/supabase';
import {
  addDays,
  formatDayLong,
  fromDateKey,
  isoWeekday,
  nowLocalDateTime,
  startOfWeek,
  todayKey,
  weekDayShort,
} from '@/lib/dates';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Görseldeki yumuşak kart gölgesi (iOS/web: shadow*, Android: elevation) */
const softShadow: ViewStyle = Platform.select<ViewStyle>({
  android: { elevation: 2 },
  default: {
    shadowColor: '#1B2A4A',
    shadowOpacity: 0.06,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
});

function initialsOf(name: string) {
  const parts = name
    .replace(/^(Dr\.|Dt\.)\s*/i, '')
    .split(/\s+/)
    .filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toLocaleUpperCase('tr-TR') || '?';
}

/** Klinik saatine göre: sabah "Günaydın", öğleden sonra "İyi günler", akşam "İyi akşamlar" */
function greeting() {
  const h = Number(nowLocalDateTime().slice(11, 13));
  if (h < 12) return 'Günaydın';
  if (h < 18) return 'İyi günler';
  return 'İyi akşamlar';
}

// ----------------------------------------------------------------------------
// Karşılama kartı parçaları
// ----------------------------------------------------------------------------
function Stat({
  icon,
  color,
  value,
  label,
  onPress,
}: {
  icon: IconName;
  color: string;
  value: number;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${value} ${label}, ayrıntıyı aç`}
      style={({ pressed, hovered }) => [styles.stat, (pressed || hovered) && { opacity: 0.7 }]}>
      <Ionicons name={icon} size={24} color={color} />
      <View>
        <Text style={styles.statValue}>{value}</Text>
        <Text style={styles.statLabel}>{label}</Text>
      </View>
    </Pressable>
  );
}

// ----------------------------------------------------------------------------
// Randevu kartı
// ----------------------------------------------------------------------------
// ----------------------------------------------------------------------------
// Hızlı işlemler
// ----------------------------------------------------------------------------
type QuickKey =
  | 'yeniRandevu'
  | 'yeniHasta'
  | 'hastalar'
  | 'takvimim'
  | 'gorevVer'
  | 'performans'
  | 'gunum'
  | 'aranacaklar'
  | 'online'
  | 'kasa'
  | 'taksitler'
  | 'raporlar'
  | 'takip'
  | 'aktivite'
  | 'stok'
  | 'laboratuvar'
  | 'mesai'
  | 'izin'
  | 'ayarlar';

type QuickActionDef = {
  key: QuickKey;
  icon: IconName;
  label: string;
  tint: string;
  soft: string;
  href: Href;
  /** Birden fazla yetki verilirse herhangi biri yeterli */
  permission: Permission | Permission[];
};

const P = { tint: Colors.primary, soft: Colors.primarySoft };
const W = { tint: Colors.warning, soft: Colors.warningSoft };

const QUICK_CATALOG: Record<QuickKey, Omit<QuickActionDef, 'key'>> = {
  yeniRandevu: {
    icon: 'calendar-outline',
    label: 'Yeni Randevu',
    href: '/takvim/yeni',
    permission: 'randevu.yaz',
    ...P,
  },
  yeniHasta: {
    icon: 'person-add-outline',
    label: 'Yeni Hasta',
    href: '/hastalar/yeni',
    permission: 'hasta.temel.yaz',
    ...P,
  },
  hastalar: {
    icon: 'people-outline',
    label: 'Hastalar',
    href: '/hastalar',
    permission: 'hasta.temel.oku',
    ...P,
  },
  takvimim: {
    icon: 'today-outline',
    label: 'Takvim',
    href: '/takvim',
    permission: 'randevu.oku',
    ...P,
  },
  gorevVer: {
    icon: 'paper-plane-outline',
    label: 'Görevler',
    href: { pathname: '/gorevler', params: { sekme: 'verdiklerim' } },
    permission: 'gorev.yaz',
    ...P,
  },
  laboratuvar: {
    icon: 'flask-outline',
    label: 'Laboratuvar',
    href: { pathname: '/gorevler', params: { sekme: 'laboratuvar' } },
    permission: 'lab.takip',
    ...P,
  },
  performans: {
    icon: 'podium-outline',
    label: 'Performansım',
    href: '/raporlar/hekim',
    permission: ['rapor.oku', 'rapor.kendi'],
    ...W,
  },
  gunum: {
    icon: 'sunny-outline',
    label: 'Günüm',
    href: { pathname: '/gorevler', params: { sekme: 'gunum' } },
    permission: 'gorev.oku',
    ...P,
  },
  aranacaklar: {
    icon: 'call-outline',
    label: 'Aranacaklar',
    href: { pathname: '/gorevler', params: { sekme: 'aranacaklar' } },
    permission: 'randevu.yaz',
    ...P,
  },
  online: {
    icon: 'globe-outline',
    label: 'Online Talepler',
    href: '/takvim',
    permission: 'randevu.oku',
    ...P,
  },
  kasa: {
    icon: 'wallet-outline',
    label: 'Kasa · Ödeme Al',
    href: '/kasa',
    permission: 'kasa.oku',
    ...W,
  },
  taksitler: {
    icon: 'card-outline',
    label: 'Geciken Taksitler',
    href: '/raporlar/taksitler',
    permission: 'kasa.oku',
    ...W,
  },
  raporlar: {
    icon: 'bar-chart-outline',
    label: 'Raporlar',
    href: '/raporlar',
    permission: ['rapor.oku', 'rapor.kendi', 'kasa.oku'],
    ...W,
  },
  takip: {
    icon: 'analytics-outline',
    label: 'Görev Takibi',
    href: { pathname: '/gorevler', params: { sekme: 'takip' } },
    permission: 'denetim.oku',
    ...P,
  },
  aktivite: {
    icon: 'time-outline',
    label: 'Aktivite Akışı',
    href: '/aktivite',
    permission: 'klinik.oku',
    ...P,
  },
  stok: { icon: 'cube-outline', label: 'Stok', href: '/stok', permission: 'stok.oku', ...W },
  mesai: {
    icon: 'stopwatch-outline',
    label: 'Mesai',
    href: '/mesai',
    permission: 'mesai.kendi',
    ...P,
  },
  izin: {
    icon: 'airplane-outline',
    label: 'İzinler',
    href: '/izinler',
    // Her çalışan kendi iznini ister (muhasebe dahil); yalnızca klinik üyeliği yeter
    permission: 'klinik.oku',
    ...P,
  },
  ayarlar: {
    icon: 'settings-outline',
    label: 'Ayarlar',
    href: '/ayarlar',
    permission: 'klinik.oku',
    ...P,
  },
};

/**
 * Her rol yalnızca kendi işine ait kısayolları görür (yetkiler değişmez; yalnızca Ana Sayfa).
 * Birden fazla rolü olan kişi: önce yönetim, sonra diğer rolleri; en fazla 8 kutu.
 */
const ROLE_ACTIONS: { role: ClinicRole; keys: QuickKey[] }[] = [
  {
    role: 'sahip',
    keys: ['takip', 'raporlar', 'kasa', 'izin', 'stok', 'aktivite', 'yeniRandevu', 'mesai'],
  },
  {
    role: 'yonetici',
    keys: ['takip', 'raporlar', 'kasa', 'izin', 'stok', 'aktivite', 'yeniRandevu', 'mesai'],
  },
  {
    role: 'hekim',
    keys: ['takvimim', 'hastalar', 'gorevVer', 'performans', 'izin', 'stok', 'mesai', 'aktivite'],
  },
  {
    role: 'resepsiyonist',
    keys: [
      'yeniRandevu',
      'yeniHasta',
      'aranacaklar',
      'online',
      'kasa',
      'izin',
      'mesai',
      'aktivite',
    ],
  },
  {
    role: 'asistan',
    keys: ['gunum', 'laboratuvar', 'stok', 'hastalar', 'izin', 'mesai', 'aktivite'],
  },
  { role: 'muhasebe', keys: ['kasa', 'taksitler', 'raporlar', 'izin', 'mesai', 'aktivite'] },
];

/** Hızlı İşlemler bağlantısına `geri=ana` eklenir: açılan sayfanın geri oku Ana Sayfa'ya döner */
function fromHome(href: Href): Href {
  if (typeof href === 'string') return { pathname: href, params: FROM_HOME } as Href;
  return { ...href, params: { ...(href.params ?? {}), ...FROM_HOME } } as Href;
}

function quickActionsFor(roles: ClinicRole[], can: (p: Permission) => boolean) {
  const keys: QuickKey[] = [];
  for (const r of ROLE_ACTIONS) {
    if (!roles.includes(r.role)) continue;
    for (const k of r.keys) if (!keys.includes(k)) keys.push(k);
  }
  return keys
    .map((key): QuickActionDef => ({ key, ...QUICK_CATALOG[key] }))
    .filter((q) => ([] as Permission[]).concat(q.permission).some((p) => can(p)))
    .slice(0, 8);
}

function QuickAction({
  def,
  wide,
  count = 0,
}: {
  def: QuickActionDef;
  wide: boolean;
  /** Köşede kırmızı sayı (ör. stokta sorunlu malzeme); 0 ise gösterilmez */
  count?: number;
}) {
  const router = useRouter();
  return (
    // Hücre: tam 1/3 (genişte 1/4) genişlik + iç boşluk → her ekranda hizalı ızgara
    <View style={[styles.actionCell, wide && styles.actionCellWide]}>
      <Pressable
        onPress={() => router.push(fromHome(def.href), { withAnchor: true })}
        accessibilityRole="button"
        accessibilityLabel={count > 0 ? `${def.label}, ${count} uyarı` : def.label}
        style={({ pressed }) => [styles.action, softShadow, pressed && { opacity: 0.7 }]}>
        <View style={[styles.actionIcon, { backgroundColor: def.soft }]}>
          <Ionicons name={def.icon} size={26} color={def.tint} />
          {count > 0 ? (
            <View style={styles.count}>
              <Text style={styles.countText}>{count > 99 ? '99+' : count}</Text>
            </View>
          ) : null}
        </View>
        <Text
          style={styles.actionLabel}
          // Telefonda tek satır (gerekirse yazı küçülür); webde küçültme olmadığı için iki satır
          numberOfLines={Platform.OS === 'web' ? 2 : 1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}>
          {def.label}
        </Text>
      </Pressable>
    </View>
  );
}

// ----------------------------------------------------------------------------
// Ekran
// ----------------------------------------------------------------------------
export default function HomeScreen() {
  const router = useRouter();
  const isWide = useIsWideLayout();
  const { clinic, member, doctors, can, roles } = useClinicSession();
  const today = todayKey();
  const weekStart = startOfWeek(today);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)); // Pzt–Paz
  const [selected, setSelected] = useState(today);
  const { data: unread } = useUnreadCount();
  const photo = useMemberPhoto(member.id);
  const [photoOpen, setPhotoOpen] = useState(false);

  const { data: weekAppointments, reload: reloadAppointments } = useAppointmentsRange(
    weekDays[0],
    weekDays[6],
  );
  const { data: tasks } = useTasks();
  // Stok Yönetimi düğmesindeki sayı: kritik seviyede ya da son kullanma tarihi yaklaşan malzemeler
  const { data: stockItems } = useStockItems(can('stok.oku'));
  const stockAlerts = stockItems.filter((i) => i.active && (i.isCritical || i.expiringLot)).length;

  // Hekim kendi randevularını, diğer roller kliniğin tamamını görür
  const isDoctor = doctors.some((d) => d.id === member.id);
  const mine = (a: Appointment) => !isDoctor || a.doctorMemberId === member.id;
  const dayList = weekAppointments.filter((a) => a.start.startsWith(selected) && mine(a));
  const active = dayList.filter((a) => a.status !== 'iptal');
  const completed = dayList.filter((a) => a.status === 'tamamlandi').length;
  // Size atanmış, o güne ait açık görevler (bugün seçiliyse gecikenler de dahil) — Günüm ile aynı
  const dayTasks = tasks.filter(
    (t) =>
      !t.done &&
      t.assigneeId === member.id &&
      !!t.dueDate &&
      (selected === today ? t.dueDate <= today : t.dueDate === selected),
  ).length;
  const now = nowLocalDateTime();
  // Bugün: hasta akışında henüz uğurlanmamış herkes; diğer günler: saati gelmemiş randevular
  const remaining = active.filter(
    (a) =>
      (a.status === 'bekliyor' || a.status === 'onaylandi') &&
      (selected === today ? flowStage(a) !== 'cikti' : a.start >= now),
  ).length;
  const hasAppointments = (day: string) =>
    weekAppointments.some((a) => a.start.startsWith(day) && a.status !== 'iptal' && mine(a));

  const whose = isDoctor ? 'randevunuz' : 'randevu';
  const closed = !clinic.workingDays.includes(isoWeekday(selected));
  const banner = closed
    ? `${formatDayLong(selected)}: klinik kapalı.`
    : selected === today
      ? remaining > 0
        ? `Bugün ${remaining} ${whose} kaldı.`
        : active.length > 0
          ? 'Bugünün randevuları tamamlandı.'
          : 'Bugün randevu yok.'
      : `${formatDayLong(selected)}: ${active.length} ${whose}.`;

  // Rolüne göre kısayollar (ve yetkisi olanlar)
  const actions = quickActionsFor(roles, can);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={[styles.scroll, isWide && styles.scrollWide]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.inner}>
          {/* Doğum günü şeridi (yalnızca paylaşan kişi için, o gün) */}
          <BirthdayStrip />

          {/* Paket durumu (salt okunur, deneme sonu, ödeme gecikmesi; yoksa görünmez) */}
          <SubscriptionBanner />

          {/* 1–3. Karşılama kartı: profil, hafta şeridi, özet */}
          <View style={[styles.hero, softShadow]}>
            <View style={styles.heroTop}>
              <Pressable
                style={styles.avatar}
                disabled={!photo}
                onPress={() => setPhotoOpen(true)}
                accessibilityRole={photo ? 'imagebutton' : undefined}
                accessibilityLabel={photo ? 'Fotoğrafımı büyüt' : undefined}>
                {photo ? (
                  <Image source={{ uri: photo }} style={styles.avatarImage} />
                ) : (
                  <Text style={styles.avatarText}>{initialsOf(member.name)}</Text>
                )}
              </Pressable>
              <PhotoViewer
                uri={photoOpen ? (photo ?? null) : null}
                name={member.name}
                onClose={() => setPhotoOpen(false)}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.greet}>{greeting()}!</Text>
                <Text style={styles.name} numberOfLines={1}>
                  {member.name}
                </Text>
                <Text style={styles.clinic} numberOfLines={1}>
                  {clinic.name}
                </Text>
              </View>
              <Pressable
                onPress={() => router.push('/bildirimler')}
                accessibilityRole="button"
                accessibilityLabel={unread ? `Bildirimler, ${unread} yeni` : 'Bildirimler'}
                style={({ pressed }) => [styles.bell, pressed && { opacity: 0.7 }]}>
                <Ionicons name="notifications-outline" size={22} color="#E7EEEC" />
                {unread ? (
                  <View style={styles.bellBadge}>
                    <Text style={styles.bellBadgeText}>{unread > 99 ? '99+' : unread}</Text>
                  </View>
                ) : null}
              </Pressable>
            </View>

            <View style={styles.week}>
              {weekDays.map((d) => {
                const isSel = d === selected;
                const isToday = d === today;
                return (
                  <Pressable
                    key={d}
                    onPress={() => setSelected(d)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSel }}
                    accessibilityLabel={formatDayLong(d)}
                    style={[styles.day, isSel && styles.daySelected]}>
                    <Text style={[styles.dayName, isSel && styles.onPrimary]}>
                      {weekDayShort[isoWeekday(d) - 1]}
                    </Text>
                    <Text
                      style={[
                        styles.dayNum,
                        isSel && styles.onPrimary,
                        isToday && !isSel && { color: Colors.primary },
                      ]}>
                      {fromDateKey(d).getDate()}
                    </Text>
                    <View
                      style={[
                        styles.dot,
                        hasAppointments(d) && (isSel ? styles.dotOnPrimary : styles.dotActive),
                      ]}
                    />
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.stats}>
              <Stat
                icon="calendar-outline"
                color={Colors.primary}
                value={active.length}
                label="Randevular"
                onPress={() => router.push({ pathname: '/takvim', params: { gun: selected } })}
              />
              <View style={styles.statDivider} />
              <Stat
                icon="checkmark-circle-outline"
                color={Colors.success}
                value={completed}
                label="Tamamlanan"
                onPress={() => router.push({ pathname: '/takvim', params: { gun: selected } })}
              />
              <View style={styles.statDivider} />
              <Stat
                icon="clipboard-outline"
                color={Colors.warning}
                value={dayTasks}
                label="Görevler"
                onPress={() => router.push({ pathname: '/gorevler', params: { sekme: 'gunum' } })}
              />
            </View>
          </View>

          {/* 4. Bilgi bandı */}
          <View style={styles.banner}>
            <Ionicons name="information-circle-outline" size={22} color={Colors.primaryDeep} />
            <Text style={styles.bannerText}>{banner}</Text>
          </View>

          {/* Onay ve Hatırlatmalar şeridi (bekleyen iş yoksa görünmez) */}
          <InboxStrip />

          {/* 5. Bugün: hasta akışı (hekim kendi hastalarını görür ve çağırır) */}
          {selected === today && !closed ? (
            <PatientFlow
              appointments={weekAppointments.filter((a) => a.start.startsWith(today) && mine(a))}
              isDoctor={isDoctor}
              onChanged={reloadAppointments}
            />
          ) : null}

          {/* 6. Hızlı işlemler */}
          <Text style={styles.sectionTitle}>Hızlı İşlemler</Text>
          <View style={styles.actions}>
            {actions.map((q) => (
              <QuickAction
                key={q.key}
                def={q}
                wide={isWide}
                count={q.key === 'stok' ? stockAlerts : 0}
              />
            ))}
          </View>

          {/* Yalnızca dikkat gerektiren bir şey varsa görünür (inceleme, tekrar çekim) */}
          <View style={styles.alerts}>
            <MediaHomeCard />
          </View>

          {isLocalBackend ? (
            <Text style={styles.demo}>Bu ekrandaki tüm bilgiler sahte demo verisidir.</Text>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.lg, paddingBottom: Spacing.xxl },
  scrollWide: { padding: Spacing.xxl },
  inner: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.lg },

  // Karşılama kartı
  // Karşılama kartı: üstü koyu bant, altı beyaz (hafta şeridi + özet)
  hero: {
    backgroundColor: Colors.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.xl,
    backgroundColor: Colors.ink,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: Colors.inkSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 20, fontFamily: Fonts.heading, color: Colors.mint },
  avatarImage: { width: 56, height: 56, borderRadius: 16 },
  greet: { fontSize: 13, color: Colors.inkMuted },
  name: { fontSize: 22, fontFamily: Fonts.heading, color: '#FFFFFF', letterSpacing: -0.3 },
  clinic: { fontSize: 14, fontFamily: Fonts.bodyMedium, color: Colors.mint },
  bell: {
    width: 46,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#2A4256',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: Colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadgeText: { fontSize: 11, fontFamily: Fonts.bodySemi, color: '#FFFFFF' },

  week: {
    flexDirection: 'row',
    marginHorizontal: Spacing.md,
    marginTop: Spacing.md,
    padding: Spacing.xs,
    borderRadius: 18,
    backgroundColor: Colors.background,
    gap: 2,
  },
  day: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.md,
    borderRadius: 14,
    gap: 4,
  },
  daySelected: { backgroundColor: Colors.primary },
  dayName: { fontSize: 12, fontFamily: Fonts.bodyMedium, color: Colors.textSecondary },
  dayNum: { fontSize: 18, fontFamily: Fonts.bodySemi, color: Colors.text },
  onPrimary: { color: '#FFFFFF' },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'transparent' },
  dotActive: { backgroundColor: Colors.primary },
  dotOnPrimary: { backgroundColor: '#FFFFFF' },

  stats: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: Spacing.lg,
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.sm,
    backgroundColor: Colors.surface,
  },
  stat: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  statValue: {
    fontSize: 22,
    fontFamily: Fonts.heading,
    color: Colors.text,
    fontVariant: ['tabular-nums'],
  },
  statLabel: { fontSize: 12, color: Colors.textSecondary },
  statDivider: { width: 1, height: 36, backgroundColor: Colors.border },

  // Bilgi bandı
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md + 2,
    paddingHorizontal: Spacing.lg,
    borderRadius: 14,
    backgroundColor: Colors.primarySoft,
  },
  bannerText: {
    fontSize: 15,
    fontFamily: Fonts.bodyMedium,
    color: Colors.primaryDeep,
    flexShrink: 1,
  },

  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 18, fontFamily: Fonts.headingSemi, color: Colors.text },
  link: { color: Colors.primary, fontSize: 14, fontFamily: Fonts.bodySemi },

  // Randevu kartları
  tiles: { gap: Spacing.md, paddingRight: Spacing.lg, paddingBottom: Spacing.sm },
  tile: {
    width: 240,
    padding: Spacing.lg,
    gap: Spacing.sm,
    borderRadius: 18,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tileCancelled: { opacity: 0.55 },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  tileTime: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tileTimeText: {
    fontSize: 18,
    fontFamily: Fonts.heading,
    color: Colors.primary,
    fontVariant: ['tabular-nums'],
  },
  tilePatient: { fontSize: 17, fontFamily: Fonts.bodySemi, color: Colors.text },
  strike: { textDecorationLine: 'line-through' },
  tileType: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: Spacing.md,
    borderRadius: 8,
    backgroundColor: '#EEF1F0',
  },
  tileTypeText: { fontSize: 12, fontFamily: Fonts.bodySemi, color: '#3B4853' },
  tileDoctor: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: 2 },
  miniAvatar: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniAvatarText: { fontSize: 11, fontFamily: Fonts.bodyBold, color: Colors.primaryDeep },
  tileDoctorText: { fontSize: 14, color: Colors.textSecondary, flexShrink: 1 },
  empty: {
    padding: Spacing.lg,
    borderRadius: 18,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  emptyText: { fontSize: 14, color: Colors.textSecondary },

  // Hızlı işlemler
  actions: { flexDirection: 'row', flexWrap: 'wrap', margin: -Spacing.xs - 2 },
  actionCell: { width: '33.333%', padding: Spacing.xs + 2 },
  actionCellWide: { width: '25%' },
  action: {
    flex: 1,
    minHeight: 132,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xs,
    borderRadius: 18,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  actionIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    fontSize: 14,
    fontFamily: Fonts.bodySemi,
    color: Colors.text,
    textAlign: 'center',
  },
  count: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: 11,
    backgroundColor: Colors.danger,
    borderWidth: 2,
    borderColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { fontSize: 11, fontWeight: '700', color: '#FFFFFF' },

  alerts: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg },
  demo: { fontSize: 12, color: Colors.textMuted, textAlign: 'center' },
});
