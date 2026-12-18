/**
 * Takvimin "Gün" görünümü: açılıştan kapanışa saat ızgarası.
 *  - Sütunlar: her hekim (varsayılan), her koltuk ya da tek sütun ("Tümü"; aynı saate düşen
 *    randevular yan yana bölünür).
 *  - Bloklar hekimin renginde; durum, hasta adının yanındaki simgeden anlaşılır
 *    (iptal: kesik kenar ve üstü çizili ad).
 *  - Hekim sütununda hekimin çalışmadığı/izinli olduğu saatler taralı gösterilir; başlıkta
 *    baş harf rozeti ve "N randevu" ya da "İzinli" yazar.
 * Boş yarım saatlik dilime dokunmak yeni randevu formunu o gün ve saatle açar.
 * 3 Gün görünümü (multi-day-board) buradaki blok, şerit ve ölçüleri kullanır.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';

import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import type { ClinicInfo, DoctorPlan, StaffRef } from '@/features/session/session-context';
import { minutesToTime, nowLocalDateTime, timeToMinutes } from '@/lib/dates';

import { doctorDay, doctorDayLabel, offBlocks } from './availability';
import { doctorInitials, useDoctorColors, type DoctorColor } from './doctor-colors';
import type { DoctorLeave } from './leaves';
import type { Appointment, AppointmentStatus } from './types';
import { appointmentTitle, statusLabels, timeRange } from './utils';

/** Yarım saatlik dilim 44 px: dokunma hedefi en az 44 px olsun diye. */
export const SLOT_MIN = 30;
export const SLOT_HEIGHT = 44;
export const PX_PER_MIN = SLOT_HEIGHT / SLOT_MIN;
export const GUTTER = 52;
const COLUMN_MIN_WIDTH = 150;
/** Bloktaki bir satırın yaklaşık yüksekliği (satır sayısını blok boyuna göre seçmek için) */
const LINE = 15;

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Durum simgesi (renk hekimden gelir; iptal/gelmedi gri) */
export const statusIcons: Record<AppointmentStatus, IconName> = {
  bekliyor: 'time-outline',
  onaylandi: 'checkmark-circle',
  tamamlandi: 'checkmark-done-circle',
  gelmedi: 'close-circle-outline',
  iptal: 'close',
};

/** Webde taralı zemin (yerelde düz gri). */
export const offStripes: ViewStyle =
  Platform.OS === 'web'
    ? ({
        backgroundImage:
          'repeating-linear-gradient(135deg, rgba(107,119,129,0.08) 0 6px, transparent 6px 12px)',
      } as unknown as ViewStyle)
    : {};

/** Takvim sütunları: hekime göre, koltuğa göre ya da tek sütun */
export type ColumnMode = 'hekim' | 'koltuk' | 'tumu';

type OffBlock = { start: number; end: number; label: string };

type Column = {
  id: string;
  name: string;
  /** Hekim sütunuysa rengi (başlıktaki rozet) */
  color?: DoctorColor;
  /** Hekim gün boyu izinli/çalışmıyor: başlıkta sayı yerine bu yazar */
  offAll?: string;
  /** Hekimin o günkü çalışma saati ("09:00–18:00") */
  hours?: string;
  off: OffBlock[];
  items: Appointment[];
};

/** Dakikada bir yenilenen "şu an" (klinik yerel). */
export function useNowLocal() {
  const [now, setNow] = useState(() => nowLocalDateTime());
  useEffect(() => {
    const t = setInterval(() => setNow(nowLocalDateTime()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/**
 * Aynı saate düşen randevuları yan yana şeritlere böler. İptaller şerit açmaz
 * (yeni randevu boşalan saatin üstüne çizilir).
 */
export function layoutLanes(items: Appointment[]) {
  const out = new Map<string, { lane: number; lanes: number }>();
  const startOf = (a: Appointment) => timeToMinutes(a.start.slice(11, 16));
  const active = items
    .filter((a) => a.status !== 'iptal')
    .sort((a, b) => startOf(a) - startOf(b) || b.durationMin - a.durationMin);
  let cluster: { a: Appointment; lane: number; end: number }[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes = cluster.reduce((m, c) => Math.max(m, c.lane + 1), 1);
    for (const c of cluster) out.set(c.a.id, { lane: c.lane, lanes });
    cluster = [];
  };
  for (const a of active) {
    const s = startOf(a);
    if (s >= clusterEnd) {
      flush();
      clusterEnd = -1;
    }
    let lane = 0;
    while (cluster.some((c) => c.lane === lane && c.end > s)) lane++;
    cluster.push({ a, lane, end: s + a.durationMin });
    clusterEnd = Math.max(clusterEnd, s + a.durationMin);
  }
  flush();
  for (const a of items) if (!out.has(a.id)) out.set(a.id, { lane: 0, lanes: 1 });
  return out;
}

/** Hekim rengi + baş harf rozeti */
export function DoctorBadge({
  name,
  color,
  size = 22,
}: {
  name: string;
  color: DoctorColor;
  size?: number;
}) {
  return (
    <View
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color.bg,
          borderColor: color.fg,
        },
      ]}>
      <Text style={[styles.badgeText, { color: color.fg, fontSize: size <= 18 ? 8 : 10 }]}>
        {doctorInitials(name)}
      </Text>
    </View>
  );
}

export function DayBoard({
  day,
  appointments,
  chairs,
  doctors,
  doctorPlans,
  leaves = [],
  mode,
  clinic,
  canWrite,
  onSlotPress,
  hidden,
  stickyHeader = false,
}: {
  /** Gün anahtarı 'YYYY-AA-GG' */
  day: string;
  /** Yalnızca bu güne ait randevular */
  appointments: Appointment[];
  chairs: StaffRef[];
  /** Aktif hekimler */
  doctors: StaffRef[];
  doctorPlans: Record<string, DoctorPlan>;
  /** Onaylı izinler (hekim sütununda taralı "İzinli") */
  leaves?: DoctorLeave[];
  mode: ColumnMode;
  clinic: ClinicInfo;
  canWrite: boolean;
  /** `columnId`: hekim modunda hekim üye kimliği, koltuk modunda koltuk kimliği, tek sütunda '' */
  onSlotPress: (start: string, columnId: string) => void;
  /** Gizlenen hekimler (sütunları ve randevuları görünmez) */
  hidden?: Set<string>;
  /** Webde sütun başlıkları kaydırırken üstte kalsın */
  stickyHeader?: boolean;
}) {
  const now = useNowLocal();
  const [width, setWidth] = useState(0);
  const colorOf = useDoctorColors();
  const isToday = now.slice(0, 10) === day;
  const nowMin = timeToMinutes(now.slice(11));
  const totalMin = Math.max(clinic.closeMin - clinic.openMin, SLOT_MIN);
  const height = totalMin * PX_PER_MIN;

  const slots = useMemo(() => {
    const out: number[] = [];
    for (let m = clinic.openMin; m < clinic.closeMin; m += SLOT_MIN) out.push(m);
    return out;
  }, [clinic.openMin, clinic.closeMin]);

  const visible = useMemo(
    () => (hidden?.size ? appointments.filter((a) => !hidden.has(a.doctorMemberId)) : appointments),
    [appointments, hidden],
  );

  const columns = useMemo<Column[]>(() => {
    const appointments = visible;
    if (mode === 'tumu') return [{ id: '', name: 'Tüm randevular', off: [], items: appointments }];
    const byDoctor = mode === 'hekim';
    const base = byDoctor ? doctors : chairs;
    const keyOf = (a: Appointment) => (byDoctor ? a.doctorMemberId : a.chairId);
    const map = new Map<string, Appointment[]>(base.map((c) => [c.id, []]));
    // Listede olmayan (ör. pasif) hekim/koltuktaki randevular için ek sütun.
    const extra = new Map<string, StaffRef>();
    // İptaller önce çizilir; aynı saate verilen yeni randevu üstte görünür.
    const sorted = [...appointments].sort(
      (a, b) => Number(b.status === 'iptal') - Number(a.status === 'iptal'),
    );
    for (const a of sorted) {
      const key = keyOf(a);
      if (!map.has(key)) {
        map.set(key, []);
        extra.set(key, { id: key, name: byDoctor ? a.doctorName : a.chairName });
      }
      map.get(key)!.push(a);
    }
    const plain = (c: StaffRef): Column => ({ ...c, off: [], items: map.get(c.id) ?? [] });
    if (!byDoctor) return [...chairs, ...extra.values()].map(plain);
    return [
      ...doctors
        .filter((d) => !hidden?.has(d.id))
        .map((d): Column => {
          const dd = doctorDay(day, clinic, doctorPlans[d.id], leaves, d.id);
          return {
            ...plain(d),
            color: colorOf(d.id),
            offAll: dd.working ? undefined : dd.reason === 'izin' ? 'İzinli' : 'Çalışmıyor',
            hours: dd.working ? doctorDayLabel(dd) : undefined,
            off: offBlocks(dd, clinic),
          };
        }),
      ...[...extra.values()].map((c) => ({ ...plain(c), color: colorOf(c.id) })),
    ];
  }, [visible, chairs, clinic, colorOf, day, doctorPlans, doctors, leaves, mode, hidden]);

  const lanes = useMemo(() => (mode === 'tumu' ? layoutLanes(visible) : null), [visible, mode]);

  const showNow = isToday && nowMin >= clinic.openMin && nowMin <= clinic.closeMin;
  const nowTop = (nowMin - clinic.openMin) * PX_PER_MIN;

  if (mode !== 'tumu' && columns.length === 0) {
    return (
      <Text style={styles.empty}>
        {mode === 'hekim'
          ? hidden?.size
            ? 'Tüm hekimler gizli. Soldaki listeden hekim seçin.'
            : 'Klinikte tanımlı hekim yok.'
          : 'Klinikte tanımlı koltuk yok.'}
      </Text>
    );
  }

  const single = mode === 'tumu';
  const minWidth = single ? 0 : GUTTER + columns.length * COLUMN_MIN_WIDTH;
  // Sütunlar sığıyorsa yatay kaydırma yok (webde başlık böylece üstte sabit kalabilir)
  const needsScroll = !single && width > 0 && width < minWidth;
  const sticky = stickyHeader && Platform.OS === 'web' && !needsScroll;

  const board = (
    <View style={[styles.board, !single && { minWidth }]}>
      {/* Sütun başlıkları (tek sütunda gerek yok) */}
      {single ? null : (
        <View style={[styles.headerRow, sticky && (styles.sticky as ViewStyle)]}>
          <View style={{ width: GUTTER }} />
          {columns.map((c) => {
            const count = c.items.filter((a) => a.status !== 'iptal').length;
            const offOnly = c.offAll && count === 0;
            return (
              <View key={c.id} style={styles.columnHeader}>
                {c.color ? (
                  <DoctorBadge name={c.name} color={c.color} size={30} />
                ) : (
                  <View style={styles.chairIcon}>
                    <Ionicons name="medical-outline" size={15} color={Colors.textSecondary} />
                  </View>
                )}
                <View style={styles.columnText}>
                  <Text style={styles.columnTitle} numberOfLines={1}>
                    {c.name}
                  </Text>
                  <Text
                    style={[
                      styles.columnCount,
                      offOnly && c.offAll === 'İzinli' && styles.columnLeave,
                    ]}
                    numberOfLines={1}>
                    {offOnly ? c.offAll : `${count} randevu${c.hours ? ` · ${c.hours}` : ''}`}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      )}

      <View style={[styles.grid, { height }, single && styles.gridSingle]}>
        {/* Saat etiketleri: her yarım saat */}
        <View style={{ width: GUTTER, height }}>
          {slots.map((m) => (
            <Text
              key={m}
              style={[
                styles.hourLabel,
                m % 60 === 0 ? styles.hourLabelFull : styles.hourLabelHalf,
                { top: (m - clinic.openMin) * PX_PER_MIN - 7 },
              ]}>
              {minutesToTime(m)}
            </Text>
          ))}
        </View>

        {columns.map((c) => {
          const isOff = (m: number) => c.off.some((b) => m >= b.start && m < b.end);
          return (
            <View key={c.id || 'tumu'} style={[styles.column, { height }]}>
              {/* Boş dilimler (arka plan) */}
              {slots.map((m) => {
                const start = `${day}T${minutesToTime(m)}`;
                const past = start < now.slice(0, 16) && !(isToday && m + SLOT_MIN > nowMin);
                const slotStyle = [
                  styles.slot,
                  { top: (m - clinic.openMin) * PX_PER_MIN },
                  m % 60 === 0 && styles.slotHour,
                  past && styles.slotPast,
                ];
                if (!canWrite || past || isOff(m)) return <View key={m} style={slotStyle} />;
                return (
                  <Pressable
                    key={m}
                    onPress={() => onSlotPress(start, c.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${single ? '' : `${c.name}, `}${minutesToTime(m)} için randevu ekle`}
                    style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                      slotStyle,
                      (pressed || hovered) && styles.slotActive,
                    ]}
                  />
                );
              })}

              {/* Hekimin çalışmadığı saatler (dokunulmaz, randevuların altında) */}
              {c.off.map((b) => {
                const blockHeight = (b.end - b.start) * PX_PER_MIN;
                return (
                  <View
                    key={`${b.start}-${b.end}`}
                    pointerEvents="none"
                    style={[
                      styles.off,
                      offStripes,
                      { top: (b.start - clinic.openMin) * PX_PER_MIN, height: blockHeight },
                    ]}>
                    {blockHeight >= 18 ? (
                      <Text style={styles.offLabel} numberOfLines={1}>
                        {b.label}
                      </Text>
                    ) : null}
                  </View>
                );
              })}

              {/* Randevu blokları (dilimlerin kardeşi; iç içe Pressable yok) */}
              {c.items.map((a) => (
                <AppointmentBlock
                  key={a.id}
                  appointment={a}
                  openMin={clinic.openMin}
                  color={colorOf(a.doctorMemberId)}
                  show={mode === 'hekim' ? 'chair' : 'doctor'}
                  lane={lanes?.get(a.id)}
                />
              ))}
            </View>
          );
        })}

        {showNow ? (
          <View pointerEvents="none" style={[styles.nowLine, { top: nowTop }]}>
            <View style={styles.nowLabel}>
              <Text style={styles.nowLabelText}>{now.slice(11, 16)}</Text>
            </View>
            <View style={styles.nowRule} />
          </View>
        ) : null}
      </View>
    </View>
  );

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {needsScroll || (Platform.OS !== 'web' && !single) ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}>
          {board}
        </ScrollView>
      ) : (
        board
      )}
    </View>
  );
}

/**
 * Saat ızgarasındaki randevu bloğu (Gün ve 3 Gün). Yüksekliğine sığdığı kadar satır gösterir:
 * durum simgesi + hasta, hekim (ya da koltuk), işlem, idari not, "09:00 · 45 dk".
 */
export function AppointmentBlock({
  appointment: a,
  openMin,
  color,
  show,
  lane,
  compactName = false,
}: {
  appointment: Appointment;
  openMin: number;
  color: DoctorColor;
  /** İkinci satırda ne yazsın: hekim sütununda koltuk, diğerlerinde hekim */
  show: 'chair' | 'doctor';
  /** Yan yana bölünmüşse şeridi */
  lane?: { lane: number; lanes: number };
  /** Dar sütunda (3 Gün) yalnızca ad ve soyadın baş harfi */
  compactName?: boolean;
}) {
  const router = useRouter();
  const startMin = timeToMinutes(a.start.slice(11, 16));
  const top = Math.max(0, (startMin - openMin) * PX_PER_MIN);
  const blockHeight = Math.max(a.durationMin * PX_PER_MIN - 2, 22);
  const cancelled = a.status === 'iptal';
  const muted = cancelled || a.status === 'gelmedi';
  const ink = muted ? Colors.textMuted : Colors.text;
  const sub = muted ? Colors.textMuted : Colors.textSecondary;
  const accent = muted ? Colors.textMuted : color.fg;

  const parts = a.patientName.split(/\s+/);
  const name =
    compactName && parts.length > 1
      ? `${parts[0]} ${parts[parts.length - 1].charAt(0)}.`
      : a.patientName;

  // Sığan satır sayısı: ad her zaman, son satır saat; aradakiler sırayla
  const rows = Math.max(1, Math.floor((blockHeight - 8) / LINE));
  // Dar sütunda (3 Gün) hekim satırı yok: hekim bloğun renginden anlaşılır
  // Hekim sütununda koltuk saat satırında yazar; diğerlerinde hekim ayrı satırda
  const middle: ('who' | 'title' | 'note')[] = compactName
    ? ['title']
    : show === 'chair'
      ? ['title']
      : ['who', 'title'];
  if (a.deskNote && !compactName) middle.push('note');
  const shown = rows >= 2 ? middle.slice(0, rows - 2) : [];
  const showTime = rows >= 2;

  const width = lane ? 100 / lane.lanes : 100;
  const left = lane ? lane.lane * width : 0;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.blockWrap,
        { top, height: blockHeight, left: `${left}%`, width: `${width}%` },
      ]}>
      <Pressable
        onPress={() =>
          router.push({ pathname: '/takvim/[id]', params: { id: a.id } }, { withAnchor: true })
        }
        accessibilityRole="link"
        accessibilityLabel={`${timeRange(a)} ${a.patientName}, ${a.doctorName}, ${statusLabels[a.status]}`}
        style={({ pressed }) => [
          styles.block,
          {
            backgroundColor: cancelled ? Colors.surface : color.bg,
            borderLeftColor: cancelled ? Colors.border : color.fg,
          },
          cancelled && styles.blockCancelled,
          a.status === 'gelmedi' && styles.blockMuted,
          pressed && { opacity: 0.7 },
        ]}>
        <View style={styles.blockRow}>
          <Text
            style={[styles.blockName, { color: ink }, cancelled && styles.strike]}
            numberOfLines={1}>
            {name}
          </Text>
          <Ionicons
            name={statusIcons[a.status]}
            size={14}
            color={accent}
            style={styles.blockIcon}
          />
        </View>
        {shown.map((k) =>
          k === 'who' ? (
            show === 'doctor' ? (
              <View key={k} style={styles.blockRow}>
                <DoctorBadge name={a.doctorName} color={color} size={16} />
                <Text style={[styles.blockMeta, { color: sub }]} numberOfLines={1}>
                  {a.doctorName}
                </Text>
              </View>
            ) : (
              <Text key={k} style={[styles.blockMeta, { color: sub }]} numberOfLines={1}>
                {a.chairName}
              </Text>
            )
          ) : k === 'title' ? (
            <Text key={k} style={[styles.blockMeta, { color: sub }]} numberOfLines={1}>
              {appointmentTitle(a)}
            </Text>
          ) : (
            <View key={k} style={styles.blockRow}>
              <Ionicons name="document-text-outline" size={11} color={sub} />
              <Text style={[styles.blockMeta, { color: sub }]} numberOfLines={1}>
                {a.deskNote}
              </Text>
            </View>
          ),
        )}
        {showTime ? (
          <Text style={[styles.blockTime, { color: accent }]} numberOfLines={1}>
            {compactName
              ? a.start.slice(11, 16)
              : `${a.start.slice(11, 16)}–${minutesToTime(startMin + a.durationMin)}${show === 'chair' ? ` · ${a.chairName}` : ''}`}
          </Text>
        ) : null}
      </Pressable>
    </View>
  );
}

export const boardStyles = StyleSheet.create({
  hourLabel: {
    position: 'absolute',
    left: 0,
    width: GUTTER - Spacing.sm,
    textAlign: 'right',
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  hourLabelFull: { color: Colors.textSecondary, fontFamily: Fonts.bodySemi },
  hourLabelHalf: { color: Colors.textMuted, fontFamily: Fonts.body, fontSize: 11 },
  slot: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: SLOT_HEIGHT,
    borderTopWidth: 1,
    borderTopColor: '#EEF1F0',
  },
  slotHour: { borderTopColor: Colors.border },
  slotPast: { backgroundColor: '#FAFBFA' },
  slotActive: { backgroundColor: Colors.primarySoft },
  off: {
    position: 'absolute',
    left: 0,
    right: 0,
    backgroundColor: '#F1F3F2',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.sm,
    overflow: 'hidden',
  },
  offLabel: { fontSize: 11, fontFamily: Fonts.bodyMedium, color: Colors.textMuted },
  nowLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: -9,
    zIndex: 5,
  },
  nowLabel: {
    width: GUTTER - 4,
    alignItems: 'center',
    backgroundColor: Colors.danger,
    borderRadius: Radius.pill,
    paddingVertical: 2,
  },
  nowLabelText: {
    fontSize: 11,
    color: '#FFFFFF',
    fontFamily: Fonts.bodySemi,
    fontVariant: ['tabular-nums'],
  },
  nowRule: { flex: 1, height: 2, backgroundColor: Colors.danger },
});

const styles = StyleSheet.create({
  ...boardStyles,
  scrollContent: { flexGrow: 1 },
  board: { flexGrow: 1 },
  empty: { fontSize: 14, color: Colors.textSecondary },
  headerRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    marginBottom: Spacing.md,
    backgroundColor: Colors.surface,
  },
  sticky: { position: 'sticky', top: 0, zIndex: 10 } as unknown as ViewStyle,
  columnHeader: {
    flex: 1,
    minWidth: COLUMN_MIN_WIDTH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    borderLeftWidth: 1,
    borderLeftColor: Colors.border,
  },
  columnText: { flex: 1, minWidth: 0, gap: 1 },
  chairIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  columnTitle: {
    fontSize: 14,
    fontFamily: Fonts.headingSemi,
    color: Colors.text,
    flexShrink: 1,
  },
  columnCount: { fontSize: 12, color: Colors.textMuted, fontVariant: ['tabular-nums'] },
  columnLeave: { color: Colors.warning, fontFamily: Fonts.bodySemi },
  grid: { flexDirection: 'row', position: 'relative' },
  /** Başlık satırı yokken ilk saat etiketi kırpılmasın */
  gridSingle: { marginTop: Spacing.sm },
  column: {
    flex: 1,
    minWidth: COLUMN_MIN_WIDTH,
    position: 'relative',
    borderLeftWidth: 1,
    borderLeftColor: Colors.border,
  },
  badge: { borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: Fonts.bodyBold },
  blockWrap: { position: 'absolute', paddingHorizontal: 3, paddingVertical: 1 },
  block: {
    flex: 1,
    borderRadius: 8,
    borderLeftWidth: 3,
    paddingLeft: 8,
    paddingRight: 6,
    paddingVertical: 4,
    overflow: 'hidden',
    gap: 1,
  },
  blockCancelled: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderStyle: 'dashed',
    borderColor: Colors.border,
  },
  blockIcon: { marginLeft: 'auto' },
  blockMuted: { opacity: 0.75 },
  blockRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0 },
  blockName: { fontSize: 13, fontFamily: Fonts.bodySemi, flexShrink: 1 },
  blockMeta: { fontSize: 11, fontFamily: Fonts.body, flexShrink: 1 },
  blockTime: { fontSize: 11, fontFamily: Fonts.bodySemi, fontVariant: ['tabular-nums'] },
  strike: { textDecorationLine: 'line-through' },
});
