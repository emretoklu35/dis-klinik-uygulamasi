/** Görev satırı: işaret kutusu, başlık, hasta, veren/atanan, son tarih. Tüm görev ekranlarında ortak. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { useClinicSession } from '@/features/session/session-context';
import { dueLabel, taskGroup, type Task } from '@/features/tasks/tasks';

export function initials(name?: string) {
  if (!name) return '·';
  return name
    .replace(/^(Dr\.|Dt\.)\s*/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toLocaleUpperCase('tr-TR'))
    .join('');
}

export function Avatar({ name, size = 26 }: { name?: string; size?: number }) {
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size * 0.3 }]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.38 }]}>{initials(name)}</Text>
    </View>
  );
}

/** Görevin tamamlanabilir olup olmadığı (veritabanı kuralıyla aynı) */
export function useCanComplete() {
  const { member, roles, can } = useClinicSession();
  const isManager = roles.includes('sahip') || roles.includes('yonetici');
  return (t: Task) =>
    can('gorev.yaz') && (isManager || !t.assigneeId || t.assigneeId === member.id);
}

export function TaskRow({
  task: t,
  onToggle,
  canComplete,
  show = 'assignee',
  compact = false,
}: {
  task: Task;
  onToggle: (t: Task) => void;
  canComplete: boolean;
  /** Satırda kimin gösterileceği: görevi alan ya da veren */
  show?: 'assignee' | 'giver' | 'none';
  /** Dar kartlar (ör. hasta sayfası): hasta bilgisi ve sağ sütun gizlenir, tarih alta iner */
  compact?: boolean;
}) {
  const router = useRouter();
  const late = !t.done && taskGroup(t) === 'gecikti';
  const who =
    show === 'assignee' ? t.assigneeName : show === 'giver' ? t.assignedByName : undefined;
  const meta: string[] = [];
  if (show === 'assignee' && t.assigneeName) meta.push(`Alan: ${t.assigneeName}`);
  if (t.assignedByName && t.assignedByName !== t.assigneeName && show !== 'none')
    meta.push(`Veren: ${t.assignedByName}`);
  if (t.done && t.doneByName) meta.push(`✓ ${t.doneByName}`);

  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => onToggle(t)}
        disabled={!canComplete}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: t.done, disabled: !canComplete }}
        accessibilityLabel={
          canComplete
            ? `${t.done ? 'Geri al' : 'Tamamla'}: ${t.title}`
            : `Yalnızca ${t.assigneeName ?? 'görevin sahibi'} tamamlayabilir`
        }
        hitSlop={8}
        style={[styles.box, t.done && styles.boxDone, !canComplete && !t.done && styles.boxLocked]}>
        {t.done ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
      </Pressable>

      <View style={styles.body}>
        <View style={styles.titleRow}>
          {t.priority === 'yuksek' && !t.done ? (
            <Ionicons name="flag" size={14} color={Colors.warning} accessibilityLabel="Öncelikli" />
          ) : null}
          <Text style={[styles.title, t.done && styles.titleDone]}>{t.title}</Text>
        </View>
        <View style={styles.chips}>
          {t.patientId && !compact ? (
            <Pressable
              onPress={() =>
                router.push({ pathname: '/hastalar/[id]', params: { id: t.patientId! } })
              }
              accessibilityRole="link"
              style={[styles.chip, { backgroundColor: Colors.primarySoft }]}>
              <Ionicons name="person-outline" size={12} color={Colors.primaryDeep} />
              <Text style={[styles.chipText, { color: Colors.primaryDeep }]}>{t.patientName}</Text>
            </Pressable>
          ) : null}
          {t.patientPhone && !t.done && !compact ? (
            <View style={[styles.chip, { backgroundColor: '#F2F4F3' }]}>
              <Ionicons name="call-outline" size={12} color={Colors.textSecondary} />
              <Text style={styles.chipText}>{t.patientPhone}</Text>
            </View>
          ) : null}
          {t.source === 'kontrol' ? (
            <View style={[styles.chip, { backgroundColor: '#EEF2FB' }]}>
              <Ionicons name="flask-outline" size={12} color="#1E4FBF" />
              <Text style={[styles.chipText, { color: '#1E4FBF' }]}>Kontrol</Text>
            </View>
          ) : null}
          {compact ? (
            <Text style={[styles.meta, late && styles.dueLate]}>
              {t.done ? 'Tamamlandı' : dueLabel(t.dueDate)}
            </Text>
          ) : null}
          {meta.length ? <Text style={styles.meta}>{meta.join(' · ')}</Text> : null}
        </View>
        {t.note && !t.done ? (
          <Text style={styles.note} numberOfLines={2}>
            {t.note}
          </Text>
        ) : null}
      </View>

      {who && !compact ? (
        <View style={styles.who}>
          <Avatar name={who} />
        </View>
      ) : null}
      {compact ? null : (
        <Text style={[styles.due, late && styles.dueLate, t.done && { color: Colors.textMuted }]}>
          {t.done ? 'Tamamlandı' : dueLabel(t.dueDate)}
        </Text>
      )}
    </View>
  );
}

export function SectionHeader({
  title,
  count,
  tone = 'plain',
  hint,
}: {
  title: string;
  count?: number;
  tone?: 'plain' | 'danger' | 'primary';
  hint?: string;
}) {
  const color =
    tone === 'danger' ? Colors.danger : tone === 'primary' ? Colors.primary : Colors.textMuted;
  return (
    <View style={styles.section}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={styles.sectionTitle}>{title}</Text>
      {count !== undefined ? (
        <View
          style={[
            styles.count,
            tone === 'danger' && { backgroundColor: Colors.dangerSoft },
            tone === 'primary' && { backgroundColor: Colors.primarySoft },
          ]}>
          <Text
            style={[styles.countText, { color: tone === 'plain' ? Colors.textSecondary : color }]}>
            {count}
          </Text>
        </View>
      ) : null}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
  },
  box: {
    width: 24,
    height: 24,
    marginTop: 1,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: '#B8C3BF',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
  },
  boxDone: { backgroundColor: Colors.success, borderColor: Colors.success },
  boxLocked: { borderStyle: 'dashed', backgroundColor: '#F5F6F4' },
  body: { flex: 1, minWidth: 0, gap: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flexShrink: 1, fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  titleDone: {
    color: Colors.textMuted,
    textDecorationLine: 'line-through',
    fontFamily: Fonts.body,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 22,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  chipText: { fontSize: 12, fontFamily: Fonts.bodyMedium, color: Colors.textSecondary },
  meta: { fontSize: 12, color: Colors.textMuted },
  note: { fontSize: 13, color: Colors.textSecondary },
  who: { paddingTop: 1 },
  due: {
    minWidth: 72,
    textAlign: 'right',
    fontSize: 13,
    color: Colors.textSecondary,
    paddingTop: 3,
  },
  dueLate: { color: Colors.danger, fontFamily: Fonts.bodySemi },
  avatar: { backgroundColor: Colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: Fonts.headingSemi, color: Colors.primaryDeep },
  section: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingTop: Spacing.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
  sectionTitle: { fontSize: 15, fontFamily: Fonts.headingSemi, color: Colors.text },
  count: {
    minWidth: 22,
    height: 20,
    paddingHorizontal: 7,
    borderRadius: Radius.pill,
    backgroundColor: '#EEF1F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { fontSize: 12, fontFamily: Fonts.bodySemi },
  hint: { marginLeft: 'auto', fontSize: 12, color: Colors.textMuted },
});
