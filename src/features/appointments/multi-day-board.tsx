/**
 * Takvimin "3 Gün" görünümü: art arda üç gün yan yana, açılıştan kapanışa saat ızgarası.
 * Bloklar hekimin renginde; aynı saate düşen randevular günün sütununda yan yana bölünür.
 * Kliniğin kapalı olduğu gün taralı "Kapalı gün" olarak görünür. Gizlenen hekimlerin
 * randevuları çizilmez.
 */

import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts, Spacing } from '@/constants/theme';
import type { ClinicInfo } from '@/features/session/session-context';
import { formatDayLong, fromDateKey, minutesToTime, timeToMinutes } from '@/lib/dates';

import { isWorkingDay } from './clinic';
import {
  AppointmentBlock,
  boardStyles,
  GUTTER,
  layoutLanes,
  offStripes,
  PX_PER_MIN,
  SLOT_MIN,
  useNowLocal,
} from './day-board';
import { useDoctorColors } from './doctor-colors';
import type { Appointment } from './types';

const dayShort = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

export function MultiDayBoard({
  days,
  byDay,
  hidden,
  clinic,
  canWrite,
  onSlotPress,
  onDayPress,
}: {
  /** Gösterilecek günler (genelde 3) */
  days: string[];
  byDay: Map<string, Appointment[]>;
  /** Gizlenen hekimler */
  hidden?: Set<string>;
  clinic: ClinicInfo;
  canWrite: boolean;
  onSlotPress: (start: string) => void;
  /** Gün başlığına dokununca (Gün görünümüne geçmek için) */
  onDayPress: (day: string) => void;
}) {
  const now = useNowLocal();
  const today = now.slice(0, 10);
  const nowMin = timeToMinutes(now.slice(11));
  const colorOf = useDoctorColors();
  const totalMin = Math.max(clinic.closeMin - clinic.openMin, SLOT_MIN);
  const height = totalMin * PX_PER_MIN;

  const slots = useMemo(() => {
    const out: number[] = [];
    for (let m = clinic.openMin; m < clinic.closeMin; m += SLOT_MIN) out.push(m);
    return out;
  }, [clinic.openMin, clinic.closeMin]);

  const perDay = useMemo(
    () =>
      days.map((d) => {
        const all = byDay.get(d) ?? [];
        const items = hidden?.size ? all.filter((a) => !hidden.has(a.doctorMemberId)) : all;
        return { day: d, items, lanes: layoutLanes(items) };
      }),
    [byDay, days, hidden],
  );

  return (
    <View style={styles.wrap}>
      {/* Gün başlıkları */}
      <View style={styles.headerRow}>
        <View style={{ width: GUTTER }} />
        {days.map((d) => {
          const isToday = d === today;
          const date = fromDateKey(d);
          return (
            <Pressable
              key={d}
              onPress={() => onDayPress(d)}
              accessibilityRole="button"
              accessibilityLabel={`${formatDayLong(d)}, gün görünümünde aç`}
              style={styles.dayHead}>
              <Text style={[styles.dayName, isToday && { color: Colors.primary }]}>
                {dayShort[date.getDay()]}
              </Text>
              <View style={[styles.dayNum, isToday && styles.dayNumToday]}>
                <Text style={[styles.dayNumText, isToday && { color: '#FFFFFF' }]}>
                  {date.getDate()}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.grid, { height }]}>
        <View style={{ width: GUTTER, height }}>
          {slots.map((m) => (
            <Text
              key={m}
              style={[
                boardStyles.hourLabel,
                m % 60 === 0 ? boardStyles.hourLabelFull : boardStyles.hourLabelHalf,
                { top: (m - clinic.openMin) * PX_PER_MIN - 7 },
              ]}>
              {minutesToTime(m)}
            </Text>
          ))}
        </View>

        {perDay.map(({ day, items, lanes }) => {
          const open = isWorkingDay(day, clinic);
          const isToday = day === today;
          return (
            <View key={day} style={[styles.column, { height }]}>
              {slots.map((m) => {
                const start = `${day}T${minutesToTime(m)}`;
                const past = start < now.slice(0, 16) && !(isToday && m + SLOT_MIN > nowMin);
                const slotStyle = [
                  boardStyles.slot,
                  { top: (m - clinic.openMin) * PX_PER_MIN },
                  m % 60 === 0 && boardStyles.slotHour,
                  past && boardStyles.slotPast,
                ];
                if (!canWrite || past || !open) return <View key={m} style={slotStyle} />;
                return (
                  <Pressable
                    key={m}
                    onPress={() => onSlotPress(start)}
                    accessibilityRole="button"
                    accessibilityLabel={`${formatDayLong(day)} ${minutesToTime(m)} için randevu ekle`}
                    style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                      slotStyle,
                      (pressed || hovered) && boardStyles.slotActive,
                    ]}
                  />
                );
              })}

              {open ? null : (
                <View
                  pointerEvents="none"
                  style={[boardStyles.off, offStripes, styles.closed, { top: 0, height }]}>
                  <Text style={styles.closedText}>Kapalı gün</Text>
                </View>
              )}

              {items.map((a) => (
                <AppointmentBlock
                  key={a.id}
                  appointment={a}
                  openMin={clinic.openMin}
                  color={colorOf(a.doctorMemberId)}
                  show="doctor"
                  lane={lanes.get(a.id)}
                  compactName
                />
              ))}

              {isToday && nowMin >= clinic.openMin && nowMin <= clinic.closeMin ? (
                <View
                  pointerEvents="none"
                  style={[styles.nowRule, { top: (nowMin - clinic.openMin) * PX_PER_MIN }]}
                />
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
  headerRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingBottom: Spacing.xs,
    marginBottom: Spacing.md,
  },
  dayHead: { flex: 1, alignItems: 'center', gap: 2, minHeight: 44 },
  dayName: { fontSize: 12, fontFamily: Fonts.bodySemi, color: Colors.textSecondary },
  dayNum: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumToday: { backgroundColor: Colors.primary },
  dayNumText: { fontSize: 15, fontFamily: Fonts.bodyBold, color: Colors.text },
  grid: { flexDirection: 'row', position: 'relative' },
  column: {
    flex: 1,
    minWidth: 0,
    position: 'relative',
    borderLeftWidth: 1,
    borderLeftColor: Colors.border,
  },
  closed: { justifyContent: 'flex-start', paddingTop: Spacing.lg, borderTopWidth: 0 },
  closedText: { fontSize: 12, fontFamily: Fonts.bodySemi, color: Colors.textSecondary },
  nowRule: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    marginTop: -1,
    backgroundColor: Colors.danger,
    zIndex: 5,
  },
});
