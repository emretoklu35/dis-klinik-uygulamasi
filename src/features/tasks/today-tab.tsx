/**
 * "Günüm": giriş yapan kişiye verilen görevler ve bugünkü kontrolleri
 * (açılış listesi, sterilizasyon/bakım kontrolleri, kapanış listesi).
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Card, CenteredMessage, Divider } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { useClinicSession } from '@/features/session/session-context';
import {
  checksRepository,
  groupLabels,
  useDayChecks,
  type CheckGroup,
  type CheckResult,
  type DayCheck,
} from '@/features/tasks/checks';
import { SectionHeader, TaskRow, useCanComplete } from '@/features/tasks/task-row';
import { taskGroup, taskRepository, useTasks, type Task } from '@/features/tasks/tasks';
import { todayKey } from '@/lib/dates';

const time = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '';

export function useTaskToggle(reload: () => void) {
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const toggle = async (t: Task) => {
    setError(null);
    setPending((p) => ({ ...p, [t.id]: !t.done }));
    try {
      await taskRepository.setDone(t.id, !t.done);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Görev güncellenemedi.');
    } finally {
      setPending(({ [t.id]: _x, ...rest }) => rest);
      reload();
    }
  };
  const apply = (list: Task[]) =>
    list.map((t) => (t.id in pending ? { ...t, done: pending[t.id] } : t));
  return { toggle, apply, error };
}

const GROUPS: {
  key: ReturnType<typeof taskGroup>;
  title: string;
  tone: 'danger' | 'primary' | 'plain';
}[] = [
  { key: 'gecikti', title: 'Gecikmiş', tone: 'danger' },
  { key: 'bugun', title: 'Bugün', tone: 'primary' },
  { key: 'yakin', title: 'Yaklaşan', tone: 'plain' },
  { key: 'tarihsiz', title: 'Tarihsiz', tone: 'plain' },
];

export function GroupedTasks({
  tasks,
  onToggle,
  show,
  empty,
}: {
  tasks: Task[];
  onToggle: (t: Task) => void;
  show: 'assignee' | 'giver';
  empty: string;
}) {
  const canComplete = useCanComplete();
  const open = tasks.filter((t) => !t.done);
  if (open.length === 0) return <Text style={styles.empty}>{empty}</Text>;
  return (
    <View>
      {GROUPS.map((g) => {
        const list = open.filter((t) => taskGroup(t) === g.key);
        if (!list.length) return null;
        return (
          <View key={g.key}>
            <SectionHeader title={g.title} count={list.length} tone={g.tone} />
            {list.map((t, i) => (
              <View key={t.id}>
                {i > 0 ? <Divider /> : null}
                <TaskRow task={t} onToggle={onToggle} canComplete={canComplete(t)} show={show} />
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

export function TodayTab() {
  const { member } = useClinicSession();
  const today = todayKey();
  const tasks = useTasks();
  const checks = useDayChecks(today);
  const { toggle, apply, error } = useTaskToggle(tasks.reload);
  const canComplete = useCanComplete();
  const [showDone, setShowDone] = useState(false);

  const mine = apply(tasks.data).filter((t) => t.assigneeId === member.id);
  const open = mine.filter((t) => !t.done);
  const doneToday = mine.filter((t) => t.done && t.doneAt && t.doneAt.slice(0, 10) >= today);
  const myChecks = checks.data.filter((c) => c.isMine);
  const dueTasks = open.filter((t) => t.dueDate && t.dueDate <= today);
  const total = myChecks.length + dueTasks.length + doneToday.length;
  const done = myChecks.filter((c) => c.result).length + doneToday.length;

  const loading =
    (tasks.loading && tasks.data.length === 0) || (checks.loading && !checks.data.length);

  return (
    <View style={styles.wrap}>
      {total > 0 ? <Progress done={done} total={total} /> : null}

      <View style={styles.columns}>
        <View style={styles.main}>
          <Card title="Bana verilenler">
            {tasks.error ? (
              <CenteredMessage icon="alert-circle-outline" title={tasks.error} />
            ) : loading ? (
              <ActivityIndicator color={Colors.primary} />
            ) : (
              <GroupedTasks
                tasks={open}
                onToggle={toggle}
                show="giver"
                empty="Size verilmiş açık görev yok."
              />
            )}
            {doneToday.length ? (
              <Pressable
                onPress={() => setShowDone((v) => !v)}
                accessibilityRole="button"
                style={styles.more}>
                <Text style={styles.moreText}>
                  {showDone
                    ? 'Bugün tamamlananları gizle'
                    : `Bugün tamamlanan (${doneToday.length})`}
                </Text>
                <Ionicons
                  name={showDone ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={Colors.primary}
                />
              </Pressable>
            ) : null}
            {showDone
              ? doneToday.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    onToggle={toggle}
                    canComplete={canComplete(t)}
                    show="giver"
                  />
                ))
              : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </Card>
        </View>

        <View style={styles.side}>
          {checks.error ? (
            <Card>
              <CenteredMessage icon="alert-circle-outline" title={checks.error} />
            </Card>
          ) : (
            (['acilis', 'kontrol', 'kapanis'] as CheckGroup[]).map((g) => {
              const list = myChecks.filter((c) => c.group === g);
              if (!list.length) return null;
              const n = list.filter((c) => c.result).length;
              return (
                <Card
                  key={g}
                  title={groupLabels[g]}
                  action={<Text style={styles.count}>{`${n}/${list.length}`}</Text>}>
                  {list.map((c, i) => (
                    <View key={c.routineId}>
                      {i > 0 ? <Divider /> : null}
                      <CheckRow check={c} day={today} onChanged={checks.reload} />
                    </View>
                  ))}
                </Card>
              );
            })
          )}
          {!checks.loading && !checks.error && myChecks.length === 0 ? (
            <Card title="Bugünkü kontroller">
              <Text style={styles.empty}>Bugün size ait bir kontrol yok.</Text>
            </Card>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function Progress({ done, total }: { done: number; total: number }) {
  const pct = Math.round((done / Math.max(total, 1)) * 100);
  return (
    <View
      style={styles.progress}
      accessibilityLabel={`Bugünkü işlerin ${done}/${total} tamamlandı`}>
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={styles.progressTitle}>
          {done === total ? 'Bugünkü işler tamam 🎉' : `Bugün ${total - done} iş kaldı`}
        </Text>
        <View style={styles.bar}>
          <View style={[styles.barFill, { width: `${pct}%` }]} />
        </View>
      </View>
      <Text style={styles.progressNum}>
        {done}/{total}
      </Text>
    </View>
  );
}

function CheckRow({
  check: c,
  day,
  onChanged,
}: {
  check: DayCheck;
  day: string;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState<CheckResult | null>(null);
  const [lot, setLot] = useState('');
  const [optimistic, setOptimistic] = useState<CheckResult | null | undefined>(undefined);
  const result = optimistic === undefined ? c.result : (optimistic ?? undefined);

  const save = async (r: CheckResult) => {
    setBusy(true);
    setError(null);
    setOptimistic(r);
    try {
      await checksRepository.log(c.routineId, day, r, lot);
      setChoice(null);
    } catch (e) {
      setOptimistic(undefined);
      setError(e instanceof Error ? e.message : 'Kaydedilemedi.');
    } finally {
      setBusy(false);
      onChanged();
    }
  };
  const undo = async () => {
    setBusy(true);
    setError(null);
    setOptimistic(null);
    try {
      await checksRepository.undo(c.routineId, day);
    } catch (e) {
      setOptimistic(undefined);
      setError(e instanceof Error ? e.message : 'Geri alınamadı.');
    } finally {
      setBusy(false);
      onChanged();
    }
  };

  const doneMeta = result
    ? `✓ ${c.doneByName ?? 'Siz'}${c.doneAt ? ` · ${time(c.doneAt)}` : ''}${c.lot ? ` · lot ${c.lot}` : ''}`
    : '';

  if (!c.needsResult) {
    return (
      <View>
        <Pressable
          onPress={() => (result ? undo() : save('yapildi'))}
          disabled={busy}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: !!result, busy }}
          style={styles.check}>
          <View style={[styles.box, result && styles.boxDone]}>
            {result ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.checkTitle, result && styles.checkDone]}>{c.title}</Text>
            {result ? <Text style={styles.meta}>{doneMeta}</Text> : null}
          </View>
        </Pressable>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
    );
  }

  return (
    <View style={styles.resultCheck}>
      <View style={styles.check}>
        <View
          style={[
            styles.box,
            result === 'gecti' && styles.boxDone,
            result === 'kaldi' && styles.boxFail,
          ]}>
          {result === 'gecti' ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
          {result === 'kaldi' ? <Ionicons name="close" size={16} color="#FFFFFF" /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.checkTitle}>{c.title}</Text>
          <Text style={styles.meta}>
            {result
              ? `${result === 'gecti' ? 'Geçti' : 'Kaldı'} · ${doneMeta.slice(2)}`
              : 'Sonuç girilecek'}
          </Text>
        </View>
        {result ? (
          <Pressable onPress={undo} disabled={busy} accessibilityRole="button" hitSlop={6}>
            <Text style={styles.link}>Geri al</Text>
          </Pressable>
        ) : null}
      </View>

      {!result ? (
        <View style={styles.resultBox}>
          <View style={styles.resultBtns}>
            <Pressable
              onPress={() => setChoice('gecti')}
              accessibilityRole="radio"
              accessibilityState={{ selected: choice === 'gecti' }}
              style={[
                styles.res,
                { borderColor: Colors.success },
                choice === 'gecti' && { backgroundColor: Colors.successSoft },
              ]}>
              <Text style={[styles.resText, { color: Colors.success }]}>✓ Geçti</Text>
            </Pressable>
            <Pressable
              onPress={() => setChoice('kaldi')}
              accessibilityRole="radio"
              accessibilityState={{ selected: choice === 'kaldi' }}
              style={[
                styles.res,
                { borderColor: Colors.danger },
                choice === 'kaldi' && { backgroundColor: Colors.dangerSoft },
              ]}>
              <Text style={[styles.resText, { color: Colors.danger }]}>✕ Kaldı</Text>
            </Pressable>
          </View>
          <TextInput
            value={lot}
            onChangeText={setLot}
            placeholder="Gösterge lot / döngü no (isteğe bağlı)"
            placeholderTextColor={Colors.textMuted}
            style={styles.lot}
            maxLength={60}
            accessibilityLabel="Lot numarası"
          />
          <Pressable
            onPress={() => choice && save(choice)}
            disabled={!choice || busy}
            accessibilityRole="button"
            style={[styles.save, (!choice || busy) && { opacity: 0.45 }]}>
            <Text style={styles.saveText}>{busy ? 'Kaydediliyor…' : 'Sonucu kaydet'}</Text>
          </Pressable>
        </View>
      ) : null}

      {result === 'kaldi' ? (
        <View style={styles.alert}>
          <Text style={styles.alertTitle}>Kontrol başarısız</Text>
          <Text style={styles.alertText}>
            Yönetime otomatik görev açıldı. Sterilizasyon testiyse hemen aynı döngüyle tekrarlayın;
            tekrar başarısız olursa cihazı servis gelene kadar kullanmayın.
          </Text>
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.lg },
  columns: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg, alignItems: 'flex-start' },
  main: { flexGrow: 999, flexBasis: 480, minWidth: 0, gap: Spacing.lg },
  side: { flexGrow: 1, flexBasis: 340, minWidth: 0, gap: Spacing.lg },
  empty: { fontSize: 14, color: Colors.textSecondary, paddingVertical: Spacing.sm },
  error: { fontSize: 13, color: Colors.danger, marginTop: 4 },
  count: { fontSize: 13, color: Colors.textSecondary, fontFamily: Fonts.bodyMedium },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingTop: Spacing.sm,
  },
  moreText: { fontSize: 14, color: Colors.primary, fontFamily: Fonts.bodyMedium },
  progress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    padding: Spacing.lg,
    borderRadius: 16,
    backgroundColor: Colors.ink,
  },
  progressTitle: { fontSize: 16, fontFamily: Fonts.headingSemi, color: '#FFFFFF' },
  progressNum: { fontSize: 22, fontFamily: Fonts.heading, color: Colors.mint },
  bar: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.15)',
    overflow: 'hidden',
  },
  barFill: { height: 6, borderRadius: 3, backgroundColor: Colors.mint },
  check: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 44,
    paddingVertical: 6,
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: '#B8C3BF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxDone: { backgroundColor: Colors.success, borderColor: Colors.success },
  boxFail: { backgroundColor: Colors.danger, borderColor: Colors.danger },
  checkTitle: { fontSize: 15, color: Colors.text, fontFamily: Fonts.bodyMedium },
  checkDone: { color: Colors.textMuted, textDecorationLine: 'line-through' },
  meta: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  link: { fontSize: 13, color: Colors.primary, fontFamily: Fonts.bodyMedium },
  resultCheck: { gap: Spacing.sm, paddingVertical: 4 },
  resultBox: {
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: '#FFFBF3',
    borderWidth: 1,
    borderColor: '#F3E3C4',
  },
  resultBtns: { flexDirection: 'row', gap: Spacing.sm },
  res: {
    flex: 1,
    height: 42,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resText: { fontSize: 14, fontFamily: Fonts.bodySemi },
  lot: {
    height: 40,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    paddingHorizontal: Spacing.md,
    fontSize: 14,
    color: Colors.text,
  },
  save: {
    height: 40,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: { color: '#FFFFFF', fontSize: 14, fontFamily: Fonts.bodySemi },
  alert: {
    gap: 4,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.dangerSoft,
  },
  alertTitle: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.danger },
  alertText: { fontSize: 13, color: '#7A1A12', lineHeight: 19 },
});
