/**
 * Hasta sayfası "Görevler" kartı: hastaya bağlı görevler, tek dokunuşla hızlı görevler
 * ve ayrıntılı görev formu. Hasta ve telefonu göreve kendiliğinden bağlanır.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Button, Card, Chip, Divider, Segmented, TextField } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { useClinicSession } from '@/features/session/session-context';
import { Avatar, TaskRow, useCanComplete } from '@/features/tasks/task-row';
import {
  roleLabels,
  taskRepository,
  useAssignees,
  usePatientTasks,
  type Assignee,
  type Task,
} from '@/features/tasks/tasks';
import { addDays, todayKey } from '@/lib/dates';

type Preset = { key: string; role: string; title: string; dueIn: number };

const presets: Preset[] = [
  { key: 'lab', role: 'asistan', title: 'Ölçüyü laboratuvara gönder', dueIn: 0 },
  { key: 'set', role: 'asistan', title: 'Sonraki seans için seti hazırla', dueIn: 1 },
  { key: 'kontrol', role: 'resepsiyonist', title: 'Kontrol randevusu ver', dueIn: 1 },
  { key: 'ara', role: 'resepsiyonist', title: 'Yarın arayıp nasıl olduğunu sor', dueIn: 1 },
  { key: 'seans', role: 'resepsiyonist', title: 'Kalan seanslar için randevu ver', dueIn: 1 },
];

type Due = 'bugun' | 'yarin' | 'hafta' | 'yok';

const dueOptions: { value: Due; label: string }[] = [
  { value: 'bugun', label: 'Bugün' },
  { value: 'yarin', label: 'Yarın' },
  { value: 'hafta', label: '1 hafta' },
  { value: 'yok', label: 'Tarihsiz' },
];

function dueKey(due: Due) {
  const today = todayKey();
  if (due === 'bugun') return today;
  if (due === 'yarin') return addDays(today, 1);
  if (due === 'hafta') return addDays(today, 7);
  return undefined;
}

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** Rolü taşıyan ilk kişi; mümkünse kendisi dışında biri */
function pickFor(assignees: Assignee[], role: string) {
  const withRole = assignees.filter((a) => a.roles.includes(role));
  return withRole.find((a) => !a.isMe) ?? withRole[0];
}

export function PatientTasksCard({
  patientId,
  patientName,
  style,
}: {
  patientId: string;
  patientName: string;
  style?: ViewStyle;
}) {
  const { clinic, can } = useClinicSession();
  const { data: tasks, loading, error, reload } = usePatientTasks(patientId);
  const { data: assignees } = useAssignees();
  const canComplete = useCanComplete();
  const canWrite = can('gorev.yaz');

  const [given, setGiven] = useState<Record<string, boolean>>({});
  const [busyPreset, setBusyPreset] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  const open = tasks.filter((t) => !t.done);
  const done = tasks.filter((t) => t.done);

  const toggle = async (t: Task) => {
    setActionError(null);
    try {
      await taskRepository.setDone(t.id, !t.done);
      reload();
    } catch (e) {
      setActionError(errorText(e, 'Görev güncellenemedi.'));
    }
  };

  const quick = presets
    .map((p) => ({ preset: p, target: pickFor(assignees, p.role) }))
    .filter((q): q is { preset: Preset; target: Assignee } => !!q.target);

  const give = async (p: Preset, target: Assignee) => {
    setBusyPreset(p.key);
    setActionError(null);
    try {
      await taskRepository.create(clinic.id, {
        title: p.title,
        dueDate: addDays(todayKey(), p.dueIn),
        priority: 'normal',
        assigneeId: target.memberId,
        patientId,
      });
      setGiven((g) => ({ ...g, [p.key]: true }));
      reload();
    } catch (e) {
      setActionError(errorText(e, 'Görev eklenemedi.'));
    } finally {
      setBusyPreset(null);
    }
  };

  return (
    <Card
      title={open.length > 0 ? `Görevler · ${open.length}` : 'Görevler'}
      style={style}
      action={
        canWrite && !formOpen ? (
          <Pressable onPress={() => setFormOpen(true)} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.link}>+ Başka görev</Text>
          </Pressable>
        ) : undefined
      }>
      {loading && tasks.length === 0 ? <ActivityIndicator color={Colors.primary} /> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!loading && !error && open.length === 0 ? (
        <Text style={styles.empty}>Bu hasta için açık görev yok.</Text>
      ) : null}

      {open.map((t, i) => (
        <View key={t.id}>
          {i > 0 ? <Divider /> : null}
          <TaskRow
            task={t}
            onToggle={toggle}
            canComplete={canComplete(t)}
            show="assignee"
            compact
          />
        </View>
      ))}

      {done.length > 0 ? (
        <View>
          <Pressable
            onPress={() => setShowDone((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showDone }}
            style={styles.doneToggle}>
            <Ionicons
              name={showDone ? 'chevron-down' : 'chevron-forward'}
              size={14}
              color={Colors.textSecondary}
            />
            <Text style={styles.doneToggleText}>Tamamlananlar ({done.length})</Text>
          </Pressable>
          {showDone
            ? done.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  onToggle={toggle}
                  canComplete={canComplete(t)}
                  show="assignee"
                  compact
                />
              ))
            : null}
        </View>
      ) : null}

      {canWrite && quick.length > 0 ? (
        <View style={styles.quick}>
          <Text style={styles.quickTitle}>Hızlı görev</Text>
          <View style={styles.quickList}>
            {quick.map(({ preset: p, target }) => {
              const isGiven = !!given[p.key];
              const busy = busyPreset === p.key;
              return (
                <Pressable
                  key={p.key}
                  onPress={() => give(p, target)}
                  disabled={isGiven || busyPreset !== null}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isGiven || busyPreset !== null }}
                  accessibilityLabel={`${p.title}, ${target.name} (${roleLabels[p.role]})`}
                  style={({ hovered, pressed }) => [
                    styles.preset,
                    isGiven && styles.presetGiven,
                    !isGiven && (hovered || pressed) && { borderColor: Colors.primary },
                  ]}>
                  <Avatar name={target.name} size={24} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.presetTitle} numberOfLines={2}>
                      {p.title}
                    </Text>
                    <Text style={styles.presetSub}>
                      → {roleLabels[p.role]}
                      {target.isMe ? ' (siz)' : ` · ${target.name}`}
                    </Text>
                  </View>
                  {busy ? (
                    <ActivityIndicator size="small" color={Colors.primary} />
                  ) : isGiven ? (
                    <Text style={styles.givenText}>✓ Verildi</Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.caption}>
            Hasta ve telefon numarası göreve kendiliğinden eklenir.
          </Text>
        </View>
      ) : null}

      {actionError ? <Text style={styles.error}>{actionError}</Text> : null}

      {canWrite && formOpen ? (
        <TaskForm
          patientId={patientId}
          patientName={patientName}
          assignees={assignees}
          onCancel={() => setFormOpen(false)}
          onCreated={() => {
            setFormOpen(false);
            reload();
          }}
        />
      ) : null}
    </Card>
  );
}

/** Ayrıntılı görev formu; yalnızca açıkken çizilir, kapanınca durumu kendiliğinden sıfırlanır. */
function TaskForm({
  patientId,
  patientName,
  assignees,
  onCancel,
  onCreated,
}: {
  patientId: string;
  patientName: string;
  assignees: Assignee[];
  onCancel: () => void;
  onCreated: () => void;
}) {
  const { clinic } = useClinicSession();
  const [title, setTitle] = useState('');
  const [assigneeId, setAssigneeId] = useState<string | undefined>(
    () => assignees.find((a) => a.isMe)?.memberId,
  );
  const [due, setDue] = useState<Due>('bugun');
  const [urgent, setUrgent] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!title.trim()) {
      setError('Görev başlığı yazın.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await taskRepository.create(clinic.id, {
        title: title.trim(),
        dueDate: dueKey(due),
        priority: urgent ? 'yuksek' : 'normal',
        assigneeId,
        patientId,
        note,
      });
      onCreated();
    } catch (e) {
      setError(errorText(e, 'Görev eklenemedi.'));
      setSaving(false);
    }
  };

  return (
    <View style={styles.form}>
      <Text style={styles.quickTitle}>{patientName} için yeni görev</Text>
      <TextField
        label="Görev"
        required
        value={title}
        onChangeText={setTitle}
        placeholder="Ne yapılmalı?"
      />
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>Kime?</Text>
        <View style={styles.chips}>
          {assignees.map((a) => (
            <Chip
              key={a.memberId}
              label={
                a.isMe ? 'Ben' : `${a.name} · ${a.roles.map((r) => roleLabels[r] ?? r).join(', ')}`
              }
              selected={assigneeId === a.memberId}
              onPress={() => setAssigneeId(a.memberId)}
            />
          ))}
        </View>
      </View>
      <Segmented label="Ne zamana?" value={due} options={dueOptions} onChange={setDue} />
      <View style={styles.chips}>
        <Chip label="⚑ Öncelikli" selected={urgent} onPress={() => setUrgent((v) => !v)} />
      </View>
      <TextField
        label="Not (isteğe bağlı)"
        value={note}
        onChangeText={setNote}
        multiline
        placeholder="Ayrıntı ekleyin"
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.formActions}>
        <Button label="Vazgeç" variant="secondary" onPress={onCancel} disabled={saving} />
        <Button
          label={saving ? 'Kaydediliyor…' : 'Görevi ver'}
          icon="checkmark"
          onPress={submit}
          disabled={saving}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  link: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.primary },
  empty: { fontSize: 14, color: Colors.textSecondary },
  error: { fontSize: 13, color: Colors.danger },
  doneToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    alignSelf: 'flex-start',
  },
  doneToggleText: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.textSecondary },
  quick: {
    gap: Spacing.sm,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: '#F0F3F2',
  },
  quickTitle: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.text },
  quickList: { gap: 6 },
  preset: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 48,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  presetGiven: { backgroundColor: Colors.successSoft, borderColor: Colors.successSoft },
  presetTitle: { fontSize: 14, fontFamily: Fonts.bodyMedium, color: Colors.text },
  presetSub: { fontSize: 12, color: Colors.textSecondary },
  givenText: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.success },
  caption: { fontSize: 12, color: Colors.textMuted },
  form: {
    gap: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: '#F0F3F2',
  },
  field: { gap: 6 },
  fieldLabel: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
});
