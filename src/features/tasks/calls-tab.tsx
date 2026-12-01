/** Görevler › Aranacaklar: resepsiyonun bugünkü arama listesi ve arama sonucu kaydı. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { CenteredMessage } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { useClinicSession } from '@/features/session/session-context';
import {
  callContext,
  callsRepository,
  outcomeInfo,
  reasonInfo,
  useCallList,
  type CallItem,
  type CallOutcome,
  type CallReason,
} from '@/features/tasks/calls';
import { Avatar } from '@/features/tasks/task-row';

const tabular = { fontVariant: ['tabular-nums' as const] };

const outcomes: { value: CallOutcome; label: string }[] = [
  { value: 'randevu', label: 'Randevu verildi' },
  { value: 'ulasilamadi', label: 'Ulaşılamadı' },
  { value: 'sonra', label: 'Daha sonra arayın dedi' },
  { value: 'istemiyor', label: 'İstemiyor' },
];

const reasonOrder: CallReason[] = ['gelmedi', 'sonraki', 'sonrasi', 'taksit', 'yarim', 'kontrol'];

export function CallsTab() {
  const router = useRouter();
  const { clinic } = useClinicSession();
  const { data, loading, error } = useCallList(true);

  const [filter, setFilter] = useState<CallReason | 'all'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [resolved, setResolved] = useState<Record<string, CallOutcome>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const resolvedCount = data.filter((c) => resolved[c.key]).length;
  const bookedCount = data.filter((c) => resolved[c.key] === 'randevu').length;
  const remaining = data.length - resolvedCount;

  const counts = new Map<CallReason, number>();
  for (const c of data) counts.set(c.reason, (counts.get(c.reason) ?? 0) + 1);
  const reasons = reasonOrder.filter((r) => counts.has(r));
  const shown = filter === 'all' ? data : data.filter((c) => c.reason === filter);

  const call = async (c: CallItem) => {
    setOpen((k) => (k === c.key ? null : c.key));
    if (c.phone) {
      try {
        await Linking.openURL(`tel:${c.phone.replace(/[^\d+]/g, '')}`);
      } catch {
        // Arama açılamazsa (ör. masaüstü tarayıcı) sonuç çubuğu yine de kullanılabilir.
      }
    }
  };

  const log = async (c: CallItem, outcome: CallOutcome) => {
    setBusy(c.key);
    setErrors((x) => {
      const next = { ...x };
      delete next[c.key];
      return next;
    });
    try {
      await callsRepository.log(clinic.id, c, outcome);
      setResolved((r) => ({ ...r, [c.key]: outcome }));
      setOpen(null);
    } catch (e) {
      const text = e instanceof Error ? e.message : 'Arama kaydedilemedi.';
      setErrors((x) => ({ ...x, [c.key]: text }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.stats}>
        <View style={styles.stat}>
          <Text style={[styles.statValue, tabular]}>{remaining}</Text>
          <Text style={styles.statLabel}>kalan arama</Text>
        </View>
        <View style={[styles.stat, { backgroundColor: Colors.successSoft }]}>
          <Text style={[styles.statValue, tabular, { color: Colors.success }]}>{bookedCount}</Text>
          <Text style={styles.statLabel}>randevu verildi</Text>
        </View>
      </View>

      {reasons.length > 1 ? (
        <View style={styles.filters}>
          <FilterChip
            label="Tümü"
            count={data.length}
            selected={filter === 'all'}
            color={Colors.primaryDeep}
            soft={Colors.primarySoft}
            onPress={() => setFilter('all')}
          />
          {reasons.map((r) => (
            <FilterChip
              key={r}
              label={reasonInfo[r].label}
              count={counts.get(r) ?? 0}
              selected={filter === r}
              color={reasonInfo[r].color}
              soft={reasonInfo[r].soft}
              onPress={() => setFilter(r)}
            />
          ))}
        </View>
      ) : null}

      <View style={styles.card}>
        {error ? (
          <Text style={styles.errorText}>{error}</Text>
        ) : loading && data.length === 0 ? (
          <ActivityIndicator color={Colors.primary} style={{ paddingVertical: Spacing.xl }} />
        ) : data.length === 0 ? (
          <CenteredMessage
            icon="call-outline"
            title="Bugün aranacak hasta yok"
            text="Liste her gün randevu, tedavi ve ödeme kayıtlarından yeniden oluşur."
          />
        ) : (
          shown.map((c, i) => {
            const info = reasonInfo[c.reason];
            const outcome = resolved[c.key];
            const expanded = open === c.key && !outcome;
            return (
              <View key={c.key} style={[styles.item, i > 0 && styles.itemBorder]}>
                <View style={[styles.row, outcome && styles.rowDone]}>
                  <Avatar name={c.name} size={38} />
                  <View style={styles.body}>
                    <View style={styles.titleRow}>
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/hastalar/[id]', params: { id: c.patientId } })
                        }
                        accessibilityRole="link"
                        hitSlop={6}>
                        <Text style={styles.name}>{c.name}</Text>
                      </Pressable>
                      <View style={[styles.chip, { backgroundColor: info.soft }]}>
                        <Text style={[styles.chipText, { color: info.color }]}>{info.label}</Text>
                      </View>
                      {c.attempts > 0 ? (
                        <View style={[styles.chip, { backgroundColor: Colors.warningSoft }]}>
                          <Text style={[styles.chipText, { color: Colors.warning }]}>
                            {c.attempts + 1}. deneme
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.context}>{callContext(c)}</Text>
                    {c.phone ? (
                      <Text style={[styles.phone, tabular]}>{c.phone}</Text>
                    ) : (
                      <Text style={styles.noPhone}>Telefon kayıtlı değil</Text>
                    )}
                  </View>
                  {outcome ? (
                    <View style={styles.result}>
                      <Ionicons
                        name={outcome === 'randevu' ? 'checkmark-circle' : 'checkmark-done-outline'}
                        size={16}
                        color={outcome === 'randevu' ? Colors.success : Colors.textMuted}
                      />
                      <Text
                        style={[
                          styles.resultText,
                          outcome === 'randevu' && { color: Colors.success },
                        ]}>
                        {outcomeInfo[outcome]}
                      </Text>
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => call(c)}
                      accessibilityRole="button"
                      accessibilityLabel={`${c.name} ara`}
                      accessibilityState={{ expanded }}
                      style={({ pressed }) => [
                        styles.callBtn,
                        expanded && styles.callBtnOpen,
                        pressed && { opacity: 0.85 },
                      ]}>
                      <Ionicons
                        name="call"
                        size={16}
                        color={expanded ? Colors.primaryDeep : '#FFFFFF'}
                      />
                      <Text style={[styles.callText, expanded && { color: Colors.primaryDeep }]}>
                        Ara
                      </Text>
                    </Pressable>
                  )}
                </View>

                {outcome === 'randevu' ? (
                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: '/takvim/yeni',
                        params:
                          c.reason === 'sonraki' && c.refId
                            ? { patientId: c.patientId, sonraki: c.refId }
                            : { patientId: c.patientId },
                      })
                    }
                    accessibilityRole="link"
                    style={styles.calLink}>
                    <Ionicons name="calendar-outline" size={14} color={Colors.primary} />
                    <Text style={styles.calLinkText}>Randevuyu takvime gir</Text>
                  </Pressable>
                ) : null}

                {expanded ? (
                  <View style={styles.outcomes}>
                    <Text style={styles.outcomeTitle}>Arama sonucu</Text>
                    <View style={styles.outcomeRow}>
                      {outcomes.map((o) => (
                        <Pressable
                          key={o.value}
                          onPress={() => log(c, o.value)}
                          disabled={busy === c.key}
                          accessibilityRole="button"
                          style={({ pressed }) => [
                            styles.outcomeBtn,
                            o.value === 'randevu' && styles.outcomeBtnPrimary,
                            (pressed || busy === c.key) && { opacity: 0.7 },
                          ]}>
                          <Text
                            style={[
                              styles.outcomeText,
                              o.value === 'randevu' && { color: '#FFFFFF' },
                            ]}>
                            {o.label}
                          </Text>
                        </Pressable>
                      ))}
                      {busy === c.key ? <ActivityIndicator color={Colors.primary} /> : null}
                    </View>
                  </View>
                ) : null}

                {errors[c.key] ? <Text style={styles.errorText}>{errors[c.key]}</Text> : null}
              </View>
            );
          })
        )}
      </View>

      <View style={[styles.card, styles.explain]}>
        <Text style={styles.explainTitle}>Liste nereden geliyor?</Text>
        {reasonOrder.map((r) => (
          <View key={r} style={styles.explainRow}>
            <View
              style={[styles.chip, styles.explainChip, { backgroundColor: reasonInfo[r].soft }]}>
              <Text style={[styles.chipText, { color: reasonInfo[r].color }]}>
                {reasonInfo[r].label}
              </Text>
            </View>
            <Text style={styles.explainText}>{reasonInfo[r].source}</Text>
          </View>
        ))}
        <Text style={styles.explainNote}>
          Ulaşılamayan hasta ertesi gün, &quot;daha sonra&quot; diyen hasta 2 gün sonra yeniden
          listeye düşer.
        </Text>
      </View>
    </View>
  );
}

function FilterChip({
  label,
  count,
  selected,
  color,
  soft,
  onPress,
}: {
  label: string;
  count: number;
  selected: boolean;
  color: string;
  soft: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.filter, selected ? { backgroundColor: soft, borderColor: color } : null]}>
      <Text style={[styles.filterText, selected && { color }]}>{label}</Text>
      <Text style={[styles.filterCount, tabular, selected && { color }]}>{count}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.md },
  stats: { flexDirection: 'row', gap: Spacing.md },
  stat: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: 2,
  },
  statValue: { fontSize: 24, fontFamily: Fonts.heading, color: Colors.text },
  statLabel: { fontSize: 13, color: Colors.textSecondary },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  filter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  filterText: { fontSize: 13, fontFamily: Fonts.bodyMedium, color: Colors.textSecondary },
  filterCount: { fontSize: 12, fontFamily: Fonts.bodySemi, color: Colors.textMuted },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  item: { paddingVertical: Spacing.md, gap: Spacing.sm },
  itemBorder: { borderTopWidth: 1, borderTopColor: Colors.border },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  rowDone: { opacity: 0.6 },
  body: { flex: 1, minWidth: 0, gap: 4 },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  name: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  chip: {
    height: 22,
    paddingHorizontal: 8,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontSize: 12, fontFamily: Fonts.bodyMedium },
  context: { fontSize: 13, color: Colors.textSecondary },
  phone: { fontSize: 13, fontFamily: Fonts.bodyMedium, color: Colors.text },
  noPhone: { fontSize: 13, color: Colors.textMuted, fontStyle: 'italic' },
  callBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primary,
  },
  callBtnOpen: { backgroundColor: Colors.primarySoft },
  callText: { fontSize: 14, fontFamily: Fonts.bodySemi, color: '#FFFFFF' },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: 170,
    paddingTop: 2,
  },
  resultText: {
    flexShrink: 1,
    fontSize: 12,
    fontFamily: Fonts.bodyMedium,
    color: Colors.textMuted,
  },
  calLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 4,
    minHeight: 32,
    paddingHorizontal: 4,
  },
  calLinkText: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.primary },
  outcomes: {
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  outcomeTitle: { fontSize: 12, fontFamily: Fonts.bodySemi, color: Colors.textSecondary },
  outcomeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm },
  outcomeBtn: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  outcomeBtnPrimary: { backgroundColor: Colors.success, borderColor: Colors.success },
  outcomeText: { fontSize: 14, fontFamily: Fonts.bodyMedium, color: Colors.text },
  errorText: { fontSize: 13, color: Colors.danger, paddingVertical: Spacing.xs },
  explain: { paddingVertical: Spacing.lg, gap: Spacing.sm },
  explainTitle: { fontSize: 15, fontFamily: Fonts.headingSemi, color: Colors.text },
  explainRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  explainChip: { minWidth: 112 },
  explainText: { flex: 1, fontSize: 13, color: Colors.textSecondary, paddingTop: 2 },
  explainNote: { fontSize: 12, color: Colors.textMuted, paddingTop: Spacing.xs },
});
