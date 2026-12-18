/**
 * Proforma: tedavi planından hazırlanan fiyat teklifi. Yazdırılır, PDF olarak paylaşılır,
 * hastaya klinikteki ekranda imzalatılır (imza ile plan kilitlenir).
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Fragment, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { BottomSheet } from '@/components/bottom-sheet';
import { SignaturePad } from '@/components/signature-pad';
import { Badge, Button, Card, CenteredMessage, Divider, Screen } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { Odontogram } from '@/features/notes/odontogram';
import { toothStates } from '@/features/notes/teeth';
import {
  usePatient,
  usePlanApprovals,
  useTreatmentPlans,
  useTreatmentSummaries,
} from '@/features/patients/hooks';
import {
  buildProformaHtml,
  groupProformaRows,
  proformaListTotal,
  printProforma,
  proformaTotal,
  shareProforma,
} from '@/features/patients/proforma';
import {
  PROFORMA_TEXTS,
  procedureName,
  proformaDate,
  readProformaOptions,
  saveProformaOptions,
  useProcedureTranslations,
} from '@/features/patients/proforma-options';
import { ProformaPanel } from '@/features/patients/proforma-panel';
import { patientRepository } from '@/features/patients/repository';
import type { Signature, TreatmentStatus } from '@/features/patients/types';
import { fullName } from '@/features/patients/utils';
import { useClinicSession, useSession } from '@/features/session/session-context';
import { formatTL } from '@/lib/money';

export default function ProformaScreen() {
  const { planId, hasta } = useLocalSearchParams<{ planId: string; hasta: string }>();
  const { clinic, can, roles } = useClinicSession();
  const { reload: reloadSession } = useSession();
  const { width } = useWindowDimensions();
  const sideBySide = width >= 1100;
  /** Telefonda tablo sütunlara sığmaz: diş ve durum adın altına iner, yalnız toplam kalır */
  const compact = width < 640;
  const canSaveDefault = roles.includes('sahip') || roles.includes('yonetici');
  const [opts, setOpts] = useState(() => readProformaOptions(clinic.proformaOptions));
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [panelMsg, setPanelMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const { data: translations } = useProcedureTranslations();
  const { data: patient, loading } = usePatient(hasta);
  const { data: summaries } = useTreatmentSummaries(hasta);
  const { data: plans, reload: reloadPlans } = useTreatmentPlans(
    hasta,
    can('tedavi.oku') || can('tedavi.ozet.oku'),
  );
  const { data: approvals, reload: reloadApprovals } = usePlanApprovals(planId);
  const [signing, setSigning] = useState(false);
  const [signature, setSignature] = useState<Signature | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Proformaya girmeyecek işlemler (yalnızca yazdırma/paylaşma; imza tüm plan içindir)
  const [excluded, setExcluded] = useState<Set<string>>(new Set());

  const plan = plans.find((p) => p.id === planId);
  if (!patient || !plan) {
    return (
      <Screen inStack>
        {loading ? (
          <ActivityIndicator color={Colors.primary} style={{ paddingVertical: Spacing.xxl }} />
        ) : (
          <Card>
            <CenteredMessage icon="document-outline" title="Tedavi planı bulunamadı." />
          </Card>
        )}
      </Screen>
    );
  }

  const planItems = (patient.treatments ?? summaries ?? []).filter((t) => t.planId === plan.id);
  const items = planItems.filter((t) => !excluded.has(t.id));
  const partial = items.length < planItems.length;
  const states = toothStates(items, []);
  const total = proformaTotal(items);
  const listTotal = proformaListTotal(items);
  const tx = PROFORMA_TEXTS[opts.lang];
  const show = opts.show;
  const priced = opts.priced;
  const showUnit = priced && show.unit && !compact;
  const showList = priced && show.discount;
  // Kurum fiyatıyla yazılan işlemde TDB kodu da yazılır (sigorta kodla ister)
  const nameOf = (t: (typeof planItems)[number]) =>
    (t.institutionId && t.tdbCode ? `${t.tdbCode} · ` : '') + procedureName(t, opts.lang, translations);
  const rows = groupProformaRows(planItems, nameOf, tx.wholeMouth);
  // Geçerli onay: kilitten sonra atılmış imza (kilit açılıp plan değiştiyse eski imza geçersiz)
  const approval = approvals.find((a) => plan.lockedAt && a.signedAt >= plan.lockedAt);
  const today = proformaDate(opts.lang);
  const html = () =>
    buildProformaHtml({
      clinicName: clinic.name,
      clinicAddress: clinic.address,
      clinicPhone: clinic.phone,
      clinicEmail: clinic.email,
      patientName: fullName(patient),
      patientBirthDate: patient.birthDate,
      planTitle: plan.title,
      doctorName: plan.doctorName,
      date: today,
      items,
      states,
      approval,
      options: opts,
      nameOf,
    });

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'İşlem yapılamadı.');
    } finally {
      setBusy(false);
    }
  };

  const share = () =>
    run(() =>
      Platform.OS === 'web'
        ? printProforma(html())
        : shareProforma(html(), `${priced ? tx.title : tx.planTitle} · ${fullName(patient)}`),
    );

  const saveDefault = async () => {
    setPanelMsg(null);
    try {
      await saveProformaOptions(clinic.id, opts);
      reloadSession();
      setPanelMsg({ ok: true, text: 'Klinik varsayılanı kaydedildi.' });
    } catch (e) {
      setPanelMsg({ ok: false, text: e instanceof Error ? e.message : 'Kaydedilemedi.' });
    }
  };

  const panel = (
    <ProformaPanel
      options={opts}
      onChange={(o) => {
        setOpts(o);
        setPanelMsg(null);
      }}
      onShare={share}
      onSaveDefault={canSaveDefault ? saveDefault : undefined}
      busy={busy}
      message={panelMsg}
    />
  );

  const sign = () =>
    run(async () => {
      if (!signature) throw new Error('Lütfen imza alanına imzanızı atın.');
      await patientRepository.signPlan(plan.id, signature);
      setSigning(false);
      setSignature(null);
      reloadPlans();
      reloadApprovals();
    });

  return (
    <Screen inStack>
      <Stack.Screen options={{ title: 'Proforma' }} />

      <View style={styles.toolbar}>
        {!sideBySide ? (
          <Button
            label="Seçenekler"
            icon="options-outline"
            variant="secondary"
            onPress={() => setOptionsOpen(true)}
          />
        ) : null}
        <Button
          label={Platform.OS === 'web' ? 'Yazdır / PDF' : 'Yazdır'}
          icon="print-outline"
          variant="secondary"
          onPress={() => run(() => printProforma(html()))}
          disabled={busy}
        />
        {Platform.OS !== 'web' ? (
          <Button
            label="PDF paylaş"
            icon="share-outline"
            variant="secondary"
            onPress={share}
            disabled={busy}
          />
        ) : null}
        {!approval ? (
          <Button
            label="Hastaya imzalat"
            icon="create-outline"
            onPress={() => {
              setError(null);
              setSigning(true);
            }}
            disabled={busy || planItems.length === 0 || partial}
          />
        ) : null}
      </View>
      {partial ? (
        <Text style={styles.muted}>
          Yalnızca seçili işlemler yazdırılır. Hastaya imzalatmak için tüm işlemleri seçin; imza
          planın tamamı içindir.
        </Text>
      ) : null}
      {priced && items.some((t) => t.amount == null) ? (
        <View style={styles.priceWarn} accessibilityRole="alert">
          <Ionicons name="alert-circle-outline" size={18} color={Colors.warning} />
          <Text style={styles.priceWarnText}>
            {items.filter((t) => t.amount == null).length} işlemin ücreti girilmemiş; belgede “—”
            görünür ve toplama girmez. Ücretleri hastanın Tedavi Planları sekmesinden “Fiyat
            listesinden doldur” ile tamamlayabilirsiniz.
          </Text>
        </View>
      ) : null}
      {error && !signing ? <Text style={styles.error}>{error}</Text> : null}

      <View style={sideBySide ? styles.split : undefined}>
        {/* -------------------------------- Belge -------------------------------- */}
        <View style={[styles.doc, sideBySide && { flex: 1, minWidth: 0 }]}>
          <View style={styles.docHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.clinic}>{clinic.name}</Text>
              {show.contact && [clinic.address, clinic.phone, clinic.email].some(Boolean) ? (
                <Text style={styles.muted}>
                  {[clinic.address, clinic.phone, clinic.email].filter(Boolean).join(' · ')}
                </Text>
              ) : null}
              {show.doctor ? <Text style={styles.muted}>{plan.doctorName}</Text> : null}
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.docTitle}>{priced ? tx.title : tx.planTitle}</Text>
              <Text style={styles.muted}>
                {tx.date}: {today}
              </Text>
            </View>
          </View>

          <View style={styles.info}>
            <Info label={tx.patient} value={fullName(patient)} />
            {show.birthDate && patient.birthDate ? (
              <Info label={tx.birthDate} value={proformaDate(opts.lang, patient.birthDate)} />
            ) : null}
            <Info label={tx.plan} value={plan.title} />
          </View>

          {show.chart ? <Odontogram states={states} showLegend={false} lang={opts.lang} /> : null}

          <View style={[styles.tr, styles.th]}>
            <View style={styles.check} />
            <Text style={[styles.thText, { flex: 2 }]}>{tx.treatment}</Text>
            {compact ? null : <Text style={[styles.thText, { flex: 1.2 }]}>{tx.tooth}</Text>}
            {show.status && !compact ? (
              <Text style={[styles.thText, { flex: 1 }]}>{tx.status}</Text>
            ) : null}
            {showUnit ? <Text style={[styles.thText, styles.num]}>{tx.unit}</Text> : null}
            {priced ? <Text style={[styles.thText, styles.num]}>{tx.total}</Text> : null}
          </View>
          {rows.map((r, i) => {
            const on = r.ids.some((id) => !excluded.has(id));
            return (
              <Fragment key={r.key}>
                {i > 0 ? <Divider /> : null}
                <View style={[styles.tr, !on && { opacity: 0.45 }]}>
                  <Pressable
                    onPress={() =>
                      setExcluded((s) => {
                        const n = new Set(s);
                        for (const id of r.ids) {
                          if (on) n.add(id);
                          else n.delete(id);
                        }
                        return n;
                      })
                    }
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={`${r.procedure} proformaya girsin`}
                    hitSlop={6}
                    style={styles.check}>
                    <Ionicons
                      name={on ? 'checkbox' : 'square-outline'}
                      size={20}
                      color={on ? Colors.primary : Colors.textMuted}
                    />
                  </Pressable>
                  {compact ? (
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={styles.td}>
                        {r.procedure}
                        {r.count > 1 ? <Text style={styles.count}> ×{r.count}</Text> : null}
                      </Text>
                      <View style={styles.subLine}>
                        <Text style={styles.muted}>
                          {tx.tooth} {r.teeth}
                          {priced && show.unit && r.count > 1 && r.unit != null
                            ? ` · ${tx.unit} ${formatTL(r.unit)}`
                            : ''}
                        </Text>
                        {show.status ? (
                          <Badge label={tx.statuses[r.status]} tone={statusTone(r.status)} />
                        ) : null}
                      </View>
                    </View>
                  ) : (
                    <>
                      <Text style={[styles.td, { flex: 2 }]}>
                        {r.procedure}
                        {r.count > 1 ? <Text style={styles.count}> ×{r.count}</Text> : null}
                      </Text>
                      <Text style={[styles.td, { flex: 1.2 }]}>{r.teeth}</Text>
                    </>
                  )}
                  {show.status && !compact ? (
                    <View style={{ flex: 1, alignItems: 'flex-start' }}>
                      <Badge label={tx.statuses[r.status]} tone={statusTone(r.status)} />
                    </View>
                  ) : null}
                  {showUnit ? (
                    <Money now={r.unit} list={showList ? r.unitList : undefined} />
                  ) : null}
                  {priced ? (
                    <Money now={r.total} list={showList ? r.totalList : undefined} />
                  ) : null}
                </View>
              </Fragment>
            );
          })}
          {showList && listTotal > total ? (
            <>
              <View style={styles.subRow}>
                <Text style={styles.muted}>{tx.listPrice}</Text>
                <Text style={styles.muted}>{formatTL(listTotal)}</Text>
              </View>
              <View style={styles.subRow}>
                <Text style={styles.disc}>{tx.discount}</Text>
                <Text style={styles.disc}>−{formatTL(listTotal - total)}</Text>
              </View>
            </>
          ) : null}
          {priced ? (
            <View style={styles.totalRow}>
              <Text style={styles.total}>{tx.total}</Text>
              <Text style={styles.total}>{formatTL(total)}</Text>
            </View>
          ) : null}

          {opts.notes.trim() ? (
            <View style={styles.notes}>
              <Text style={styles.infoLabel}>{tx.notes}</Text>
              <Text style={styles.td}>{opts.notes.trim()}</Text>
            </View>
          ) : null}

          {/* İmza */}
          {show.sign ? (
            <View style={styles.signBlock}>
              {approval ? (
                <>
                  <View style={styles.signBox}>
                    <Svg
                      width="100%"
                      height="100%"
                      viewBox={`0 0 ${approval.signature.w} ${approval.signature.h}`}>
                      <Path
                        d={approval.signature.d}
                        fill="none"
                        stroke={Colors.text}
                        strokeWidth={2.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>
                  </View>
                  <View style={styles.signedLine}>
                    <Ionicons name="checkmark-circle" size={16} color={Colors.success} />
                    <Text style={styles.signMeta}>
                      Hasta onayı · {new Date(approval.signedAt).toLocaleString('tr-TR')} ·{' '}
                      {formatTL(approval.total)}
                      {approval.recordedByName ? ` · Kaydeden: ${approval.recordedByName}` : ''}
                    </Text>
                  </View>
                </>
              ) : (
                <>
                  <View style={[styles.signBox, styles.signEmpty]} />
                  <Text style={styles.signMeta}>{tx.sign}</Text>
                </>
              )}
            </View>
          ) : null}
          <Text style={styles.note}>{priced ? tx.disclaimer : tx.disclaimerPlain}</Text>
        </View>
        {sideBySide ? <View style={{ width: 340 }}>{panel}</View> : null}
      </View>

      {!sideBySide && optionsOpen ? (
        <BottomSheet title="Proforma seçenekleri" onClose={() => setOptionsOpen(false)}>
          {panel}
        </BottomSheet>
      ) : null}

      {/* ---------------------------- İmzalatma ekranı ---------------------------- */}
      {signing ? (
        <Modal visible animationType="slide" onRequestClose={() => setSigning(false)}>
          <SafeAreaView style={styles.signScreen}>
            <ScrollView
              contentContainerStyle={styles.signContent}
              keyboardShouldPersistTaps="handled">
              <Text style={styles.signTitle}>Tedavi planı onayı</Text>
              <Text style={styles.muted}>
                {clinic.name} · {plan.doctorName}
              </Text>
              <View style={styles.summary}>
                <Text style={styles.summaryName}>{fullName(patient)}</Text>
                <Text style={styles.muted}>{plan.title}</Text>
                {items.map((t) => (
                  <View key={t.id} style={styles.summaryRow}>
                    <Text style={styles.td}>
                      {t.tooth ? `${t.tooth} · ` : ''}
                      {t.procedure}
                    </Text>
                    <Text style={styles.td}>{t.amount != null ? formatTL(t.amount) : '—'}</Text>
                  </View>
                ))}
                <View style={styles.summaryRow}>
                  <Text style={styles.total}>Toplam</Text>
                  <Text style={styles.total}>{formatTL(total)}</Text>
                </View>
              </View>
              <Text style={styles.consent}>
                Yukarıdaki tedavi planını ve toplam {formatTL(total)} ücreti okudum, anladım ve
                onaylıyorum. Onayladığım fiyatlar tedavi bitene kadar değişmez.
              </Text>
              <SignaturePad onChange={setSignature} />
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <View style={styles.signActions}>
                <Button
                  label="Vazgeç"
                  variant="secondary"
                  onPress={() => {
                    setSigning(false);
                    setSignature(null);
                  }}
                  disabled={busy}
                />
                <Button
                  label={busy ? 'Kaydediliyor…' : 'Onayla ve imzala'}
                  icon="checkmark"
                  onPress={sign}
                  disabled={busy || !signature}
                />
              </View>
            </ScrollView>
          </SafeAreaView>
        </Modal>
      ) : null}
    </Screen>
  );
}

function statusTone(status: TreatmentStatus) {
  return status === 'tamamlandi' ? 'success' : status === 'devam' ? 'warning' : 'muted';
}

function Money({ now, list }: { now?: number; list?: number }) {
  if (now == null) return <Text style={[styles.td, styles.num]}>—</Text>;
  const discounted = list != null && list > now;
  return (
    <View style={styles.num}>
      {discounted ? <Text style={styles.old}>{formatTL(list)}</Text> : null}
      <Text style={[styles.td, { textAlign: 'right' }, discounted && { color: Colors.success }]}>
        {formatTL(now)}
      </Text>
    </View>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  split: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.lg },
  notes: {
    gap: 4,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, justifyContent: 'flex-end' },
  error: { fontSize: 13, color: Colors.danger },
  priceWarn: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.warningSoft,
  },
  priceWarnText: { flex: 1, fontSize: 13, color: Colors.text, lineHeight: 18 },
  doc: {
    gap: Spacing.md,
    padding: Spacing.lg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  docHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    paddingBottom: Spacing.md,
    borderBottomWidth: 2,
    borderBottomColor: Colors.text,
  },
  clinic: { fontSize: 18, fontFamily: Fonts.heading, color: Colors.text },
  docTitle: { fontSize: 18, fontFamily: Fonts.heading, letterSpacing: 2, color: Colors.text },
  muted: { fontSize: 12, color: Colors.textSecondary },
  info: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xl },
  infoLabel: { fontSize: 10, fontFamily: Fonts.bodySemi, color: Colors.textMuted },
  infoValue: { fontSize: 14, fontFamily: Fonts.bodyMedium, color: Colors.text },
  tr: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 8 },
  th: { borderBottomWidth: 1, borderBottomColor: Colors.border },
  thText: { fontSize: 11, fontFamily: Fonts.bodySemi, color: Colors.textMuted },
  td: { fontSize: 13, color: Colors.text },
  num: { width: 96, textAlign: 'right', alignItems: 'flex-end' },
  check: { width: 24 },
  subLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  count: { color: Colors.textSecondary, fontFamily: Fonts.bodySemi },
  old: { fontSize: 11, color: Colors.textMuted, textDecorationLine: 'line-through' },
  subRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.xl },
  disc: { fontSize: 13, color: Colors.success },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.xl,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  total: { fontSize: 15, fontFamily: Fonts.bodyBold, color: Colors.text },
  signBlock: { alignItems: 'center', gap: 6, marginTop: Spacing.md },
  signBox: {
    width: 280,
    height: 110,
    borderRadius: Radius.md,
    backgroundColor: '#F6F8F7',
  },
  signEmpty: { borderBottomWidth: 1, borderBottomColor: Colors.text, borderRadius: 0 },
  signedLine: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  signMeta: { fontSize: 11, color: Colors.textSecondary, textAlign: 'center' },
  note: { fontSize: 11, color: Colors.textMuted },
  signScreen: { flex: 1, backgroundColor: Colors.background },
  signContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  signTitle: { fontSize: 22, fontFamily: Fonts.heading, color: Colors.text },
  summary: {
    gap: 6,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  summaryName: { fontSize: 16, fontFamily: Fonts.bodySemi, color: Colors.text },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.md },
  consent: { fontSize: 14, color: Colors.text, lineHeight: 20 },
  signActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
});
