/**
 * Takvimin "Gün" görünümü: her koltuk için bir sütun, açılıştan kapanışa saat ızgarası.
 * Randevular başlangıç saatine ve süresine göre konumlanan bloklar olarak çizilir.
 * Boş yarım saatlik dilime dokunmak yeni randevu formunu o günle açar.
 */

import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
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
import type { ClinicInfo, StaffRef } from '@/features/session/session-context';
import { minutesToTime, nowLocalDateTime, timeToMinutes } from '@/lib/dates';

import type { Appointment, AppointmentStatus } from './types';
import { appointmentTitle, timeRange } from './utils';

/** Yarım saatlik dilim 44 px: dokunma hedefi en az 44 px olsun diye. */
const SLOT_MIN = 30;
const SLOT_HEIGHT = 44;
const PX_PER_MIN = SLOT_HEIGHT / SLOT_MIN;
const GUTTER = 56;
const COLUMN_MIN_WIDTH = 150;

type BlockLook = { bg: string; border: string; accent: string; text: string; label?: string };

const looks: Record<AppointmentStatus, BlockLook> = {
  onaylandi: {
    bg: '#EEF1F0',
    border: Colors.border,
    accent: Colors.textSecondary,
    text: Colors.text,
  },
  bekliyor: {
    bg: Colors.warningSoft,
    border: '#F5D9B5',
    accent: Colors.warning,
    text: Colors.text,
    label: 'Teyit bekliyor',
  },
  tamamlandi: {
    bg: Colors.successSoft,
    border: '#BFE3CC',
    accent: Colors.success,
    text: Colors.text,
    label: 'Tamamlandı',
  },
  iptal: {
    bg: Colors.surface,
    border: Colors.textMuted,
    accent: 'transparent',
    text: Colors.textMuted,
    label: 'boşaldı',
  },
  gelmedi: {
    bg: Colors.background,
    border: Colors.border,
    accent: Colors.textMuted,
    text: Colors.textMuted,
    label: 'Gelmedi',
  },
};

/** Webde iptal bloğu çizgili zeminle gösterilir (yerelde düz zemin). */
const stripes: ViewStyle =
  Platform.OS === 'web'
    ? ({
        backgroundImage:
          'repeating-linear-gradient(135deg, rgba(107,119,129,0.10) 0 6px, transparent 6px 12px)',
      } as unknown as ViewStyle)
    : {};

/** Dakikada bir yenilenen "şu an" (klinik yerel). */
function useNowLocal() {
  const [now, setNow] = useState(() => nowLocalDateTime());
  useEffect(() => {
    const t = setInterval(() => setNow(nowLocalDateTime()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function DayBoard({
  day,
  appointments,
  chairs,
  clinic,
  canWrite,
  onSlotPress,
}: {
  /** Gün anahtarı 'YYYY-AA-GG' */
  day: string;
  /** Yalnızca bu güne ait randevular */
  appointments: Appointment[];
  chairs: StaffRef[];
  clinic: ClinicInfo;
  canWrite: boolean;
  onSlotPress: (start: string) => void;
}) {
  const now = useNowLocal();
  const isToday = now.slice(0, 10) === day;
  const nowMin = timeToMinutes(now.slice(11));
  const totalMin = Math.max(clinic.closeMin - clinic.openMin, SLOT_MIN);
  const height = totalMin * PX_PER_MIN;

  const slots = useMemo(() => {
    const out: number[] = [];
    for (let m = clinic.openMin; m < clinic.closeMin; m += SLOT_MIN) out.push(m);
    return out;
  }, [clinic.openMin, clinic.closeMin]);

  const byChair = useMemo(() => {
    const map = new Map<string, Appointment[]>(chairs.map((c) => [c.id, []]));
    // İptaller önce çizilir; aynı saate verilen yeni randevu üstte görünür.
    const sorted = [...appointments].sort(
      (a, b) => Number(b.status === 'iptal') - Number(a.status === 'iptal'),
    );
    for (const a of sorted) map.get(a.chairId)?.push(a);
    return map;
  }, [appointments, chairs]);

  /** Koltuk listesinde olmayan (ör. pasif) koltuktaki randevular için ek sütun. */
  const columns = useMemo(() => {
    const extra = new Map<string, StaffRef>();
    for (const a of appointments) {
      if (!byChair.has(a.chairId)) extra.set(a.chairId, { id: a.chairId, name: a.chairName });
    }
    return [...chairs, ...extra.values()];
  }, [appointments, byChair, chairs]);

  const showNow = isToday && nowMin >= clinic.openMin && nowMin <= clinic.closeMin;
  const nowTop = (nowMin - clinic.openMin) * PX_PER_MIN;

  if (columns.length === 0) {
    return <Text style={styles.empty}>Klinikte tanımlı koltuk yok.</Text>;
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.scrollContent}>
      <View style={[styles.board, { minWidth: GUTTER + columns.length * COLUMN_MIN_WIDTH }]}>
        {/* Sütun başlıkları */}
        <View style={styles.headerRow}>
          <View style={{ width: GUTTER }} />
          {columns.map((c) => {
            const count = (byChair.get(c.id) ?? appointments.filter((a) => a.chairId === c.id))
              .length;
            return (
              <View key={c.id} style={styles.columnHeader}>
                <Text style={styles.columnTitle} numberOfLines={1}>
                  {c.name}
                </Text>
                <Text style={styles.columnCount}>{count} randevu</Text>
              </View>
            );
          })}
        </View>

        <View style={[styles.grid, { height }]}>
          {/* Saat etiketleri */}
          <View style={{ width: GUTTER, height }}>
            {slots.map((m) =>
              m % 60 === 0 ? (
                <Text
                  key={m}
                  style={[styles.hourLabel, { top: (m - clinic.openMin) * PX_PER_MIN - 7 }]}>
                  {minutesToTime(m)}
                </Text>
              ) : null,
            )}
          </View>

          {columns.map((c) => {
            const items = byChair.get(c.id) ?? appointments.filter((a) => a.chairId === c.id);
            return (
              <View key={c.id} style={[styles.column, { height }]}>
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
                  if (!canWrite || past) return <View key={m} style={slotStyle} />;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => onSlotPress(start)}
                      accessibilityRole="button"
                      accessibilityLabel={`${c.name}, ${minutesToTime(m)} için randevu ekle`}
                      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                        slotStyle,
                        (pressed || hovered) && styles.slotActive,
                      ]}
                    />
                  );
                })}

                {/* Randevu blokları (dilimlerin kardeşi; iç içe Pressable yok) */}
                {items.map((a) => (
                  <AppointmentBlock key={a.id} appointment={a} openMin={clinic.openMin} />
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
    </ScrollView>
  );
}

function AppointmentBlock({
  appointment: a,
  openMin,
}: {
  appointment: Appointment;
  openMin: number;
}) {
  const router = useRouter();
  const look = looks[a.status];
  const startMin = timeToMinutes(a.start.slice(11, 16));
  const top = Math.max(0, (startMin - openMin) * PX_PER_MIN);
  const blockHeight = Math.max(a.durationMin * PX_PER_MIN - 2, 22);
  const compact = blockHeight < 50;
  const cancelled = a.status === 'iptal';
  const label = look.label ?? '';

  return (
    <Pressable
      onPress={() =>
        router.push({ pathname: '/takvim/[id]', params: { id: a.id } }, { withAnchor: true })
      }
      accessibilityRole="link"
      accessibilityLabel={`${timeRange(a)} ${a.patientName}${label ? `, ${label}` : ''}`}
      style={({ pressed }) => [
        styles.block,
        {
          top,
          height: blockHeight,
          backgroundColor: look.bg,
          borderColor: look.border,
          borderLeftColor: cancelled ? look.border : look.accent,
        },
        cancelled && styles.blockCancelled,
        cancelled && stripes,
        a.status === 'gelmedi' && styles.blockMuted,
        pressed && { opacity: 0.7 },
      ]}>
      <View style={styles.blockTop}>
        <Text style={[styles.blockTime, { color: look.text }]} numberOfLines={1}>
          {compact ? a.start.slice(11, 16) : timeRange(a)}
        </Text>
        {label && !compact ? (
          <Text
            style={[styles.blockStatus, { color: cancelled ? Colors.textSecondary : look.accent }]}
            numberOfLines={1}>
            {label}
          </Text>
        ) : null}
      </View>
      {cancelled ? (
        compact ? null : (
          <Text style={[styles.blockName, styles.strike, { color: look.text }]} numberOfLines={1}>
            {a.patientName}
          </Text>
        )
      ) : (
        <>
          <Text style={[styles.blockName, { color: look.text }]} numberOfLines={1}>
            {a.patientName}
          </Text>
          {blockHeight >= 66 ? (
            <Text style={styles.blockMeta} numberOfLines={1}>
              {appointmentTitle(a)} · {a.doctorName}
            </Text>
          ) : null}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scrollContent: { flexGrow: 1 },
  board: { flexGrow: 1 },
  empty: { fontSize: 14, color: Colors.textSecondary },
  headerRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingBottom: Spacing.sm,
    marginBottom: Spacing.md,
  },
  columnHeader: { flex: 1, minWidth: COLUMN_MIN_WIDTH, paddingHorizontal: Spacing.sm, gap: 2 },
  columnTitle: { fontSize: 14, fontFamily: Fonts.headingSemi, color: Colors.text },
  columnCount: { fontSize: 12, color: Colors.textMuted, fontVariant: ['tabular-nums'] },
  grid: { flexDirection: 'row', position: 'relative' },
  hourLabel: {
    position: 'absolute',
    left: 0,
    width: GUTTER - Spacing.sm,
    textAlign: 'right',
    fontSize: 12,
    color: Colors.textMuted,
    fontFamily: Fonts.bodyMedium,
    fontVariant: ['tabular-nums'],
  },
  column: {
    flex: 1,
    minWidth: COLUMN_MIN_WIDTH,
    position: 'relative',
    borderLeftWidth: 1,
    borderLeftColor: Colors.border,
  },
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
  block: {
    position: 'absolute',
    left: 4,
    right: 4,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderLeftWidth: 3,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    overflow: 'hidden',
    gap: 1,
  },
  blockCancelled: { borderStyle: 'dashed', borderLeftWidth: 1 },
  blockMuted: { opacity: 0.7 },
  blockTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  blockTime: {
    fontSize: 12,
    fontFamily: Fonts.bodySemi,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  blockStatus: { fontSize: 11, fontFamily: Fonts.bodySemi, marginLeft: 'auto' },
  blockName: { fontSize: 13, fontFamily: Fonts.bodySemi },
  blockMeta: { fontSize: 12, color: Colors.textSecondary },
  strike: { textDecorationLine: 'line-through' },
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
