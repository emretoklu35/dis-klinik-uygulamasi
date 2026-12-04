import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Fragment, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, Card, CenteredMessage, Divider, Screen } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTabRootBack } from '@/hooks/use-home-back';
import { CalendarSidePanel } from '@/features/appointments/calendar-side-panel';
import { isWorkingDay, nextWorkingDay } from '@/features/appointments/clinic';
import { AppointmentCard, AppointmentChip } from '@/features/appointments/components';
import { DayBoard, type ColumnMode } from '@/features/appointments/day-board';
import { useAppointmentsRange } from '@/features/appointments/hooks';
import { useApprovedLeaves } from '@/features/appointments/leaves';
import type { Appointment } from '@/features/appointments/types';
import { useClinicSession, type ClinicInfo } from '@/features/session/session-context';
import { useIsWideLayout } from '@/hooks/use-is-wide-layout';
import {
  addDays,
  formatDayLong,
  formatDayShort,
  isoWeekday,
  formatRange,
  startOfWeek,
  todayKey,
} from '@/lib/dates';

/** Pazar günü açılırsa bir sonraki pazartesiyi göster. */
const weekdayNames = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];

/** Seçili güne göre: "Bugüne…", "Yarına…", ya da "Perşembe gününe randevu ekle". */
function addButtonLabel(selected: string, today: string) {
  if (selected === today) return 'Bugüne randevu ekle';
  if (selected === addDays(today, 1)) return 'Yarına randevu ekle';
  return `${weekdayNames[isoWeekday(selected) - 1]} gününe randevu ekle`;
}

function initialDay(clinic: ClinicInfo) {
  return nextWorkingDay(todayKey(), clinic);
}

type Mode = 'gun' | 'hafta';

/** Verilen yönde (±1) bir sonraki çalışma günü. */
function stepWorkingDay(key: string, delta: 1 | -1, clinic: ClinicInfo) {
  let d = addDays(key, delta);
  for (let i = 0; i < 7 && !isWorkingDay(d, clinic); i++) d = addDays(d, delta);
  return d;
}

/** Dolu dakika / (koltuk × açık dakika × gün), yüzde olarak. */
function occupancy(items: Appointment[], chairCount: number, clinic: ClinicInfo, dayCount: number) {
  const capacity = chairCount * (clinic.closeMin - clinic.openMin) * dayCount;
  if (capacity <= 0) return 0;
  const booked = items.reduce((sum, a) => sum + (a.status === 'iptal' ? 0 : a.durationMin), 0);
  return Math.min(100, Math.round((booked / capacity) * 100));
}

const modeOptions: { value: Mode; label: string }[] = [
  { value: 'gun', label: 'Gün' },
  { value: 'hafta', label: 'Hafta' },
];

const columnOptions: { value: ColumnMode; label: string }[] = [
  { value: 'hekim', label: 'Hekime göre' },
  { value: 'koltuk', label: 'Koltuğa göre' },
];

function SegmentedToggle<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.toggle} accessibilityRole="radiogroup">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={[styles.toggleItem, selected && styles.toggleItemSelected]}>
            <Text style={[styles.toggleText, selected && styles.toggleTextSelected]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function IconButton({
  icon,
  label,
  onPress,
}: {
  icon: 'chevron-back' | 'chevron-forward';
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.iconButton}
      hitSlop={6}>
      <Ionicons name={icon} size={20} color={Colors.primary} />
    </Pressable>
  );
}

/** Adresle gelen gün (?gun=YYYY-MM-DD) değişince ekran o günle yeniden kurulur. */
export default function CalendarRoute() {
  const { gun } = useLocalSearchParams<{ gun?: string }>();
  const day = gun && /^\d{4}-\d{2}-\d{2}$/.test(gun) ? gun : undefined;
  return <CalendarScreen key={day ?? 'bugun'} initial={day} />;
}

function CalendarScreen({ initial }: { initial?: string }) {
  const onBack = useTabRootBack();
  const router = useRouter();
  const isWide = useIsWideLayout();
  const { clinic, chairs, doctors, doctorPlans, can } = useClinicSession();
  const canWrite = can('randevu.yaz');
  const [selected, setSelected] = useState(() => initial ?? initialDay(clinic));
  // Seçim yapılmadıysa geniş ekranda "Gün", dar ekranda mevcut haftalık görünüm
  const [modeChoice, setModeChoice] = useState<Mode | null>(null);
  const mode: Mode = modeChoice ?? (isWide ? 'gun' : 'hafta');
  const [columnMode, setColumnMode] = useState<ColumnMode>('hekim');
  const weekStart = startOfWeek(selected);
  const days = useMemo(
    () => clinic.workingDays.map((d) => addDays(weekStart, d - 1)),
    [weekStart, clinic.workingDays],
  );
  const weekEnd = days[days.length - 1];
  const { data, loading, error, reload } = useAppointmentsRange(weekStart, weekEnd);
  const { data: leaves } = useApprovedLeaves(weekStart, weekEnd);

  const byDay = useMemo(() => {
    const map = new Map<string, Appointment[]>(days.map((d) => [d, []]));
    for (const a of data) map.get(a.start.slice(0, 10))?.push(a);
    return map;
  }, [data, days]);

  const today = todayKey();
  const active = data.filter((a) => a.status !== 'iptal');
  const waiting = data.filter((a) => a.status === 'bekliyor').length;
  const goWeek = (delta: number) => setSelected(addDays(weekStart, delta * 7));
  const go = (delta: 1 | -1) =>
    mode === 'gun' ? setSelected(stepWorkingDay(selected, delta, clinic)) : goWeek(delta);
  const newAppointment = (date?: string, extra?: { time?: string; doctor?: string }) =>
    router.push({ pathname: '/takvim/yeni', params: date ? { date, ...extra } : {} });

  const dayItems = byDay.get(selected) ?? [];
  const dayActive = dayItems.filter((a) => a.status !== 'iptal');
  const dayWaiting = dayItems.filter((a) => a.status === 'bekliyor').length;
  const subtitle =
    mode === 'gun'
      ? `${formatDayLong(selected)} · ${dayActive.length} randevu · %${occupancy(dayItems, chairs.length, clinic, 1)} doluluk${dayWaiting ? ` · ${dayWaiting} onay bekliyor` : ''}`
      : `${formatRange(weekStart, weekEnd)} · ${active.length} randevu · %${occupancy(data, chairs.length, clinic, days.length)} doluluk${waiting ? ` · ${waiting} onay bekliyor` : ''}`;
  const unit = mode === 'gun' ? 'gün' : 'hafta';

  const main = (
    <>
      <View style={styles.weekNav}>
        <IconButton icon="chevron-back" label={`Önceki ${unit}`} onPress={() => go(-1)} />
        <Pressable
          onPress={() => setSelected(initialDay(clinic))}
          accessibilityRole="button"
          style={styles.todayButton}>
          <Text style={styles.todayText}>Bugün</Text>
        </Pressable>
        <IconButton icon="chevron-forward" label={`Sonraki ${unit}`} onPress={() => go(1)} />
        <View style={styles.navSpacer} />
        <SegmentedToggle options={modeOptions} value={mode} onChange={setModeChoice} />
        {mode === 'gun' ? (
          <SegmentedToggle options={columnOptions} value={columnMode} onChange={setColumnMode} />
        ) : null}
      </View>

      {error ? (
        <Card>
          <CenteredMessage icon="alert-circle-outline" title={error} />
        </Card>
      ) : mode === 'gun' ? (
        /* Gün: hekim (ya da koltuk) sütunlu saat ızgarası */
        <Card style={styles.boardCard}>
          <View style={styles.boardHead}>
            <Text style={styles.boardTitle}>{formatDayLong(selected)}</Text>
            {loading ? <ActivityIndicator color={Colors.primary} /> : null}
          </View>
          {isWorkingDay(selected, clinic) ? (
            <DayBoard
              day={selected}
              appointments={dayItems}
              chairs={chairs}
              doctors={doctors}
              doctorPlans={doctorPlans}
              leaves={leaves}
              mode={columnMode}
              clinic={clinic}
              canWrite={canWrite}
              onSlotPress={(start, columnId) =>
                newAppointment(start.slice(0, 10), {
                  time: start.slice(11, 16),
                  // Hekim sütununda hekim de gelir; koltuk yine otomatik atanır
                  ...(columnMode === 'hekim' ? { doctor: columnId } : {}),
                })
              }
            />
          ) : (
            <Text style={styles.empty}>Klinik bu gün kapalı.</Text>
          )}
        </Card>
      ) : isWide ? (
        /* Geniş ekran: haftanın tüm günleri yan yana */
        <Card style={styles.weekCard}>
          <View style={styles.columns}>
            {days.map((d) => {
              const items = byDay.get(d) ?? [];
              const isToday = d === today;
              return (
                <View key={d} style={styles.column}>
                  <View style={[styles.columnHeader, isToday && styles.columnHeaderToday]}>
                    <Text style={[styles.columnTitle, isToday && styles.columnTitleToday]}>
                      {formatDayShort(d)}
                    </Text>
                    <Text style={[styles.columnCount, isToday && styles.columnTitleToday]}>
                      {items.filter((a) => a.status !== 'iptal').length} randevu
                    </Text>
                  </View>
                  {loading && data.length === 0 ? (
                    <ActivityIndicator color={Colors.primary} />
                  ) : (
                    items.map((a) => <AppointmentChip key={a.id} appointment={a} />)
                  )}
                  {canWrite && d >= today ? (
                    <Pressable
                      onPress={() => newAppointment(d)}
                      accessibilityRole="button"
                      accessibilityLabel={`${formatDayLong(d)} için randevu ekle`}
                      style={({ pressed }) => [styles.addSlot, pressed && { opacity: 0.6 }]}>
                      <Ionicons name="add" size={16} color={Colors.primary} />
                      <Text style={styles.addSlotText}>Ekle</Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </View>
        </Card>
      ) : (
        /* Dar ekran: gün seçici + seçili günün listesi */
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.days}>
            {days.map((d) => {
              const isSelected = d === selected;
              const count = (byDay.get(d) ?? []).filter((a) => a.status !== 'iptal').length;
              return (
                <Pressable
                  key={d}
                  onPress={() => setSelected(d)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  style={[
                    styles.day,
                    isSelected && styles.daySelected,
                    d === today && !isSelected && styles.dayToday,
                  ]}>
                  <Text style={[styles.dayLabel, isSelected && styles.onPrimary]}>
                    {formatDayShort(d)}
                  </Text>
                  <Text style={[styles.dayCount, isSelected && styles.onPrimary]}>
                    {count} randevu
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Card title={formatDayLong(selected)}>
            {loading && data.length === 0 ? (
              <ActivityIndicator color={Colors.primary} />
            ) : (byDay.get(selected) ?? []).length === 0 ? (
              <Text style={styles.empty}>Bu gün için randevu yok.</Text>
            ) : (
              (byDay.get(selected) ?? []).map((a, i) => (
                <Fragment key={a.id}>
                  {i > 0 && <Divider />}
                  <AppointmentCard appointment={a} />
                </Fragment>
              ))
            )}
            {canWrite && selected >= today ? (
              <Button
                label={addButtonLabel(selected, today)}
                icon="add"
                variant="secondary"
                onPress={() => newAppointment(selected)}
              />
            ) : null}
          </Card>
        </>
      )}
    </>
  );

  const panel = (
    <CalendarSidePanel day={selected} dayAppointments={dayItems} onAppointmentsChanged={reload} />
  );

  return (
    <Screen
      title="Takvim"
      onBack={onBack}
      subtitle={subtitle}
      headerRight={
        canWrite ? (
          <Button label="Yeni randevu" icon="add" onPress={() => newAppointment(selected)} />
        ) : null
      }>
      {isWide ? (
        <View style={styles.layout}>
          <View style={styles.mainColumn}>{main}</View>
          <View style={styles.sideColumn}>{panel}</View>
        </View>
      ) : (
        <>
          {main}
          {panel}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  layout: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.lg },
  mainColumn: { flex: 1, minWidth: 0, gap: Spacing.lg },
  sideColumn: { width: 320 },
  weekNav: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  navSpacer: { flex: 1 },
  toggle: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: 3,
    gap: 3,
  },
  toggleItem: {
    minHeight: 38,
    minWidth: 64,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleItemSelected: { backgroundColor: Colors.primary },
  toggleText: { fontSize: 14, fontFamily: Fonts.bodyMedium, color: Colors.textSecondary },
  toggleTextSelected: { color: '#FFFFFF', fontFamily: Fonts.bodySemi },
  boardCard: { padding: Spacing.lg, borderRadius: 14 },
  boardHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  boardTitle: { fontSize: 17, fontFamily: Fonts.headingSemi, color: Colors.text },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayButton: {
    height: 40,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    justifyContent: 'center',
  },
  todayText: { fontSize: 14, fontWeight: '600', color: Colors.primary },
  weekCard: { padding: Spacing.md },
  columns: { flexDirection: 'row', gap: Spacing.sm },
  column: { flex: 1, minWidth: 0, gap: Spacing.sm },
  columnHeader: {
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.sm,
    backgroundColor: Colors.background,
  },
  columnHeaderToday: { backgroundColor: Colors.primary },
  columnTitle: { fontSize: 14, fontWeight: '700', color: Colors.text },
  columnTitleToday: { color: '#FFFFFF' },
  columnCount: { fontSize: 12, color: Colors.textSecondary },
  addSlot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.border,
  },
  addSlotText: { fontSize: 12, fontWeight: '600', color: Colors.primary },
  days: { gap: Spacing.sm },
  day: {
    minWidth: 96,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    gap: 2,
  },
  daySelected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  dayToday: { borderColor: Colors.primary },
  dayLabel: { fontSize: 14, fontWeight: '700', color: Colors.text },
  dayCount: { fontSize: 12, color: Colors.textSecondary },
  onPrimary: { color: '#FFFFFF' },
  empty: { fontSize: 14, color: Colors.textSecondary },
});
