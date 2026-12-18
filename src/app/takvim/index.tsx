/**
 * Takvim. Görünümler: Gün (hekim ya da koltuk sütunlu saat ızgarası), 3 Gün, Hafta (yalnızca
 * geniş ekranda) ve Ajanda (seçili günün listesi).
 *  - Geniş ekran: üstte tek satır araç çubuğu; solda küçük ay takvimi, hekim süzgeci ve
 *    bekleyen talepler; sağda seçili görünüm tüm alanı kullanır.
 *  - Telefon: üstte ay adı (dokununca ay takvimi), arama, bekleyenler ve bugüne dön; altında
 *    görünüm seçimi ve hafta şeridi; sağ altta + düğmesi.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/bottom-sheet';
import { CommandPalette } from '@/components/command-palette';
import { Button, CenteredMessage } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import {
  AgendaRow,
  MiniMonth,
  monthGrid,
  monthLabel,
  monthStart,
  WeekStrip,
} from '@/features/appointments/agenda';
import { CalendarSidePanel } from '@/features/appointments/calendar-side-panel';
import { isWorkingDay, nextWorkingDay } from '@/features/appointments/clinic';
import { AppointmentChip } from '@/features/appointments/components';
import { DayBoard, type ColumnMode } from '@/features/appointments/day-board';
import { useDoctorColors } from '@/features/appointments/doctor-colors';
import { useAppointmentsRange } from '@/features/appointments/hooks';
import { useApprovedLeaves } from '@/features/appointments/leaves';
import { MultiDayBoard } from '@/features/appointments/multi-day-board';
import type { Appointment } from '@/features/appointments/types';
import { useAppointmentRequests, useWaitlist } from '@/features/messaging/messaging';
import { useClinicSession, type ClinicInfo } from '@/features/session/session-context';
import { useTabRootBack } from '@/hooks/use-home-back';
import { useIsWideLayout } from '@/hooks/use-is-wide-layout';
import {
  addDays,
  formatDayShort,
  formatRange,
  fromDateKey,
  isoWeekday,
  startOfWeek,
  todayKey,
} from '@/lib/dates';

type IconName = ComponentProps<typeof Ionicons>['name'];
type Mode = 'gun' | 'uc' | 'hafta' | 'ajanda';
type Sheet = 'talepler' | 'bekleme' | 'ay' | null;

const weekdayNames = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];

/** "19 Aralık 2026, Cumartesi" */
function formatDayTitle(key: string) {
  return `${fromDateKey(key).getDate()} ${monthLabel(key)}, ${weekdayNames[isoWeekday(key) - 1]}`;
}

/** "Cumartesi, 19 Aralık" */
function formatDayHead(key: string) {
  const month = monthLabel(key).split(' ')[0];
  return `${weekdayNames[isoWeekday(key) - 1]}, ${fromDateKey(key).getDate()} ${month}`;
}

/** Seçili güne göre: "Bugüne…", "Yarına…", ya da "Perşembe gününe randevu ekle". */
function addButtonLabel(selected: string, today: string) {
  if (selected === today) return 'Bugüne randevu ekle';
  if (selected === addDays(today, 1)) return 'Yarına randevu ekle';
  return `${weekdayNames[isoWeekday(selected) - 1]} gününe randevu ekle`;
}

function initialDay(clinic: ClinicInfo) {
  return nextWorkingDay(todayKey(), clinic);
}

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

const activeOnly = (items: Appointment[]) => items.filter((a) => a.status !== 'iptal');

const modeOptionsWide: { value: Mode; label: string }[] = [
  { value: 'gun', label: 'Gün' },
  { value: 'uc', label: '3 Gün' },
  { value: 'hafta', label: 'Hafta' },
  { value: 'ajanda', label: 'Ajanda' },
];
const modeOptionsNarrow = modeOptionsWide.filter((o) => o.value !== 'hafta');

const columnOptions: { value: ColumnMode; label: string }[] = [
  { value: 'hekim', label: 'Hekim' },
  { value: 'koltuk', label: 'Koltuk' },
];

/** Gri zeminli, seçili öğesi beyaz kabarık bölmeli düğme grubu */
function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  stretch = false,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  /** Telefonda tüm genişliği kaplasın */
  stretch?: boolean;
}) {
  return (
    <View style={styles.seg} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={[styles.segItem, stretch && { flex: 1 }, on && styles.segItemOn]}>
            <Text style={[styles.segText, on && styles.segTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function RoundButton({
  icon,
  label,
  onPress,
  size = 20,
  badge,
  children,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  size?: number;
  /** Sağ üstte sayı */
  badge?: number;
  children?: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.round,
        (pressed || hovered) && { backgroundColor: Colors.background },
      ]}>
      <Ionicons name={icon} size={size} color={Colors.text} />
      {children}
      {badge ? (
        <View style={styles.roundBadge}>
          <Text style={styles.roundBadgeText}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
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
  const colorOf = useDoctorColors();
  const canWrite = can('randevu.yaz');
  const today = todayKey();

  const [selected, setSelected] = useState(() => initial ?? initialDay(clinic));
  const [month, setMonth] = useState(() => monthStart(initial ?? initialDay(clinic)));
  // Seçim yapılmadıysa geniş ekranda "Gün", dar ekranda "Ajanda"
  const [modeChoice, setModeChoice] = useState<Mode | null>(null);
  const picked: Mode = modeChoice ?? (isWide ? 'gun' : 'ajanda');
  // Hafta yalnızca geniş ekranda; ekran daralırsa Ajanda
  const mode: Mode = picked === 'hafta' && !isWide ? 'ajanda' : picked;
  // Geniş ekranda hekim (ya da koltuk) sütunları, telefonda tek sütun
  const [columnChoice, setColumnChoice] = useState<ColumnMode>('hekim');
  const columnMode: ColumnMode = isWide ? columnChoice : 'tumu';
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [sheet, setSheet] = useState<Sheet>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const selectDay = (d: string) => {
    setSelected(d);
    setMonth(monthStart(d));
  };

  const weekStart = startOfWeek(selected);
  const days = useMemo(
    () => clinic.workingDays.map((d) => addDays(weekStart, d - 1)),
    [weekStart, clinic.workingDays],
  );
  const weekEnd = days[days.length - 1] ?? addDays(weekStart, 6);
  const threeDays = useMemo(() => [0, 1, 2].map((i) => addDays(selected, i)), [selected]);

  // Hafta, 3 Gün ve küçük ay takviminin görünen günleri birlikte yüklenir
  const grid = monthGrid(month);
  const from = [weekStart, grid.start].sort()[0];
  const to = [addDays(weekStart, 6), threeDays[2], grid.end].sort()[2];
  const { data, loading, error, reload } = useAppointmentsRange(from, to);
  const { data: leaves } = useApprovedLeaves(from, to);
  const requests = useAppointmentRequests();
  const waitlist = useWaitlist();

  const byDay = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const a of data) {
      const key = a.start.slice(0, 10);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(a);
    }
    return map;
  }, [data]);

  const visible = (items: Appointment[]) =>
    hidden.size ? items.filter((a) => !hidden.has(a.doctorMemberId)) : items;

  const dayItems = visible(byDay.get(selected) ?? []);
  const threeItems = visible(threeDays.flatMap((d) => byDay.get(d) ?? []));
  const weekItems = visible(days.flatMap((d) => byDay.get(d) ?? []));
  const waitingOf = (items: Appointment[]) => items.filter((a) => a.status === 'bekliyor').length;

  const go = (delta: 1 | -1) => {
    if (mode === 'gun' || mode === 'ajanda') selectDay(stepWorkingDay(selected, delta, clinic));
    else if (mode === 'uc') selectDay(addDays(selected, delta * 3));
    else selectDay(addDays(weekStart, delta * 7));
  };
  const unit = mode === 'uc' ? '3 gün' : mode === 'hafta' ? 'hafta' : 'gün';

  const newAppointment = (date?: string, extra?: { time?: string; doctor?: string }) =>
    router.push({ pathname: '/takvim/yeni', params: date ? { date, ...extra } : {} });

  const toggleDoctor = (id: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  // Telefondaki çip: yalnızca bu hekim (yeniden dokununca hepsi)
  const soloDoctor =
    doctors.length > 1 && hidden.size === doctors.length - 1
      ? (doctors.find((d) => !hidden.has(d.id))?.id ?? null)
      : null;
  const solo = (id: string | null) =>
    setHidden(
      id === null || id === soloDoctor
        ? new Set()
        : new Set(doctors.filter((d) => d.id !== id).map((d) => d.id)),
    );

  const title =
    mode === 'uc'
      ? formatRange(threeDays[0], threeDays[2])
      : mode === 'hafta'
        ? formatRange(weekStart, weekEnd)
        : formatDayTitle(selected);
  const summaryItems = mode === 'uc' ? threeItems : mode === 'hafta' ? weekItems : dayItems;
  const summaryDays = mode === 'uc' ? 3 : mode === 'hafta' ? days.length : 1;
  const summaryWaiting = waitingOf(summaryItems);
  const summary = `${activeOnly(summaryItems).length} randevu · %${occupancy(summaryItems, chairs.length, clinic, summaryDays)} doluluk${summaryWaiting ? ` · ${summaryWaiting} teyit bekliyor` : ''}`;

  /* ---------- Görünümler ---------- */

  const closedDay = (
    <View style={styles.closed}>
      <Ionicons name="moon-outline" size={22} color={Colors.textMuted} />
      <Text style={styles.closedText}>Klinik bu gün kapalı.</Text>
    </View>
  );

  const dayBoard = isWorkingDay(selected, clinic) ? (
    <DayBoard
      day={selected}
      appointments={byDay.get(selected) ?? []}
      chairs={chairs}
      doctors={doctors}
      doctorPlans={doctorPlans}
      leaves={leaves}
      mode={columnMode}
      clinic={clinic}
      canWrite={canWrite}
      hidden={hidden}
      stickyHeader
      onSlotPress={(start, columnId) =>
        newAppointment(start.slice(0, 10), {
          time: start.slice(11, 16),
          // Hekim sütununda hekim de gelir; koltuk yine otomatik atanır
          ...(columnMode === 'hekim' && columnId
            ? { doctor: columnId }
            : soloDoctor
              ? { doctor: soloDoctor }
              : {}),
        })
      }
    />
  ) : (
    closedDay
  );

  const threeDayBoard = (
    <MultiDayBoard
      days={threeDays}
      byDay={byDay}
      hidden={hidden}
      clinic={clinic}
      canWrite={canWrite}
      onSlotPress={(start) =>
        newAppointment(start.slice(0, 10), {
          time: start.slice(11, 16),
          ...(soloDoctor ? { doctor: soloDoctor } : {}),
        })
      }
      onDayPress={(d) => {
        selectDay(d);
        setModeChoice('gun');
      }}
    />
  );

  const weekBoard = (
    <View style={styles.columns}>
      {days.map((d) => {
        const items = visible(byDay.get(d) ?? []);
        const isToday = d === today;
        const on = d === selected;
        return (
          <View key={d} style={styles.column}>
            <Pressable
              onPress={() => {
                selectDay(d);
                setModeChoice('gun');
              }}
              accessibilityRole="button"
              accessibilityLabel={`${formatDayTitle(d)}, gün görünümünde aç`}
              style={[styles.columnHeader, on && styles.columnHeaderOn]}>
              <Text style={[styles.columnTitle, isToday && { color: Colors.primary }]}>
                {formatDayShort(d)}
              </Text>
              <Text style={styles.columnCount}>{activeOnly(items).length} randevu</Text>
            </Pressable>
            {items.map((a) => (
              <AppointmentChip key={a.id} appointment={a} />
            ))}
            {canWrite && d >= today ? (
              <Pressable
                onPress={() => newAppointment(d)}
                accessibilityRole="button"
                accessibilityLabel={`${formatDayTitle(d)} için randevu ekle`}
                style={({ pressed }) => [styles.addSlot, pressed && { opacity: 0.6 }]}>
                <Ionicons name="add" size={16} color={Colors.primary} />
                <Text style={styles.addSlotText}>Ekle</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  );

  const agendaItems = [...dayItems].sort((a, b) => a.start.localeCompare(b.start));
  const agenda = (
    <View>
      <View style={styles.agendaHead}>
        <Text style={styles.agendaHeadText}>
          {selected === today ? 'BUGÜN · ' : ''}
          {formatDayHead(selected)}
        </Text>
        <Text style={styles.agendaHeadCount}>{activeOnly(dayItems).length} randevu</Text>
      </View>
      {loading && data.length === 0 ? null : agendaItems.length === 0 ? (
        <View style={styles.closed}>
          <Ionicons
            name={isWorkingDay(selected, clinic) ? 'calendar-clear-outline' : 'moon-outline'}
            size={22}
            color={Colors.textMuted}
          />
          <Text style={styles.closedText}>
            {isWorkingDay(selected, clinic) ? 'Bu gün için randevu yok.' : 'Klinik bu gün kapalı.'}
          </Text>
          {canWrite && selected >= today && isWorkingDay(selected, clinic) ? (
            <Button
              label={addButtonLabel(selected, today)}
              icon="add"
              variant="secondary"
              onPress={() => newAppointment(selected)}
            />
          ) : null}
        </View>
      ) : (
        agendaItems.map((a) => <AgendaRow key={a.id} appointment={a} />)
      )}
    </View>
  );

  const content = error ? (
    <CenteredMessage icon="alert-circle-outline" title={error} />
  ) : mode === 'gun' ? (
    dayBoard
  ) : mode === 'uc' ? (
    threeDayBoard
  ) : mode === 'hafta' ? (
    weekBoard
  ) : (
    agenda
  );

  const sheets = (
    <>
      {sheet === 'talepler' || sheet === 'bekleme' ? (
        <BottomSheet
          title="Bekleyenler"
          onClose={() => {
            setSheet(null);
            requests.reload();
            waitlist.reload();
          }}>
          <CalendarSidePanel
            initialTab={sheet}
            day={selected}
            dayAppointments={byDay.get(selected) ?? []}
            onAppointmentsChanged={reload}
          />
        </BottomSheet>
      ) : null}
      {sheet === 'ay' ? (
        <BottomSheet title="Tarih seç" onClose={() => setSheet(null)}>
          <MiniMonth
            month={month}
            selected={selected}
            byDay={byDay}
            clinic={clinic}
            onSelect={(d) => {
              selectDay(d);
              setSheet(null);
            }}
            onMonthChange={setMonth}
          />
        </BottomSheet>
      ) : null}
    </>
  );

  /* ---------- Geniş ekran ---------- */

  if (isWide) {
    return (
      <View style={styles.page}>
        <View style={styles.toolbar}>
          {onBack ? <RoundButton icon="chevron-back" label="Geri" onPress={onBack} /> : null}
          <Pressable
            onPress={() => selectDay(initialDay(clinic))}
            accessibilityRole="button"
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              styles.todayButton,
              (pressed || hovered) && { backgroundColor: Colors.background },
            ]}>
            <Text style={styles.todayButtonText}>Bugün</Text>
          </Pressable>
          <View style={styles.arrows}>
            <RoundButton icon="chevron-back" label={`Önceki ${unit}`} onPress={() => go(-1)} />
            <RoundButton icon="chevron-forward" label={`Sonraki ${unit}`} onPress={() => go(1)} />
          </View>
          <View style={styles.titleBox}>
            <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
              {title}
            </Text>
            <Text style={styles.summary} numberOfLines={1}>
              {summary}
            </Text>
          </View>
          {loading ? <ActivityIndicator color={Colors.primary} /> : null}
          {mode === 'gun' ? (
            <Segmented
              label="Sütunlar"
              options={columnOptions}
              value={columnChoice}
              onChange={setColumnChoice}
            />
          ) : null}
          <Segmented
            label="Görünüm"
            options={modeOptionsWide}
            value={mode}
            onChange={setModeChoice}
          />
          {canWrite ? (
            <Button label="Yeni randevu" icon="add" onPress={() => newAppointment(selected)} />
          ) : null}
        </View>

        <View style={styles.body}>
          <ScrollView style={styles.side} contentContainerStyle={styles.sideContent}>
            <MiniMonth
              month={month}
              selected={selected}
              byDay={byDay}
              clinic={clinic}
              onSelect={selectDay}
              onMonthChange={setMonth}
            />

            {doctors.length > 0 ? (
              <View style={styles.sideGroup}>
                <Text style={styles.sideLabel}>HEKİMLER</Text>
                {doctors.map((d) => {
                  const c = colorOf(d.id);
                  const on = !hidden.has(d.id);
                  const count = activeOnly(byDay.get(selected) ?? []).filter(
                    (a) => a.doctorMemberId === d.id,
                  ).length;
                  return (
                    <Pressable
                      key={d.id}
                      onPress={() => toggleDoctor(d.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={d.name}
                      style={({ hovered }: { hovered?: boolean }) => [
                        styles.sideRow,
                        hovered && { backgroundColor: Colors.background },
                      ]}>
                      <Ionicons
                        name={on ? 'checkbox' : 'square-outline'}
                        size={20}
                        color={on ? c.fg : Colors.textMuted}
                      />
                      <Text
                        style={[styles.sideRowText, !on && { color: Colors.textMuted }]}
                        numberOfLines={1}>
                        {d.name}
                      </Text>
                      <Text style={styles.sideCount}>{count}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <View style={styles.sideGroup}>
              <Text style={styles.sideLabel}>BEKLEYENLER</Text>
              {(
                [
                  ['talepler', 'Online talepler', requests.data.length],
                  ['bekleme', 'Bekleme listesi', waitlist.data.length],
                ] as const
              ).map(([key, label, n]) => (
                <Pressable
                  key={key}
                  onPress={() => setSheet(key)}
                  accessibilityRole="button"
                  accessibilityLabel={`${label}, ${n}`}
                  style={({ hovered }: { hovered?: boolean }) => [
                    styles.sideRow,
                    hovered && { backgroundColor: Colors.background },
                  ]}>
                  <Text style={styles.sideRowText}>{label}</Text>
                  <View style={[styles.pill, n > 0 && styles.pillOn]}>
                    <Text style={[styles.pillText, n > 0 && { color: Colors.warning }]}>{n}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          </ScrollView>

          <ScrollView
            style={styles.main}
            contentContainerStyle={[
              styles.mainContent,
              mode === 'ajanda' && styles.mainAgenda,
              mode === 'hafta' && { padding: Spacing.lg },
            ]}>
            {content}
          </ScrollView>
        </View>
        {sheets}
      </View>
    );
  }

  /* ---------- Telefon ---------- */

  const todayNum = fromDateKey(today).getDate();
  return (
    <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}>
      <View style={styles.phoneTop}>
        <View style={styles.phoneHead}>
          {onBack ? <RoundButton icon="chevron-back" label="Geri" onPress={onBack} /> : null}
          <Pressable
            onPress={() => setSheet('ay')}
            accessibilityRole="button"
            accessibilityLabel={`${monthLabel(selected)}, tarih seç`}
            style={styles.monthButton}>
            <Text style={styles.monthText}>{monthLabel(selected)}</Text>
            <Ionicons name="chevron-down" size={18} color={Colors.text} />
          </Pressable>
          <View style={{ flex: 1 }} />
          {loading ? <ActivityIndicator color={Colors.primary} /> : null}
          <RoundButton
            icon="search-outline"
            label="Hasta ara"
            size={22}
            onPress={() => setPaletteOpen(true)}
          />
          <RoundButton
            icon="file-tray-outline"
            label="Bekleyenler"
            size={22}
            badge={requests.data.length + waitlist.data.length}
            onPress={() => setSheet('talepler')}
          />
          <RoundButton
            icon="calendar-clear-outline"
            label="Bugüne dön"
            size={24}
            onPress={() => selectDay(initialDay(clinic))}>
            <Text style={styles.todayNum}>{todayNum}</Text>
          </RoundButton>
        </View>
        <View style={styles.phoneSeg}>
          <Segmented
            label="Görünüm"
            options={modeOptionsNarrow}
            value={mode}
            onChange={setModeChoice}
            stretch
          />
        </View>
        <View style={styles.stripRow}>
          <Pressable
            onPress={() => selectDay(addDays(selected, -7))}
            accessibilityRole="button"
            accessibilityLabel="Önceki hafta"
            style={styles.stripArrow}>
            <Ionicons name="chevron-back" size={18} color={Colors.textSecondary} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <WeekStrip
              weekStart={weekStart}
              selected={selected}
              range={mode === 'uc' ? threeDays : []}
              byDay={byDay}
              clinic={clinic}
              onSelect={selectDay}
            />
          </View>
          <Pressable
            onPress={() => selectDay(addDays(selected, 7))}
            accessibilityRole="button"
            accessibilityLabel="Sonraki hafta"
            style={styles.stripArrow}>
            <Ionicons name="chevron-forward" size={18} color={Colors.textSecondary} />
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.main}
        contentContainerStyle={styles.phoneContent}
        stickyHeaderIndices={mode === 'ajanda' ? undefined : [0]}>
        {mode !== 'ajanda' ? (
          <View style={styles.phoneTools}>
            {doctors.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chips}>
                <Pressable
                  onPress={() => solo(null)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: hidden.size === 0 }}
                  style={[styles.chip, hidden.size === 0 && styles.chipOn]}>
                  <Text style={[styles.chipText, hidden.size === 0 && { color: '#FFFFFF' }]}>
                    Tüm hekimler
                  </Text>
                </Pressable>
                {doctors.map((d) => {
                  const on = soloDoctor === d.id;
                  const c = colorOf(d.id);
                  return (
                    <Pressable
                      key={d.id}
                      onPress={() => solo(d.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={on ? `${d.name} süzgecini kaldır` : `Yalnızca ${d.name}`}
                      style={[styles.chip, on && { backgroundColor: c.bg, borderColor: c.fg }]}>
                      <View style={[styles.chipDot, { backgroundColor: c.fg }]} />
                      <Text style={[styles.chipText, on && { color: c.fg }]} numberOfLines={1}>
                        {d.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}
            <View style={styles.dayLine}>
              <Text style={styles.dayLineText}>
                {mode === 'uc' ? formatRange(threeDays[0], threeDays[2]) : formatDayHead(selected)}
              </Text>
              <Text style={styles.dayLineCount}>
                {activeOnly(mode === 'uc' ? threeItems : dayItems).length} randevu
              </Text>
            </View>
          </View>
        ) : null}
        <View style={mode === 'ajanda' ? undefined : styles.phoneBoard}>{content}</View>
        {/* Sağ alttaki + düğmesi içeriği örtmesin */}
        <View style={{ height: 88 }} />
      </ScrollView>

      {canWrite ? (
        <Pressable
          onPress={() => newAppointment(selected >= today ? selected : undefined)}
          accessibilityRole="button"
          accessibilityLabel="Yeni randevu"
          style={({ pressed }) => [styles.fab, pressed && { opacity: 0.85 }]}>
          <Ionicons name="add" size={28} color="#FFFFFF" />
        </Pressable>
      ) : null}
      {sheets}
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.surface },

  /* Geniş ekran */
  toolbar: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    flexWrap: 'wrap',
  },
  todayButton: {
    height: 38,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    justifyContent: 'center',
  },
  todayButtonText: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  arrows: { flexDirection: 'row' },
  titleBox: { flex: 1, minWidth: 200 },
  title: { fontSize: 20, fontFamily: Fonts.headingSemi, color: Colors.text },
  summary: { fontSize: 12, color: Colors.textSecondary, fontVariant: ['tabular-nums'] },
  body: { flex: 1, flexDirection: 'row', minHeight: 0 },
  side: {
    width: 272,
    flexGrow: 0,
    borderRightWidth: 1,
    borderRightColor: Colors.border,
  },
  sideContent: { padding: Spacing.lg, gap: Spacing.xl },
  sideGroup: { gap: 2 },
  sideLabel: {
    fontSize: 12,
    fontFamily: Fonts.bodySemi,
    letterSpacing: 0.5,
    color: Colors.textSecondary,
    paddingHorizontal: 6,
    paddingBottom: 6,
  },
  sideRow: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 6,
    borderRadius: Radius.sm,
  },
  sideRowText: { flex: 1, fontSize: 14, color: Colors.text },
  sideCount: { fontSize: 12, color: Colors.textSecondary, fontVariant: ['tabular-nums'] },
  pill: {
    minWidth: 24,
    height: 22,
    paddingHorizontal: 7,
    borderRadius: 11,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillOn: { backgroundColor: Colors.warningSoft },
  pillText: { fontSize: 12, fontFamily: Fonts.bodySemi, color: Colors.textSecondary },
  main: { flex: 1 },
  mainContent: { paddingRight: Spacing.lg, paddingBottom: Spacing.xl },
  mainAgenda: { paddingRight: 0, maxWidth: 820, width: '100%' },

  /* Bölmeli düğme */
  seg: {
    flexDirection: 'row',
    gap: 2,
    padding: 3,
    borderRadius: 10,
    backgroundColor: Colors.background,
  },
  segItem: {
    minHeight: 34,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segItemOn: {
    backgroundColor: Colors.surface,
    shadowColor: '#0F1E2C',
    shadowOpacity: 0.12,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segText: { fontSize: 14, fontFamily: Fonts.bodyMedium, color: Colors.textSecondary },
  segTextOn: { color: Colors.text, fontFamily: Fonts.bodySemi },

  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundBadge: {
    position: 'absolute',
    top: 6,
    right: 4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: Colors.warning,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundBadgeText: { fontSize: 10, fontFamily: Fonts.bodyBold, color: '#FFFFFF' },
  todayNum: {
    position: 'absolute',
    top: 19,
    fontSize: 9,
    fontFamily: Fonts.bodyBold,
    color: Colors.text,
  },

  /* Telefon */
  phoneTop: { borderBottomWidth: 1, borderBottomColor: Colors.border },
  phoneHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: Spacing.md,
    paddingRight: Spacing.xs,
    paddingTop: Spacing.xs,
  },
  monthButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: 4,
  },
  monthText: { fontSize: 22, fontFamily: Fonts.heading, color: Colors.text },
  phoneSeg: { paddingHorizontal: Spacing.md, paddingTop: Spacing.xs, paddingBottom: Spacing.sm },
  stripRow: { flexDirection: 'row', alignItems: 'center' },
  stripArrow: { width: 28, height: 44, alignItems: 'center', justifyContent: 'center' },
  phoneContent: { flexGrow: 1 },
  phoneTools: { backgroundColor: Colors.surface, paddingBottom: Spacing.sm },
  chips: { gap: 6, paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  chipOn: { backgroundColor: Colors.text, borderColor: Colors.text },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  chipText: { fontSize: 13, fontFamily: Fonts.bodyMedium, color: Colors.text },
  dayLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
  },
  dayLineText: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  dayLineCount: { fontSize: 12, color: Colors.textSecondary },
  phoneBoard: { paddingRight: Spacing.sm, paddingTop: Spacing.xs },
  fab: {
    position: 'absolute',
    right: Spacing.lg,
    bottom: Spacing.lg,
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0B5E5A',
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },

  /* Ortak */
  closed: { alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xxl },
  closedText: { fontSize: 14, color: Colors.textSecondary },
  agendaHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 10,
    backgroundColor: Colors.background,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  agendaHeadText: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.text },
  agendaHeadCount: { fontSize: 12, color: Colors.textSecondary },
  columns: { flexDirection: 'row', gap: Spacing.sm },
  column: { flex: 1, minWidth: 0, gap: Spacing.sm },
  columnHeader: {
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.sm,
    backgroundColor: Colors.background,
  },
  columnHeaderOn: { backgroundColor: Colors.primarySoft },
  columnTitle: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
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
  addSlotText: { fontSize: 12, fontFamily: Fonts.bodySemi, color: Colors.primary },
});
