/**
 * Kasa: dönem tahsilatı, ödeme yöntemleri, gün sonu kapanışı, fatura bekleyenler ve
 * geciken taksitler. e-Arşiv entegratörü bağlı değil; fatura numarası elle işaretlenir.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Card, Chip, Divider, Screen } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { messagingRepository } from '@/features/messaging/messaging';
import {
  cashRepository,
  methodLabels,
  useCashClosing,
  useCashPayments,
  type CashPayment,
  type PaymentMethod,
} from '@/features/payments/cash';
import { useOverdueInstallments } from '@/features/payments/overdue';
import { CHART_COLORS, StatTile, TileGrid } from '@/features/reports/components';
import { useClinicSession } from '@/features/session/session-context';
import { useTabRootBack } from '@/hooks/use-home-back';
import { useIsWideLayout } from '@/hooks/use-is-wide-layout';
import { formatDateInput, formatDayLong, startOfWeek, todayKey } from '@/lib/dates';
import { formatTL, parseTL } from '@/lib/money';

type Period = 'gun' | 'hafta' | 'ay';

const periodLabels: Record<Period, string> = { gun: 'Bugün', hafta: 'Bu hafta', ay: 'Bu ay' };

function periodRange(p: Period, today: string) {
  if (p === 'gun') return { from: today, to: today };
  if (p === 'hafta') return { from: startOfWeek(today), to: today };
  return { from: `${today.slice(0, 8)}01`, to: today };
}

const METHOD_ORDER: PaymentMethod[] = ['nakit', 'kredi_karti', 'havale', 'diger'];
const methodColor: Record<PaymentMethod, string> = {
  nakit: CHART_COLORS[0],
  kredi_karti: CHART_COLORS[1],
  havale: CHART_COLORS[2],
  diger: CHART_COLORS[3],
};

const errorText = (e: unknown, fallback: string) =>
  e instanceof Error && e.message ? e.message : fallback;

const sumOf = (list: CashPayment[]) => list.reduce((s, p) => s + p.amount, 0);

function signedTL(kurus: number) {
  return kurus > 0 ? `+${formatTL(kurus)}` : formatTL(kurus);
}

function TwoColumns({ left, right }: { left: ReactNode; right: ReactNode }) {
  const isWide = useIsWideLayout();
  return (
    <View style={[styles.cols, isWide && styles.colsWide]}>
      <View style={[styles.colInner, isWide && styles.col]}>{left}</View>
      <View style={[styles.colInner, isWide && styles.col]}>{right}</View>
    </View>
  );
}

// ----------------------------------------------------------------------------
// Ödeme yöntemleri
// ----------------------------------------------------------------------------
function MethodsCard({ payments }: { payments: CashPayment[] }) {
  const total = sumOf(payments);
  const rows = METHOD_ORDER.map((m) => ({
    method: m,
    amount: sumOf(payments.filter((p) => p.method === m)),
    count: payments.filter((p) => p.method === m).length,
  }));
  return (
    <Card title="Ödeme yöntemleri">
      {total === 0 ? (
        <Text style={styles.empty}>Bu dönemde tahsilat yok.</Text>
      ) : (
        <>
          <View style={styles.stack} accessibilityLabel="Ödeme yöntemlerine göre dağılım">
            {rows
              .filter((r) => r.amount > 0)
              .map((r) => (
                <View
                  key={r.method}
                  style={{ flex: r.amount, backgroundColor: methodColor[r.method] }}
                />
              ))}
          </View>
          <View style={{ gap: Spacing.sm }}>
            {rows.map((r) => (
              <View key={r.method} style={styles.legendRow}>
                <View style={[styles.dot, { backgroundColor: methodColor[r.method] }]} />
                <Text style={styles.legendLabel}>
                  {methodLabels[r.method]}
                  <Text style={styles.small}> · {r.count} ödeme</Text>
                </Text>
                <Text style={[styles.small, styles.nums]}>
                  %{Math.round((r.amount / total) * 100)}
                </Text>
                <Text style={[styles.amount, styles.nums]}>{formatTL(r.amount)}</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Gün sonu kasa
// ----------------------------------------------------------------------------
function DayCloseCard({ today }: { today: string }) {
  const { clinic, can } = useClinicSession();
  const todays = useCashPayments(today, today);
  const closing = useCashClosing(today);
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reopening, setReopening] = useState(false);
  const [reason, setReason] = useState('');

  const by = (m: PaymentMethod) => sumOf(todays.data.filter((p) => p.method === m));
  const expected = by('nakit');
  const countedKurus = parseTL(counted);
  const diff = countedKurus === null ? null : countedKurus - expected;
  const needsNote = diff !== null && diff !== 0;
  const canSubmit = countedKurus !== null && (!needsNote || note.trim().length > 0) && !busy;

  const close = async () => {
    if (countedKurus === null) return;
    setBusy(true);
    setError(null);
    try {
      await cashRepository.closeDay(clinic.id, today, countedKurus, needsNote ? note.trim() : '');
      setCounted('');
      setNote('');
      closing.reload();
      todays.reload();
    } catch (e) {
      setError(errorText(e, 'Kasa kapatılamadı.'));
    } finally {
      setBusy(false);
    }
  };

  const reopen = async () => {
    setBusy(true);
    setError(null);
    try {
      await cashRepository.reopenDay(clinic.id, today, reason.trim());
      setReason('');
      setReopening(false);
      closing.reload();
      todays.reload();
    } catch (e) {
      setError(errorText(e, 'Kasa yeniden açılamadı.'));
    } finally {
      setBusy(false);
    }
  };

  const c = closing.data.closing;
  const lastReopen = closing.data.lastReopen;
  const closedDiff = c ? c.countedCash - c.expectedCash : 0;

  return (
    <View style={styles.dark}>
      <View style={{ gap: 2 }}>
        <Text style={styles.darkTitle}>Gün sonu kasa</Text>
        <Text style={styles.darkMuted}>{formatDayLong(today)}</Text>
      </View>

      <View style={styles.darkRow}>
        <Text style={styles.darkLabel}>Sistemdeki nakit</Text>
        <Text style={[styles.darkBig, styles.nums]}>{formatTL(c ? c.expectedCash : expected)}</Text>
      </View>
      <View style={styles.darkDivider} />
      <View style={styles.darkRow}>
        <Text style={styles.darkLabel}>{methodLabels.kredi_karti}</Text>
        <Text style={[styles.darkValue, styles.nums]}>{formatTL(by('kredi_karti'))}</Text>
      </View>
      <View style={styles.darkRow}>
        <Text style={styles.darkLabel}>{methodLabels.havale}</Text>
        <Text style={[styles.darkValue, styles.nums]}>{formatTL(by('havale'))}</Text>
      </View>
      {by('diger') > 0 ? (
        <View style={styles.darkRow}>
          <Text style={styles.darkLabel}>{methodLabels.diger}</Text>
          <Text style={[styles.darkValue, styles.nums]}>{formatTL(by('diger'))}</Text>
        </View>
      ) : null}
      <View style={styles.darkDivider} />

      {closing.loading && !c ? (
        <ActivityIndicator color={Colors.mint} />
      ) : c ? (
        <View style={styles.closed}>
          <Ionicons name="lock-closed" size={18} color={Colors.mint} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.closedText, styles.nums]}>
              Kapatıldı{' '}
              {new Date(c.createdAt).toLocaleTimeString('tr-TR', {
                hour: '2-digit',
                minute: '2-digit',
              })}{' '}
              · {c.closedByName ?? '—'} · fark {signedTL(closedDiff)}
            </Text>
            <Text style={[styles.darkMuted, styles.nums]}>
              Sayılan {formatTL(c.countedCash)}
              {c.note ? ` · ${c.note}` : ''}
            </Text>
            <Text style={styles.darkMuted}>
              Bu günün nakit kayıtları kilitli. Düzeltme gerekirse kasa yeniden açılır.
            </Text>
          </View>
        </View>
      ) : null}

      {c && can('kasa.ac') ? (
        reopening ? (
          <View style={{ gap: Spacing.md }}>
            <View style={{ gap: 6 }}>
              <Text style={styles.darkLabel}>
                Neden yeniden açıyorsunuz? <Text style={{ color: '#F5B971' }}>*</Text>
              </Text>
              <TextInput
                value={reason}
                onChangeText={(t) => {
                  setReason(t);
                  setError(null);
                }}
                placeholder="Örn. kapanıştan sonra gelen hastanın nakit ödemesi"
                placeholderTextColor={Colors.inkMuted}
                multiline
                accessibilityLabel="Yeniden açma sebebi"
                style={[styles.darkInput, { minHeight: 72, textAlignVertical: 'top' }]}
              />
            </View>
            {error ? <Text style={styles.darkError}>{error}</Text> : null}
            <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Button
                  label="Vazgeç"
                  variant="secondary"
                  onPress={() => {
                    setReopening(false);
                    setReason('');
                    setError(null);
                  }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  label={busy ? 'Açılıyor…' : 'Yeniden aç'}
                  icon="lock-open-outline"
                  onPress={reopen}
                  disabled={busy || reason.trim().length === 0}
                />
              </View>
            </View>
          </View>
        ) : (
          <Button
            label="Kasayı yeniden aç"
            icon="lock-open-outline"
            variant="secondary"
            onPress={() => setReopening(true)}
          />
        )
      ) : null}

      {!c && lastReopen ? (
        <View style={styles.closed}>
          <Ionicons name="lock-open-outline" size={18} color="#F5B971" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.closedText, styles.nums]}>
              Yeniden açıldı{' '}
              {new Date(lastReopen.at).toLocaleTimeString('tr-TR', {
                hour: '2-digit',
                minute: '2-digit',
              })}{' '}
              · {lastReopen.byName ?? '—'}
            </Text>
            <Text style={styles.darkMuted}>{lastReopen.reason}</Text>
          </View>
        </View>
      ) : null}

      {closing.loading && !c ? null : c ? null : can('kasa.kapat') ? (
        <View style={{ gap: Spacing.md }}>
          <View style={{ gap: 6 }}>
            <Text style={styles.darkLabel}>Sayılan nakit</Text>
            <TextInput
              value={counted}
              onChangeText={(t) => {
                setCounted(t);
                setError(null);
              }}
              placeholder="₺ 0,00"
              placeholderTextColor={Colors.inkMuted}
              keyboardType="decimal-pad"
              accessibilityLabel="Sayılan nakit"
              style={[styles.darkInput, styles.nums]}
            />
            {counted.length > 0 && countedKurus === null ? (
              <Text style={styles.darkError}>Tutarı 1.250,50 biçiminde yazın.</Text>
            ) : null}
          </View>
          <View style={styles.darkRow}>
            <Text style={styles.darkLabel}>Fark</Text>
            <Text
              style={[
                styles.darkBig,
                styles.nums,
                { color: diff === null ? Colors.inkMuted : diff === 0 ? Colors.mint : '#F5B971' },
              ]}>
              {diff === null ? '—' : signedTL(diff)}
            </Text>
          </View>
          {needsNote ? (
            <View style={{ gap: 6 }}>
              <Text style={styles.darkLabel}>
                Farkın sebebi <Text style={{ color: '#F5B971' }}>*</Text>
              </Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Örn. para üstü hatası, kasadan masraf"
                placeholderTextColor={Colors.inkMuted}
                multiline
                accessibilityLabel="Farkın sebebi"
                style={[styles.darkInput, { minHeight: 72, textAlignVertical: 'top' }]}
              />
            </View>
          ) : null}
          {error ? <Text style={styles.darkError}>{error}</Text> : null}
          <Button
            label={busy ? 'Kapatılıyor…' : 'Kasayı kapat'}
            icon="lock-closed-outline"
            onPress={close}
            disabled={!canSubmit}
          />
        </View>
      ) : (
        <Text style={styles.darkMuted}>Kasa henüz kapatılmadı.</Text>
      )}
    </View>
  );
}

// ----------------------------------------------------------------------------
// Fatura bekleyenler
// ----------------------------------------------------------------------------
const INVOICE_LIMIT = 15;

function InvoicesCard({ payments, onMarked }: { payments: CashPayment[]; onMarked: () => void }) {
  const { can } = useClinicSession();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = payments.filter((p) => !p.invoiceNo);
  const canMark = can('kasa.kapat');

  const mark = async (id: string) => {
    const no = (drafts[id] ?? '').trim();
    if (!no) return;
    setBusyId(id);
    setError(null);
    try {
      await cashRepository.markInvoiced(id, no);
      setDrafts((d) => {
        const next = { ...d };
        delete next[id];
        return next;
      });
      onMarked();
    } catch (e) {
      setError(errorText(e, 'Fatura işaretlenemedi.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card title="Fatura bekleyenler" action={<Text style={styles.count}>{pending.length}</Text>}>
      <View style={styles.note}>
        <Ionicons name="information-circle-outline" size={16} color={Colors.textSecondary} />
        <Text style={styles.noteText}>
          e-Arşiv entegratörü bağlı değil; fatura numarasını entegratör/portaldan kesip buraya
          işaretleyin.
        </Text>
      </View>
      {pending.length === 0 ? (
        <Text style={styles.empty}>Bu dönemin tüm ödemeleri faturalandı.</Text>
      ) : (
        pending.slice(0, INVOICE_LIMIT).map((p, i) => (
          <View key={p.id} style={{ gap: Spacing.md }}>
            {i > 0 ? <Divider /> : null}
            <View style={styles.invRow}>
              <View style={{ flex: 1, minWidth: 160, gap: 2 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {p.patientName}
                </Text>
                <Text style={[styles.small, styles.nums]}>
                  {formatDateInput(p.paidOn)} · {methodLabels[p.method]} ·{' '}
                  <Text style={styles.amountInline}>{formatTL(p.amount)}</Text>
                </Text>
              </View>
              {canMark ? (
                <View style={styles.invActions}>
                  <TextInput
                    value={drafts[p.id] ?? ''}
                    onChangeText={(t) => setDrafts((d) => ({ ...d, [p.id]: t }))}
                    placeholder="Fatura no"
                    placeholderTextColor={Colors.textMuted}
                    autoCapitalize="characters"
                    accessibilityLabel={`${p.patientName} fatura numarası`}
                    style={styles.invInput}
                  />
                  <Button
                    label={busyId === p.id ? '…' : 'İşaretle'}
                    variant="secondary"
                    onPress={() => mark(p.id)}
                    disabled={busyId !== null || !(drafts[p.id] ?? '').trim()}
                  />
                </View>
              ) : null}
            </View>
          </View>
        ))
      )}
      {pending.length > INVOICE_LIMIT ? (
        <Text style={styles.small}>+{pending.length - INVOICE_LIMIT} ödeme daha</Text>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Geciken taksitler
// ----------------------------------------------------------------------------
function OverdueCard({ overdue }: { overdue: ReturnType<typeof useOverdueInstallments> }) {
  const { clinic, can } = useClinicSession();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const list = overdue.data;
  const patientIds = [...new Set(list.map((i) => i.patientId))];

  const remind = async () => {
    setBusy(true);
    setResult(null);
    try {
      const r = await messagingRepository.queue(
        clinic.id,
        patientIds,
        'whatsapp',
        'taksit',
        `Merhaba {ad}, ${clinic.name} olarak hatırlatmak isteriz: vadesi geçmiş taksidiniz bulunmaktadır. Ödeme ya da yeni bir plan için bizi arayabilir veya bu mesajı yanıtlayabilirsiniz.`,
      );
      setResult({ ok: true, text: `${r.queued} kuyruğa alındı · ${r.skipped} izinsiz atlandı` });
    } catch (e) {
      setResult({ ok: false, text: errorText(e, 'Mesaj kuyruğa alınamadı.') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Geciken taksitler" action={<Text style={styles.count}>{list.length}</Text>}>
      {overdue.error ? (
        <Text style={styles.error}>{overdue.error}</Text>
      ) : overdue.loading && list.length === 0 ? (
        <ActivityIndicator color={Colors.primary} />
      ) : list.length === 0 ? (
        <Text style={styles.empty}>Geciken taksit yok.</Text>
      ) : (
        <>
          {list.map((i, idx) => (
            <View key={i.id}>
              {idx > 0 ? <Divider /> : null}
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/hastalar/[id]',
                    params: { id: i.patientId, sekme: 'odeme' },
                  })
                }
                accessibilityRole="link"
                accessibilityLabel={`${i.patientName}, ${formatTL(i.remaining)} gecikmiş taksit. Hastanın ödemelerini aç`}
                style={({ pressed }) => [styles.overdueRow, pressed && { opacity: 0.6 }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {i.patientName}
                  </Text>
                  <Text style={[styles.small, styles.nums]} numberOfLines={1}>
                    {i.planTitle} · {i.seq}/{i.count}. taksit · vade {formatDateInput(i.dueDate)}
                  </Text>
                </View>
                <Text style={[styles.amount, styles.nums, { color: Colors.danger }]}>
                  {formatTL(i.remaining)}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
              </Pressable>
            </View>
          ))}
          {can('iletisim.yonet') ? (
            <Button
              label={busy ? 'Kuyruğa alınıyor…' : 'Ödeme hatırlatması gönder'}
              icon="logo-whatsapp"
              variant="secondary"
              onPress={remind}
              disabled={busy || patientIds.length === 0}
            />
          ) : null}
          {result ? (
            <Text
              style={result.ok ? styles.success : styles.error}
              accessibilityLiveRegion="polite">
              {result.text}
            </Text>
          ) : null}
        </>
      )}
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Ekran
// ----------------------------------------------------------------------------
function CashDesk() {
  const router = useRouter();
  const onBack = useTabRootBack(true);
  const today = todayKey();
  const [period, setPeriod] = useState<Period>('gun');
  const range = periodRange(period, today);
  const payments = useCashPayments(range.from, range.to);
  const overdue = useOverdueInstallments();

  const list = payments.data;
  const total = sumOf(list);
  const notInvoiced = list.filter((p) => !p.invoiceNo).length;
  const overdueSum = overdue.data.reduce((s, i) => s + i.remaining, 0);

  return (
    <Screen
      title="Kasa"
      onBack={onBack}
      subtitle="Tahsilat, gün sonu ve fatura takibi"
      headerRight={
        <Pressable
          onPress={() => router.push('/raporlar')}
          accessibilityRole="link"
          style={({ pressed }) => [styles.reportLink, pressed && { opacity: 0.6 }]}>
          <Ionicons name="bar-chart-outline" size={18} color={Colors.primary} />
          <Text style={styles.reportLinkText}>Raporlar</Text>
        </Pressable>
      }>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {(Object.keys(periodLabels) as Period[]).map((p) => (
          <Chip
            key={p}
            label={periodLabels[p]}
            selected={period === p}
            onPress={() => setPeriod(p)}
          />
        ))}
      </View>

      {payments.error ? <Text style={styles.error}>{payments.error}</Text> : null}

      <TileGrid>
        <StatTile icon="cash-outline" label="Tahsilat" value={formatTL(total)} tone="green" />
        <StatTile icon="receipt-outline" label="Ödeme sayısı" value={String(list.length)} />
        <StatTile
          icon="alert-circle-outline"
          label={`Geciken taksit · ${overdue.data.length} adet`}
          value={formatTL(overdueSum)}
          iconBg={Colors.dangerSoft}
          iconColor={Colors.danger}
        />
        <StatTile
          icon="document-text-outline"
          label="Faturası kesilmemiş"
          value={String(notInvoiced)}
          iconBg={Colors.warningSoft}
          iconColor={Colors.warning}
        />
      </TileGrid>

      {payments.loading && list.length === 0 ? <ActivityIndicator color={Colors.primary} /> : null}

      <TwoColumns left={<MethodsCard payments={list} />} right={<DayCloseCard today={today} />} />
      <TwoColumns
        left={<InvoicesCard payments={list} onMarked={payments.reload} />}
        right={<OverdueCard overdue={overdue} />}
      />
    </Screen>
  );
}

export default function CashScreen() {
  const { can } = useClinicSession();
  const onBack = useTabRootBack(true);
  if (!can('kasa.oku')) {
    return (
      <Screen title="Kasa" onBack={onBack}>
        <Card>
          <Text style={styles.muted}>
            Kasayı resepsiyon, muhasebe, yönetici ve klinik sahibi görür. Bu sayfa için yetkiniz
            bulunmuyor.
          </Text>
        </Card>
      </Screen>
    );
  }
  return <CashDesk />;
}

const styles = StyleSheet.create({
  cols: { gap: Spacing.lg },
  colsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  colInner: { gap: Spacing.lg },
  col: { flex: 1, minWidth: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  reportLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  reportLinkText: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.primary },
  rowTitle: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  muted: { fontSize: 14, color: Colors.textSecondary },
  small: { fontSize: 13, color: Colors.textMuted },
  nums: { fontVariant: ['tabular-nums'] },
  amount: { fontSize: 15, fontFamily: Fonts.bodyBold, color: Colors.text },
  amountInline: { fontFamily: Fonts.bodySemi, color: Colors.text },
  count: { fontSize: 15, fontFamily: Fonts.headingSemi, color: Colors.textSecondary },
  empty: { fontSize: 14, color: Colors.textSecondary, paddingVertical: Spacing.md },
  error: { fontSize: 13, color: Colors.danger },
  success: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.success },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  noteText: { flex: 1, fontSize: 13, lineHeight: 18, color: Colors.textSecondary },

  stack: {
    flexDirection: 'row',
    height: 14,
    borderRadius: 7,
    overflow: 'hidden',
    gap: 2,
    backgroundColor: Colors.border,
  },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 32 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  legendLabel: { flex: 1, fontSize: 14, color: Colors.text },

  dark: {
    backgroundColor: Colors.ink,
    borderRadius: 14,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  darkTitle: { fontSize: 17, fontFamily: Fonts.headingSemi, color: '#FFFFFF' },
  darkMuted: { fontSize: 13, color: Colors.inkMuted },
  darkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  darkLabel: { fontSize: 14, color: Colors.inkMuted },
  darkValue: { fontSize: 15, fontFamily: Fonts.bodySemi, color: '#FFFFFF' },
  darkBig: { fontSize: 22, fontFamily: Fonts.heading, color: '#FFFFFF' },
  darkDivider: { height: 1, backgroundColor: Colors.inkSoft },
  darkInput: {
    backgroundColor: Colors.inkSoft,
    borderWidth: 1,
    borderColor: '#2A4055',
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    minHeight: 44,
    fontSize: 16,
    color: '#FFFFFF',
  },
  darkError: { fontSize: 13, color: '#F8A69D' },
  closed: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  closedText: { fontSize: 14, fontFamily: Fonts.bodySemi, color: '#FFFFFF' },

  invRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.md },
  invActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  invInput: {
    width: 130,
    minHeight: 44,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    fontSize: 14,
    color: Colors.text,
    backgroundColor: Colors.surface,
  },
  overdueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 56,
    paddingVertical: Spacing.sm,
  },
});
