/**
 * Yeni görev penceresi. "Kime?" listesi yalnızca görev verilebilecek kişileri gösterir
 * (kural veritabanında: task_assignees).
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { BottomSheet } from '@/components/bottom-sheet';
import { Button, Segmented, TextField } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { useClinicSession } from '@/features/session/session-context';
import { Avatar } from '@/features/tasks/task-row';
import {
  roleLabels,
  taskRepository,
  useAssignees,
  type Assignee,
  type TaskPriority,
} from '@/features/tasks/tasks';
import { addDays, todayKey } from '@/lib/dates';
import { supabase } from '@/lib/supabase';

type DueChoice = 'bugun' | 'yarin' | 'hafta' | 'yok';
const dueOptions: { value: DueChoice; label: string }[] = [
  { value: 'bugun', label: 'Bugün' },
  { value: 'yarin', label: 'Yarın' },
  { value: 'hafta', label: '1 hafta' },
  { value: 'yok', label: 'Tarihsiz' },
];

function dueFromChoice(c: DueChoice) {
  const t = todayKey();
  return c === 'bugun'
    ? t
    : c === 'yarin'
      ? addDays(t, 1)
      : c === 'hafta'
        ? addDays(t, 7)
        : undefined;
}

const LEVELS: { level: number; title: string }[] = [
  { level: 1, title: 'Yönetim' },
  { level: 2, title: 'Hekimler' },
  { level: 3, title: 'Ekip' },
];

type PatientHit = { id: string; name: string; phone?: string };

function roleText(a: Assignee) {
  const r = a.roles.filter((x) => x !== 'ekran').map((x) => roleLabels[x] ?? x);
  return r.join(', ');
}

export function NewTaskSheet({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (assigneeName?: string) => void;
}) {
  const { clinic, roles, can } = useClinicSession();
  const { data: people, loading: peopleLoading } = useAssignees();
  const [title, setTitle] = useState('');
  const [who, setWho] = useState<string | null>(null);
  const [patient, setPatient] = useState<PatientHit | null>(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PatientHit[]>([]);
  const [due, setDue] = useState<DueChoice>('bugun');
  const [priority, setPriority] = useState<TaskPriority>('normal');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const me = people.find((p) => p.isMe);
  const selected = who ?? me?.memberId ?? null;
  const target = people.find((p) => p.memberId === selected);
  const isManager = roles.includes('sahip') || roles.includes('yonetici');
  const isDoctor = roles.includes('hekim');
  const canSeePatients = can('hasta.temel.oku');

  const searchable = !patient && query.trim().length >= 2 && canSeePatients;
  const shownHits = searchable ? hits : [];

  useEffect(() => {
    const q = query.trim();
    if (patient || q.length < 2 || !canSeePatients) return;
    let live = true;
    const pattern = `%${q.replace(/[%,]/g, '')}%`;
    const t = setTimeout(async () => {
      const { data } = await supabase
        .from('patients')
        .select('id, first_name, last_name, phone')
        .eq('clinic_id', clinic.id)
        .is('archived_at', null)
        .or(`first_name.ilike.${pattern},last_name.ilike.${pattern},phone.ilike.${pattern}`)
        .limit(5);
      if (!live) return;
      setHits(
        (data ?? []).map((p) => ({
          id: p.id,
          name: `${p.first_name} ${p.last_name}`,
          phone: p.phone ?? undefined,
        })),
      );
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query, patient, clinic.id, canSeePatients]);

  const ruleHint = isManager
    ? 'Yönetim olarak herkese görev verebilirsiniz.'
    : isDoctor
      ? 'Hekim olarak kendinize, asistana ve resepsiyona görev verebilirsiniz.'
      : 'Kendinize görev açabilirsiniz. Ekibe iş vermek için hekim ya da yöneticiye iletin.';

  const save = async () => {
    if (!title.trim()) {
      setError('Ne yapılacağını yazın.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await taskRepository.create(clinic.id, {
        title: title.trim(),
        dueDate: dueFromChoice(due),
        priority,
        assigneeId: selected ?? undefined,
        patientId: patient?.id,
        note,
      });
      onCreated(target && !target.isMe ? target.name : undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Görev eklenemedi.');
      setBusy(false);
    }
  };

  return (
    <BottomSheet title="Yeni görev" onClose={onClose}>
      <View style={styles.form}>
        <TextField
          label="Ne yapılacak?"
          value={title}
          onChangeText={setTitle}
          placeholder="Ör. Kron ölçüsünü laboratuvara gönder"
          error={error ?? undefined}
          autoFocus
        />

        <View style={styles.block}>
          <Text style={styles.label}>Kime?</Text>
          {peopleLoading && people.length === 0 ? (
            <ActivityIndicator color={Colors.primary} />
          ) : (
            LEVELS.map((g) => {
              const list = people.filter((p) => p.level === g.level);
              if (!list.length) return null;
              return (
                <View key={g.level} style={styles.group}>
                  <Text style={styles.groupTitle}>{g.title}</Text>
                  <View style={styles.opts}>
                    {list.map((p) => {
                      const on = p.memberId === selected;
                      return (
                        <Pressable
                          key={p.memberId}
                          onPress={() => setWho(p.memberId)}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: on }}
                          style={[styles.opt, on && styles.optOn]}>
                          <Avatar name={p.name} size={22} />
                          <View>
                            <Text style={[styles.optText, on && styles.optTextOn]}>
                              {p.isMe ? 'Ben' : p.name}
                            </Text>
                            <Text style={styles.optSub}>{roleText(p)}</Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })
          )}
          <View style={styles.hintRow}>
            <Ionicons name="information-circle-outline" size={15} color={Colors.textMuted} />
            <Text style={styles.hint}>{ruleHint}</Text>
          </View>
        </View>

        {canSeePatients ? (
          <View style={styles.block}>
            <Text style={styles.label}>
              Hasta <Text style={styles.optional}>(isteğe bağlı)</Text>
            </Text>
            {patient ? (
              <View style={styles.patient}>
                <Avatar name={patient.name} size={30} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.patientName}>{patient.name}</Text>
                  {patient.phone ? <Text style={styles.optSub}>{patient.phone}</Text> : null}
                </View>
                <Pressable
                  onPress={() => {
                    setPatient(null);
                    setQuery('');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Hastayı kaldır"
                  hitSlop={8}>
                  <Ionicons name="close" size={20} color={Colors.textSecondary} />
                </Pressable>
              </View>
            ) : (
              <>
                <View style={styles.search}>
                  <Ionicons name="search" size={16} color={Colors.textMuted} />
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Ad, soyad ya da telefon"
                    placeholderTextColor={Colors.textMuted}
                    style={styles.searchInput}
                    accessibilityLabel="Hasta ara"
                  />
                </View>
                {shownHits.map((h) => (
                  <Pressable
                    key={h.id}
                    onPress={() => setPatient(h)}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.hit,
                      pressed && { backgroundColor: '#EEF4F2' },
                    ]}>
                    <Avatar name={h.name} size={26} />
                    <Text style={styles.hitName}>{h.name}</Text>
                    {h.phone ? <Text style={styles.optSub}>{h.phone}</Text> : null}
                  </Pressable>
                ))}
              </>
            )}
          </View>
        ) : null}

        <Segmented label="Ne zamana?" value={due} options={dueOptions} onChange={setDue} />
        <Segmented
          label="Öncelik"
          value={priority}
          options={[
            { value: 'normal', label: 'Normal' },
            { value: 'yuksek', label: 'Öncelikli' },
          ]}
          onChange={setPriority}
        />
        <TextField
          label="Not (isteğe bağlı)"
          value={note}
          onChangeText={setNote}
          placeholder="Ör. Renk A2, Cuma öğleden sonra uygun"
          multiline
          maxLength={1000}
        />
        <View style={styles.actions}>
          <Button label="Vazgeç" variant="secondary" onPress={onClose} />
          <Button
            label={busy ? 'Ekleniyor…' : target && !target.isMe ? 'Görevi ver' : 'Görevi ekle'}
            icon="checkmark"
            onPress={save}
            disabled={busy}
          />
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.lg, paddingBottom: Spacing.md },
  block: { gap: Spacing.sm },
  label: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  optional: { fontFamily: Fonts.body, color: Colors.textMuted },
  group: { gap: 6 },
  groupTitle: {
    fontSize: 11,
    fontFamily: Fonts.bodySemi,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: Colors.textMuted,
  },
  opts: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  opt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 44,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  optOn: { borderColor: Colors.primary, backgroundColor: Colors.primarySoft },
  optText: { fontSize: 14, fontFamily: Fonts.bodyMedium, color: Colors.text },
  optTextOn: { color: Colors.primaryDeep, fontFamily: Fonts.bodySemi },
  optSub: { fontSize: 12, color: Colors.textMuted },
  hintRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  hint: { flex: 1, fontSize: 12, color: Colors.textMuted },
  patient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.primarySoft,
  },
  patientName: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    height: 44,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  searchInput: { flex: 1, fontSize: 15, color: Colors.text, height: 42 },
  hit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.sm,
  },
  hitName: { flex: 1, fontSize: 14, color: Colors.text },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, flexWrap: 'wrap' },
});
