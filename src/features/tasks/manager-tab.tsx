/** Görevler › Takip: yönetim için geciken işler, kontrol takvimi, ekip yükü ve rutin kütüphanesi. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { roleLabels } from '@/features/session/session-context';
import {
  checksRepository,
  freqLabel,
  groupLabels,
  useCheckCalendar,
  useRoutines,
  type CalendarCell,
  type CheckGroup,
} from '@/features/tasks/checks';
import { Avatar, TaskRow, useCanComplete } from '@/features/tasks/task-row';
import { taskGroup, taskRepository, useTasks, type Task } from '@/features/tasks/tasks';
import { addDays, isoWeekday, todayKey, toClinicLocal, weekDayShort } from '@/lib/dates';

const tabular = { fontVariant: ['tabular-nums' as const] };
const groupOrder: CheckGroup[] = ['acilis', 'kontrol', 'kapanis'];
const GRID_DAYS = 14;
const STATS_DAYS = 30;

export function ManagerTab() {
  const today = todayKey();
  const from = addDays(today, -(STATS_DAYS - 1));
  const gridFrom = addDays(today, -(GRID_DAYS - 1));

  const tasks = useTasks();
  const calendar = useCheckCalendar(from, today, true);
  const routines = useRoutines(true);
  const canComplete = useCanComplete();

  const [taskError, setTaskError] = useState<string | null>(null);
  const [routineError, setRoutineError] = useState<string | null>(null);
  const [activeOverride, setActiveOverride] = useState<Record<string, boolean>>({});

  const open = tasks.data.filter((t) => !t.done);
  const late = open.filter((t) => taskGroup(t, today) === 'gecikti');
  const doneToday = tasks.data.filter(
    (t) => t.done && t.doneAt && toClinicLocal(t.doneAt).slice(0, 10) === today,
  );

  // Kontrol uyumu: son 30 gün, bugün henüz yapılmamışlar sayılmaz
  const dueCells = calendar.data.filter((c) => c.due && (c.day < today || c.result));
  const doneDue = dueCells.filter((c) => c.result).length;
  const compliance = dueCells.length ? Math.round((doneDue / dueCells.length) * 100) : null;

  const toggle = async (t: Task) => {
    setTaskError(null);
    try {
      await taskRepository.setDone(t.id, !t.done);
    } catch (e) {
      setTaskError(e instanceof Error ? e.message : 'Görev güncellenemedi.');
    }
    tasks.reload();
  };

  const setActive = async (id: string, active: boolean) => {
    setRoutineError(null);
    setActiveOverride((o) => ({ ...o, [id]: active }));
    try {
      await checksRepository.setActive(id, active);
    } catch (e) {
      setActiveOverride((o) => ({ ...o, [id]: !active }));
      setRoutineError(e instanceof Error ? e.message : 'Rutin güncellenemedi.');
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.stats}>
        <Stat
          icon="alert-circle-outline"
          label="Geciken görev"
          value={String(late.length)}
          color={late.length ? Colors.danger : Colors.text}
          tint={Colors.danger}
          soft={Colors.dangerSoft}
        />
        <Stat
          icon="checkmark-done-outline"
          label="Bugün tamamlanan"
          value={String(doneToday.length)}
          tint={Colors.success}
          soft={Colors.successSoft}
        />
        <Stat
          icon="shield-checkmark-outline"
          label="Kontrol uyumu · 30 gün"
          value={compliance === null ? '—' : `%${compliance}`}
          color={
            compliance === null
              ? Colors.text
              : compliance >= 90
                ? Colors.success
                : compliance >= 70
                  ? Colors.warning
                  : Colors.danger
          }
          tint={Colors.primary}
          soft={Colors.primarySoft}
        />
        <Stat
          icon="list-outline"
          label="Açık görev"
          value={String(open.length)}
          tint={Colors.textSecondary}
          soft={Colors.background}
        />
      </View>

      <View style={styles.columns}>
        <View style={styles.left}>
          <Panel title="Gecikenler" count={late.length} danger={late.length > 0}>
            {tasks.error ? (
              <Text style={styles.error}>{tasks.error}</Text>
            ) : tasks.loading && tasks.data.length === 0 ? (
              <ActivityIndicator color={Colors.primary} />
            ) : late.length === 0 ? (
              <Text style={styles.empty}>Geciken görev yok.</Text>
            ) : (
              late.map((t, i) => (
                <View key={t.id} style={i > 0 && styles.rowBorder}>
                  <TaskRow
                    task={t}
                    onToggle={toggle}
                    canComplete={canComplete(t)}
                    show="assignee"
                  />
                </View>
              ))
            )}
            {taskError ? <Text style={styles.error}>{taskError}</Text> : null}
          </Panel>

          <Panel title="Kontrol takvimi" hint="Son 14 gün">
            <CheckCalendar
              cells={calendar.data}
              from={gridFrom}
              today={today}
              loading={calendar.loading}
              error={calendar.error}
              freqOf={(id) => {
                const r = routines.data.find((x) => x.id === id);
                return r ? freqLabel(r) : undefined;
              }}
            />
          </Panel>
        </View>

        <View style={styles.right}>
          <Panel title="Ekip" hint="Açık · bugün biten">
            <Team open={open} doneToday={doneToday} today={today} />
          </Panel>

          <Panel title="Rutin kütüphanesi">
            <Text style={styles.caption}>
              Açık rutinler her gün ilgili kişinin listesine düşer.
            </Text>
            {routines.error ? (
              <Text style={styles.error}>{routines.error}</Text>
            ) : routines.loading && routines.data.length === 0 ? (
              <ActivityIndicator color={Colors.primary} />
            ) : routines.data.length === 0 ? (
              <Text style={styles.empty}>Tanımlı rutin yok.</Text>
            ) : (
              groupOrder.map((g) => {
                const list = routines.data.filter((r) => r.group === g);
                if (!list.length) return null;
                return (
                  <View key={g} style={styles.routineGroup}>
                    <Text style={styles.groupTitle}>{groupLabels[g]}</Text>
                    {list.map((r) => {
                      const active = activeOverride[r.id] ?? r.active;
                      return (
                        <View key={r.id} style={styles.routineRow}>
                          <View style={styles.routineBody}>
                            <Text style={[styles.routineTitle, !active && styles.inactive]}>
                              {r.title}
                            </Text>
                            <Text style={styles.routineMeta}>
                              {freqLabel(r)} · {roleLabels[r.role] ?? r.role}
                            </Text>
                          </View>
                          <Switch
                            value={active}
                            onValueChange={(v) => setActive(r.id, v)}
                            accessibilityLabel={`${r.title} ${active ? 'açık' : 'kapalı'}`}
                            trackColor={{ true: Colors.primary, false: '#D5DBD9' }}
                            thumbColor="#FFFFFF"
                          />
                        </View>
                      );
                    })}
                  </View>
                );
              })
            )}
            {routineError ? <Text style={styles.error}>{routineError}</Text> : null}
          </Panel>
        </View>
      </View>
    </View>
  );
}

function Stat({
  icon,
  label,
  value,
  color = Colors.text,
  tint,
  soft,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
  color?: string;
  tint: string;
  soft: string;
}) {
  return (
    <View style={styles.stat}>
      <View style={[styles.statIcon, { backgroundColor: soft }]}>
        <Ionicons name={icon} size={16} color={tint} />
      </View>
      <Text style={[styles.statValue, tabular, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Panel({
  title,
  count,
  danger,
  hint,
  children,
}: {
  title: string;
  count?: number;
  danger?: boolean;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Text style={styles.cardTitle}>{title}</Text>
        {count !== undefined ? (
          <View style={[styles.count, danger && { backgroundColor: Colors.dangerSoft }]}>
            <Text style={[styles.countText, danger && { color: Colors.danger }]}>{count}</Text>
          </View>
        ) : null}
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      {children}
    </View>
  );
}

const CELL = 22;

function CheckCalendar({
  cells,
  from,
  today,
  loading,
  error,
  freqOf,
}: {
  cells: CalendarCell[];
  from: string;
  today: string;
  loading: boolean;
  error: string | null;
  freqOf: (routineId: string) => string | undefined;
}) {
  if (error) return <Text style={styles.error}>{error}</Text>;
  if (loading && cells.length === 0) return <ActivityIndicator color={Colors.primary} />;

  const days = Array.from({ length: GRID_DAYS }, (_, i) => addDays(from, i));
  const byKey = new Map(cells.map((c) => [`${c.routineId}:${c.day}`, c]));
  const rows: { id: string; title: string; freq: string }[] = [];
  const seen = new Set<string>();
  for (const c of cells) {
    if (seen.has(c.routineId)) continue;
    seen.add(c.routineId);
    rows.push({
      id: c.routineId,
      title: c.title,
      freq: freqOf(c.routineId) ?? freqLabel({ freq: c.freq }),
    });
  }
  if (rows.length === 0) return <Text style={styles.empty}>Bu dönemde kontrol kaydı yok.</Text>;

  return (
    <View style={{ gap: Spacing.md }}>
      <View style={styles.legend}>
        <Legend label="Yapıldı" style={styles.cellDone} mark="✓" markColor="#FFFFFF" />
        <Legend label="Kaldı" style={styles.cellFail} mark="✕" markColor="#FFFFFF" />
        <Legend label="Yapılmadı" style={styles.cellMissed} />
        <Legend label="Bugün bekliyor" style={styles.cellToday} />
        <Legend label="Gün değil" style={styles.cellOff} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ gap: 4 }}>
          <View style={styles.gridRow}>
            <View style={styles.gridLabel} />
            {days.map((d) => (
              <View key={d} style={styles.dayHead}>
                <Text style={[styles.dayHeadText, d === today && styles.dayHeadToday]}>
                  {weekDayShort[isoWeekday(d) - 1][0]}
                </Text>
                <Text style={[styles.dayHeadText, tabular, d === today && styles.dayHeadToday]}>
                  {Number(d.slice(8))}
                </Text>
              </View>
            ))}
          </View>
          {rows.map((r) => (
            <View key={r.id} style={styles.gridRow}>
              <View style={styles.gridLabel}>
                <Text style={styles.gridTitle} numberOfLines={1}>
                  {r.title}
                </Text>
                <Text style={styles.gridFreq} numberOfLines={1}>
                  {r.freq}
                </Text>
              </View>
              {days.map((d) => {
                const c = byKey.get(`${r.id}:${d}`);
                return <Cell key={d} cell={c} past={d < today} />;
              })}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function Cell({ cell: c, past }: { cell?: CalendarCell; past: boolean }) {
  if (c?.result === 'kaldi') {
    return (
      <View
        style={[styles.cell, styles.cellFail]}
        accessibilityLabel={`${c.day} kaldı${c.doneByName ? ` · ${c.doneByName}` : ''}`}>
        <Text style={styles.cellMark}>✕</Text>
      </View>
    );
  }
  if (c?.result) {
    return (
      <View
        style={[styles.cell, styles.cellDone]}
        accessibilityLabel={`${c.day} yapıldı${c.doneByName ? ` · ${c.doneByName}` : ''}`}>
        <Text style={styles.cellMark}>✓</Text>
      </View>
    );
  }
  if (c?.due && past) {
    return (
      <View style={[styles.cell, styles.cellMissed]} accessibilityLabel={`${c.day} yapılmadı`} />
    );
  }
  if (c?.due) {
    return (
      <View style={[styles.cell, styles.cellToday]} accessibilityLabel={`${c.day} bekliyor`} />
    );
  }
  return <View style={[styles.cell, styles.cellOff]} />;
}

function Legend({
  label,
  style,
  mark,
  markColor,
}: {
  label: string;
  style: object;
  mark?: string;
  markColor?: string;
}) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendBox, style]}>
        {mark ? <Text style={[styles.legendMark, { color: markColor }]}>{mark}</Text> : null}
      </View>
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

function Team({ open, doneToday, today }: { open: Task[]; doneToday: Task[]; today: string }) {
  type Row = { id: string; name: string; open: number; late: boolean; done: number };
  const map = new Map<string, Row>();
  const get = (t: Task) => {
    const id = t.assigneeId ?? '';
    let r = map.get(id);
    if (!r) {
      r = { id, name: t.assigneeName ?? 'Atanmamış', open: 0, late: false, done: 0 };
      map.set(id, r);
    }
    return r;
  };
  for (const t of open) {
    const r = get(t);
    r.open += 1;
    if (taskGroup(t, today) === 'gecikti') r.late = true;
  }
  for (const t of doneToday) get(t).done += 1;

  const rows = [...map.values()].sort(
    (a, b) => (a.id === '' ? 1 : 0) - (b.id === '' ? 1 : 0) || b.open - a.open,
  );
  const max = Math.max(1, ...rows.map((r) => r.open));
  if (rows.length === 0) return <Text style={styles.empty}>Açık görev yok.</Text>;

  return (
    <View style={{ gap: Spacing.md }}>
      {rows.map((r) => (
        <View key={r.id || 'none'} style={styles.teamRow}>
          {r.id ? (
            <Avatar name={r.name} size={30} />
          ) : (
            <View style={styles.noAvatar}>
              <Ionicons name="person-outline" size={14} color={Colors.textMuted} />
            </View>
          )}
          <View style={styles.teamBody}>
            <Text style={styles.teamName} numberOfLines={1}>
              {r.name}
            </Text>
            <View style={styles.bar} accessibilityElementsHidden>
              <View
                style={[
                  styles.barFill,
                  { width: `${(r.open / max) * 100}%` },
                  r.late && { backgroundColor: Colors.danger },
                ]}
              />
            </View>
          </View>
          <Text
            style={[styles.teamOpen, tabular, r.late && { color: Colors.danger }]}
            accessibilityLabel={`${r.open} açık görev${r.late ? ', gecikeni var' : ''}`}>
            {r.open}
          </Text>
          <Text
            style={[styles.teamDone, tabular]}
            accessibilityLabel={`Bugün ${r.done} tamamlandı`}>
            ✓ {r.done}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.lg },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  stat: {
    flexGrow: 1,
    flexBasis: 140,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    gap: 4,
  },
  statIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: { fontSize: 24, fontFamily: Fonts.heading },
  statLabel: { fontSize: 12, color: Colors.textSecondary },
  columns: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg, alignItems: 'flex-start' },
  left: { flexGrow: 1, flexBasis: 520, minWidth: 0, gap: Spacing.lg },
  right: { flexGrow: 1, flexBasis: 340, minWidth: 0, gap: Spacing.lg },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  cardTitle: { fontSize: 16, fontFamily: Fonts.headingSemi, color: Colors.text },
  count: {
    minWidth: 22,
    height: 20,
    paddingHorizontal: 7,
    borderRadius: Radius.pill,
    backgroundColor: '#EEF1F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { fontSize: 12, fontFamily: Fonts.bodySemi, color: Colors.textSecondary },
  hint: { marginLeft: 'auto', fontSize: 12, color: Colors.textMuted },
  rowBorder: { borderTopWidth: 1, borderTopColor: Colors.border },
  empty: { fontSize: 13, color: Colors.textSecondary, paddingVertical: Spacing.sm },
  error: { fontSize: 13, color: Colors.danger, paddingVertical: Spacing.xs },
  caption: { fontSize: 12, color: Colors.textSecondary },
  // Takvim
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendBox: {
    width: 14,
    height: 14,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendMark: { fontSize: 9, fontFamily: Fonts.bodyBold, lineHeight: 11 },
  legendText: { fontSize: 12, color: Colors.textSecondary },
  gridRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  gridLabel: { width: 132, paddingRight: Spacing.sm },
  gridTitle: { fontSize: 12, fontFamily: Fonts.bodyMedium, color: Colors.text },
  gridFreq: { fontSize: 11, color: Colors.textMuted },
  dayHead: { width: CELL, alignItems: 'center' },
  dayHeadText: { fontSize: 10, color: Colors.textMuted, lineHeight: 13 },
  dayHeadToday: { color: Colors.text, fontFamily: Fonts.bodyBold },
  cell: {
    width: CELL,
    height: CELL,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellMark: { fontSize: 12, fontFamily: Fonts.bodyBold, color: '#FFFFFF', lineHeight: 14 },
  cellDone: { backgroundColor: Colors.success },
  cellFail: { backgroundColor: Colors.danger },
  cellMissed: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.danger,
    backgroundColor: Colors.dangerSoft,
  },
  cellToday: { borderWidth: 1.5, borderColor: Colors.primary, backgroundColor: Colors.surface },
  cellOff: { backgroundColor: '#EEF1F0' },
  // Ekip
  teamRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  noAvatar: {
    width: 30,
    height: 30,
    borderRadius: 9,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  teamBody: { flex: 1, minWidth: 0, gap: 5 },
  teamName: { fontSize: 14, fontFamily: Fonts.bodyMedium, color: Colors.text },
  bar: { height: 6, borderRadius: 3, backgroundColor: '#EEF1F0', overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: Colors.primary },
  teamOpen: {
    minWidth: 24,
    textAlign: 'right',
    fontSize: 15,
    fontFamily: Fonts.bodySemi,
    color: Colors.text,
  },
  teamDone: { minWidth: 36, textAlign: 'right', fontSize: 12, color: Colors.success },
  // Rutinler
  routineGroup: { gap: 2, paddingTop: Spacing.sm },
  groupTitle: {
    fontSize: 11,
    fontFamily: Fonts.bodySemi,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  routineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 48,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  routineBody: { flex: 1, minWidth: 0, gap: 2 },
  routineTitle: { fontSize: 14, fontFamily: Fonts.bodyMedium, color: Colors.text },
  inactive: { color: Colors.textMuted },
  routineMeta: { fontSize: 12, color: Colors.textSecondary },
});
