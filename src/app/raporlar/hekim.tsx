import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useRouter } from 'expo-router';
import { useMemo, useState, type ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/ui';
import { useHomeBack } from '@/hooks/use-home-back';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import {
  defaultRange,
  Initials,
  RangeButton,
  reportStyles as rs,
  StatTile,
  TileGrid,
} from '@/features/reports/components';
import {
  previousRange,
  reportsRepository,
  useReport,
  type CompletedTreatment,
  type DateRange,
  type DoctorPerformance,
} from '@/features/reports/reports';
import { useClinicSession } from '@/features/session/session-context';
import { formatTL } from '@/lib/money';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Önceki döneme göre değişim yüzdesi; önceki dönem boşsa gösterilmez */
function change(now: number, before: number | undefined) {
  if (before === undefined || before === 0) return null;
  return Math.round(((now - before) / before) * 100);
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);

function duration(min: number) {
  if (min <= 0) return '—';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h} sa ${m} dk` : `${h} sa`) : `${m} dk`;
}

export default function DoctorPerformanceReport() {
  const { backOptions } = useHomeBack();
  const router = useRouter();
  const { can } = useClinicSession();
  const all = can('rapor.oku');
  const [range, setRange] = useState<DateRange>(defaultRange);
  const prevRange = useMemo(() => previousRange(range), [range]);

  const { data, loading, error } = useReport<DoctorPerformance>(
    reportsRepository.doctorPerformance,
    range,
  );
  const { data: prev } = useReport<DoctorPerformance>(
    reportsRepository.doctorPerformance,
    prevRange,
  );
  const { data: treatments } = useReport<CompletedTreatment>(
    reportsRepository.completedTreatments,
    range,
  );

  const prevById = new Map(prev.map((d) => [d.doctorId, d]));
  const sum = (rows: DoctorPerformance[], k: keyof DoctorPerformance) =>
    rows.reduce((s, d) => s + (Number(d[k]) || 0), 0);
  const totalRevenue = sum(data, 'doneAmount');
  const topRevenue = Math.max(0, ...data.map((d) => d.doneAmount));

  // Hekim başına en çok yapılan 3 işlem
  const topProcs = new Map<string, { name: string; count: number }[]>();
  for (const [doctorId, list] of treatments.reduce((m, t) => {
    const x = m.get(t.doctorId) ?? new Map<string, number>();
    x.set(t.procedure, (x.get(t.procedure) ?? 0) + 1);
    return m.set(t.doctorId, x);
  }, new Map<string, Map<string, number>>())) {
    topProcs.set(
      doctorId,
      [...list.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 3),
    );
  }

  return (
    <Screen inStack>
      <Stack.Screen options={backOptions} />
      <RangeButton range={range} onChange={setRange} />
      <Text style={rs.small}>
        {all
          ? 'Değişimler aynı uzunluktaki bir önceki döneme göredir.'
          : 'Yalnızca kendi performansınız gösterilir. Değişimler bir önceki döneme göredir.'}
      </Text>

      <TileGrid>
        <StatTile icon="medkit-outline" label="Seans" value={String(sum(data, 'visits'))} />
        <StatTile
          icon="person-add-outline"
          label="Yeni hasta"
          value={String(sum(data, 'newPatients'))}
        />
        <StatTile icon="cash" label="Tedavi geliri" value={formatTL(totalRevenue)} tone="green" />
        <StatTile
          icon="wallet-outline"
          label="Tahsilat"
          value={formatTL(sum(data, 'collected'))}
          tone="orange"
        />
      </TileGrid>

      {error ? (
        <Text style={rs.empty}>{error}</Text>
      ) : loading && data.length === 0 ? (
        <ActivityIndicator color={Colors.primary} />
      ) : data.length === 0 ? (
        <Text style={rs.empty}>Bu dönemde hekim verisi yok.</Text>
      ) : (
        <View style={styles.cards}>
          {data.map((d) => {
            const p = prevById.get(d.doctorId);
            const share = pct(d.doneAmount, totalRevenue);
            const accept = pct(d.plansAccepted, d.plansCreated);
            const noShow = pct(d.noShow, d.booked);
            const procs = topProcs.get(d.doctorId) ?? [];
            return (
              <View key={d.doctorId} style={styles.card}>
                <View style={styles.head}>
                  <Initials name={d.doctorName} size={48} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.name}>{d.doctorName}</Text>
                    <Text style={rs.small}>
                      {d.patients} hasta · {d.doneCount} tedavi kalemi
                      {d.chairMinutes > 0 ? ` · ${duration(d.chairMinutes)} koltukta` : ''}
                    </Text>
                  </View>
                  {all && share !== null && data.length > 1 ? (
                    <View style={rs.badge}>
                      <Text style={rs.badgeText}>Gelirin %{share}</Text>
                    </View>
                  ) : null}
                </View>
                {all && data.length > 1 ? (
                  <View style={styles.bar} accessibilityElementsHidden>
                    <View
                      style={[
                        styles.barFill,
                        { width: `${topRevenue ? (d.doneAmount / topRevenue) * 100 : 0}%` },
                      ]}
                    />
                  </View>
                ) : null}

                <View style={styles.metrics}>
                  <Metric
                    icon="medkit-outline"
                    label="Seans"
                    value={String(d.visits)}
                    delta={change(d.visits, p?.visits)}
                  />
                  <Metric
                    icon="person-add-outline"
                    label="Yeni hasta"
                    value={String(d.newPatients)}
                    delta={change(d.newPatients, p?.newPatients)}
                  />
                  <Metric
                    icon="cash-outline"
                    label="Tedavi geliri"
                    value={formatTL(d.doneAmount)}
                    delta={change(d.doneAmount, p?.doneAmount)}
                  />
                  <Metric
                    icon="wallet-outline"
                    label="Tahsilat"
                    value={formatTL(d.collected)}
                    delta={change(d.collected, p?.collected)}
                  />
                  <Metric
                    icon="trending-up-outline"
                    label="Seans başına"
                    value={d.visits ? formatTL(Math.round(d.doneAmount / d.visits)) : '—'}
                  />
                  <Metric
                    icon="document-text-outline"
                    label="Plan kabulü"
                    value={accept === null ? '—' : `%${accept}`}
                    hint={d.plansCreated ? `${d.plansAccepted}/${d.plansCreated} plan` : undefined}
                  />
                  <Metric
                    icon="close-circle-outline"
                    label="Gelmeyen"
                    value={noShow === null ? '—' : `%${noShow}`}
                    hint={d.booked ? `${d.noShow}/${d.booked} randevu` : undefined}
                    warn={noShow !== null && noShow >= 15}
                  />
                  <Metric
                    icon="time-outline"
                    label="Ort. bekleme"
                    value={d.avgWaitMin === undefined ? '—' : `${d.avgWaitMin} dk`}
                    warn={(d.avgWaitMin ?? 0) >= 20}
                  />
                </View>

                {procs.length ? (
                  <View style={styles.procs}>
                    <Text style={styles.procTitle}>En çok yaptığı işlemler</Text>
                    <View style={styles.procRow}>
                      {procs.map((x) => (
                        <View key={x.name} style={styles.proc}>
                          <Text style={styles.procName} numberOfLines={1}>
                            {x.name}
                          </Text>
                          <Text style={styles.procCount}>{x.count}×</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}

                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/raporlar/tedavi',
                      params: { from: range.from, to: range.to, hekim: d.doctorId },
                    })
                  }
                  accessibilityRole="link"
                  style={({ pressed }) => [styles.more, pressed && { opacity: 0.6 }]}>
                  <Text style={styles.moreText}>Tamamladığı tedavileri gör</Text>
                  <Ionicons name="chevron-forward" size={18} color={Colors.primary} />
                </Pressable>
              </View>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

function Metric({
  icon,
  label,
  value,
  delta,
  hint,
  warn,
}: {
  icon: IconName;
  label: string;
  value: string;
  delta?: number | null;
  hint?: string;
  warn?: boolean;
}) {
  return (
    <View style={styles.metric}>
      <View style={rs.row}>
        <Ionicons name={icon} size={15} color={warn ? Colors.warning : Colors.textMuted} />
        <Text style={styles.metricLabel}>{label}</Text>
      </View>
      <Text style={[styles.metricValue, warn && { color: Colors.warning }]} numberOfLines={1}>
        {value}
      </Text>
      {delta !== undefined && delta !== null ? (
        <Text
          style={[
            styles.delta,
            { color: delta > 0 ? Colors.success : delta < 0 ? Colors.danger : Colors.textMuted },
          ]}>
          {delta > 0 ? '▲' : delta < 0 ? '▼' : '•'} %{Math.abs(delta)}
        </Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg },
  card: {
    flexGrow: 1,
    flexBasis: 360,
    gap: Spacing.md,
    padding: Spacing.lg,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  name: { fontSize: 18, fontFamily: Fonts.headingSemi, color: Colors.text },
  bar: { height: 6, borderRadius: 3, backgroundColor: '#E8ECEB', overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: Colors.primary },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  metric: {
    flexGrow: 1,
    flexBasis: 140,
    gap: 2,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: '#F5F7F6',
  },
  metricLabel: { fontSize: 12, color: Colors.textMuted },
  metricValue: { fontSize: 17, fontFamily: Fonts.bodySemi, color: Colors.text },
  delta: { fontSize: 12, fontFamily: Fonts.bodyMedium },
  hint: { fontSize: 12, color: Colors.textMuted },
  procs: { gap: Spacing.sm },
  procTitle: { fontSize: 13, fontFamily: Fonts.bodyMedium, color: Colors.textSecondary },
  procRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  proc: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.pill,
    backgroundColor: Colors.primarySoft,
  },
  procName: { fontSize: 13, color: Colors.primaryDeep, flexShrink: 1 },
  procCount: { fontSize: 12, fontFamily: Fonts.bodySemi, color: Colors.primaryDeep },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  moreText: { fontSize: 15, color: Colors.primary, fontFamily: Fonts.bodyMedium },
});
