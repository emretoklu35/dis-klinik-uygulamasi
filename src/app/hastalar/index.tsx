import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Fragment, useDeferredValue, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Button, Card, CenteredMessage, Divider, Screen } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTabRootBack } from '@/hooks/use-home-back';
import { useAppointmentsRange } from '@/features/appointments/hooks';
import { useRecallDue } from '@/features/messaging/messaging';
import { usePatientBalances, usePatientList } from '@/features/patients/hooks';
import { BulkMessageSheet } from '@/features/patients/patient-messages';
import {
  PatientCardRow,
  PatientTableRow,
  TableHeader,
  type RowFlags,
} from '@/features/patients/patient-rows';
import type { PatientSummary } from '@/features/patients/types';
import { useClinicSession } from '@/features/session/session-context';
import { useIsWideLayout } from '@/hooks/use-is-wide-layout';
import { addDays, todayKey, toClinicLocal } from '@/lib/dates';

type ViewKey = 'tumu' | 'bugun' | 'kontrol' | 'borclu' | 'yeni' | 'kvkk';

const NEW_DAYS = 30;
/** Listede bir seferde çizilen hasta sayısı */
const PAGE = 100;

export default function PatientsScreen() {
  const onBack = useTabRootBack();
  const router = useRouter();
  const { can } = useClinicSession();
  const isWide = useIsWideLayout();
  const canPay = can('kasa.oku');
  const canMessage = can('iletisim.yonet');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const { data, loading, error } = usePatientList(deferredQuery);
  const today = todayKey();
  const { data: todayAppointments } = useAppointmentsRange(today, today);
  const { data: recall } = useRecallDue();
  const { data: balances } = usePatientBalances(canPay);
  const params = useLocalSearchParams<{ gorunum?: string }>();
  const canKvkk = can('kvkk.takip');
  const [view, setView] = useState<ViewKey>(params.gorunum === 'kvkk' && canKvkk ? 'kvkk' : 'tumu');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [composing, setComposing] = useState(false);

  const todayIds = useMemo(
    () =>
      new Set(
        todayAppointments
          .filter((a) => a.status !== 'iptal' && a.patientId)
          .map((a) => a.patientId as string),
      ),
    [todayAppointments],
  );
  const recallIds = useMemo(() => new Set(recall.map((r) => r.patientId)), [recall]);

  const newIds = useMemo(() => {
    const since = addDays(today, -NEW_DAYS);
    return new Set(
      data
        .filter((p) => p.createdAt && toClinicLocal(p.createdAt).slice(0, 10) >= since)
        .map((p) => p.id),
    );
  }, [data, today]);
  const isNew = (p: PatientSummary) => newIds.has(p.id);

  const filters: { key: ViewKey; label: string; test: (p: PatientSummary) => boolean }[] = [
    { key: 'tumu', label: 'Tümü', test: () => true },
    { key: 'bugun', label: 'Bugün gelecekler', test: (p) => todayIds.has(p.id) },
    { key: 'kontrol', label: 'Kontrolü gelen', test: (p) => recallIds.has(p.id) },
    ...(canPay
      ? [{ key: 'borclu' as const, label: 'Borçlu', test: (p: PatientSummary) => !!balances[p.id] }]
      : []),
    { key: 'yeni', label: `Yeni (${NEW_DAYS} gün)`, test: isNew },
    ...(canKvkk
      ? [
          {
            key: 'kvkk' as const,
            label: 'KVKK formu yok',
            test: (p: PatientSummary) => !!p.kvkkMissing,
          },
        ]
      : []),
  ];
  const activeFilter = filters.find((f) => f.key === view) ?? filters[0];
  const rows = data.filter(activeFilter.test);
  // Binlerce satırı tek seferde çizmek ekranı kilitler: ilk bölüm çizilir, gerisi istenince
  const [shown, setShown] = useState(PAGE);
  const [shownFor, setShownFor] = useState('');
  const listKey = `${view}|${deferredQuery}`;
  if (shownFor !== listKey) {
    setShownFor(listKey);
    setShown(PAGE);
  }
  const visibleRows = rows.slice(0, shown);

  const flagsFor = (p: PatientSummary): RowFlags => ({
    today: todayIds.has(p.id),
    recall: recallIds.has(p.id),
    isNew: isNew(p),
    kvkk: canKvkk && !!p.kvkkMissing,
  });

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const visibleSelected = rows.filter((p) => selected.has(p.id)).length;
  const allChecked = rows.length > 0 && visibleSelected === rows.length;
  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (allChecked) rows.forEach((p) => next.delete(p.id));
      else rows.forEach((p) => next.add(p.id));
      return next;
    });
  // Seçili ama artık listede olmayan (ör. arama değişti) hastalar da gönderime dahil
  const selectedPatients = data.filter((p) => selected.has(p.id));

  return (
    <Screen
      title="Hastalar"
      onBack={onBack}
      subtitle={loading ? 'Yükleniyor…' : `${data.length} hasta`}
      headerRight={
        can('hasta.temel.yaz') ? (
          <Button
            label="Yeni hasta"
            icon="person-add-outline"
            onPress={() => router.push('/hastalar/yeni')}
          />
        ) : null
      }>
      <View style={styles.search}>
        <Ionicons name="search" size={18} color={Colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Ad, soyad veya telefon ile ara"
          placeholderTextColor={Colors.textMuted}
          style={styles.searchInput}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Hasta ara"
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} accessibilityLabel="Aramayı temizle" hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {/* Kayıtlı görünümler */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.views}
        accessibilityRole="tablist">
        {filters.map((f) => {
          const active = f.key === activeFilter.key;
          const count = data.filter(f.test).length;
          return (
            <Pressable
              key={f.key}
              onPress={() => setView(f.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [
                styles.view,
                active && styles.viewActive,
                pressed && { opacity: 0.8 },
              ]}>
              <Text style={[styles.viewText, active && styles.viewTextActive]}>{f.label}</Text>
              <View style={[styles.viewCount, active && styles.viewCountActive]}>
                <Text style={[styles.viewCountText, active && { color: '#FFFFFF' }]}>{count}</Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      {selected.size > 0 ? (
        <View style={styles.bulkBar}>
          <Text style={styles.bulkText}>{selected.size} hasta seçildi</Text>
          <View style={styles.bulkActions}>
            <Pressable
              onPress={() => setSelected(new Set())}
              accessibilityRole="button"
              style={({ pressed }) => [styles.bulkGhost, pressed && { opacity: 0.8 }]}>
              <Text style={styles.bulkGhostText}>Vazgeç</Text>
            </Pressable>
            {canMessage ? (
              <Pressable
                onPress={() => setComposing(true)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.bulkPrimary, pressed && { opacity: 0.85 }]}>
                <Ionicons name="chatbubbles-outline" size={18} color="#062B29" />
                <Text style={styles.bulkPrimaryText}>Mesaj gönder</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      <Card>
        {error ? (
          <CenteredMessage icon="alert-circle-outline" title={error} />
        ) : loading && data.length === 0 ? (
          <ActivityIndicator color={Colors.primary} style={{ paddingVertical: Spacing.xl }} />
        ) : rows.length === 0 ? (
          <CenteredMessage
            icon="search-outline"
            title="Sonuç bulunamadı"
            text={
              query
                ? `"${query}" ile eşleşen hasta yok.`
                : data.length === 0
                  ? 'Henüz hasta eklenmemiş.'
                  : `"${activeFilter.label}" görünümünde hasta yok.`
            }
          />
        ) : isWide ? (
          <View>
            <TableHeader
              showBalance={canPay}
              selectable={canMessage}
              allChecked={allChecked}
              someChecked={visibleSelected > 0}
              onToggleAll={toggleAll}
            />
            {visibleRows.map((p, i) => (
              <Fragment key={p.id}>
                {i > 0 && <Divider />}
                <PatientTableRow
                  patient={p}
                  flags={flagsFor(p)}
                  balance={balances[p.id]}
                  showBalance={canPay}
                  selectable={canMessage}
                  selected={selected.has(p.id)}
                  onToggle={() => toggle(p.id)}
                />
              </Fragment>
            ))}
          </View>
        ) : (
          visibleRows.map((p, i) => (
            <Fragment key={p.id}>
              {i > 0 && <Divider />}
              <PatientCardRow
                patient={p}
                flags={flagsFor(p)}
                balance={balances[p.id]}
                selectable={canMessage}
                selected={selected.has(p.id)}
                onToggle={() => toggle(p.id)}
              />
            </Fragment>
          ))
        )}
        {rows.length > shown ? (
          <Pressable
            onPress={() => setShown((n) => n + PAGE)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.more, pressed && { opacity: 0.7 }]}>
            <Text style={styles.moreText}>
              Daha fazla göster ({rows.length - shown} hasta daha)
            </Text>
          </Pressable>
        ) : null}
      </Card>

      {composing ? (
        <BulkMessageSheet
          patients={selectedPatients}
          onClose={() => setComposing(false)}
          onQueued={() => setSelected(new Set())}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  more: {
    alignItems: 'center',
    paddingVertical: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    marginTop: Spacing.sm,
  },
  moreText: { color: Colors.primary, fontWeight: '600', fontSize: 14 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
  },
  searchInput: {
    flex: 1,
    paddingVertical: Spacing.md,
    fontSize: 15,
    color: Colors.text,
    minHeight: 44,
  },
  views: { gap: Spacing.sm },
  view: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  viewActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  viewText: { fontSize: 14, fontFamily: Fonts.bodyMedium, color: Colors.text },
  viewTextActive: { color: '#FFFFFF', fontFamily: Fonts.bodySemi },
  viewCount: {
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
    backgroundColor: Colors.background,
    alignItems: 'center',
  },
  viewCountActive: { backgroundColor: Colors.inkSoft },
  viewCountText: {
    fontSize: 12,
    fontFamily: Fonts.bodySemi,
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  bulkBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
    paddingLeft: Spacing.lg,
    paddingRight: Spacing.sm,
    borderRadius: 14,
    backgroundColor: Colors.ink,
  },
  bulkText: {
    fontSize: 15,
    fontFamily: Fonts.headingSemi,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  bulkActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  bulkGhost: {
    minHeight: 44,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bulkGhostText: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.inkMuted },
  bulkPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 44,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.md,
    backgroundColor: Colors.mint,
  },
  bulkPrimaryText: { fontSize: 14, fontFamily: Fonts.bodyBold, color: '#062B29' },
});
