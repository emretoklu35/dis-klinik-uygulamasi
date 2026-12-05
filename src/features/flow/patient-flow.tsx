/**
 * Ana Sayfa · Hasta akışı: sekmeli liste (Gelecek / Bekliyor / Koltukta / Tamamlandı).
 * Hekim bekleme salonundaki hastasını "Çağır"ır; resepsiyon çağrıyı üstte görür ve
 * "Yönlendirdim" deyince hasta koltuğa geçer. Satıra dokununca o hastanın işlemleri açılır.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts, Spacing } from '@/constants/theme';
import { visitTypeLabels } from '@/features/appointments/clinic';
import { nextVisitSummary, useOpenNextVisits } from '@/features/appointments/next-visits';
import type { Appointment } from '@/features/appointments/types';
import { startTime } from '@/features/appointments/utils';
import { useClinicSession } from '@/features/session/session-context';

import { fetchAppointmentConsentMissing, type ConsentTreatment } from '@/features/consent/consent';
import { ConsentSheet } from '@/features/consent/consent-sheet';

import { ArrivalHealthSheet } from './arrival-health';
import { callPatient, flowStage, minutesInStage, nextFlow, setFlow, type FlowStage } from './flow';

type Tab = 'gelecek' | 'bekle' | 'koltuk' | 'tamam';

const TABS: { key: Tab; label: string }[] = [
  { key: 'gelecek', label: 'Gelecek' },
  { key: 'bekle', label: 'Bekliyor' },
  { key: 'koltuk', label: 'Koltukta' },
  { key: 'tamam', label: 'Tamamlandı' },
];

const tabOf = (s: FlowStage): Tab =>
  s === 'gelecek' ? 'gelecek' : s === 'bekleme' ? 'bekle' : s === 'koltukta' ? 'koltuk' : 'tamam';

const BLUE = '#1E4FBF';
const look = {
  gelecek: { dot: '#9AA7B1', bg: '#EEF1F0', fg: '#3B4853', text: 'Gelecek' },
  bekleme: { dot: '#D97706', bg: Colors.warningSoft, fg: '#8A4205', text: 'Bekliyor' },
  koltukta: {
    dot: Colors.primary,
    bg: Colors.primarySoft,
    fg: Colors.primaryDeep,
    text: 'Koltukta',
  },
  odeme: { dot: '#6D28D9', bg: '#F0E9FD', fg: '#5B21B6', text: 'Ödemede' },
  cikti: { dot: Colors.success, bg: Colors.successSoft, fg: Colors.success, text: 'Tamamlandı' },
  cagri: { dot: BLUE, bg: '#DCE6FB', fg: BLUE, text: 'Çağrıldı' },
};

const tabular = { fontVariant: ['tabular-nums' as const] };

function ago(iso: string, now: number) {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  return m < 1 ? 'az önce' : `${m} dk önce`;
}

export function PatientFlow({
  appointments,
  isDoctor,
  onChanged,
}: {
  /** Bugünün randevuları (hekim için yalnızca kendi randevuları) */
  appointments: Appointment[];
  /** Hekim görünümü: Çağır düğmesi; diğerleri çağrıları görür ve yönlendirir */
  isDoctor: boolean;
  onChanged: () => void;
}) {
  const router = useRouter();
  const { can, clinic, member } = useClinicSession();
  const [tab, setTab] = useState<Tab | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [arriving, setArriving] = useState<Appointment | null>(null);
  // Koltuğa alma / çağırma öncesi: imzalı tedavi onamı eksikse uyarı
  const [consentAsk, setConsentAsk] = useState<{
    a: Appointment;
    missing: ConsentTreatment[];
    label: string;
    go: () => void;
  } | null>(null);
  const [flash, setFlash] = useState<{ text: string; undoId?: string; error?: boolean } | null>(
    null,
  );
  const canMove = can('hasta.akis');
  const { data: nextVisits } = useOpenNextVisits();
  const nextByAppt = new Map(nextVisits.map((n) => [n.fromAppointment, n]));
  const [now, setNow] = useState(() => Date.now());

  // "Canlı": ekran açıkken 15 sn'de bir tazelenir (yeni çağrılar, bekleme süreleri)
  useFocusEffect(
    useCallback(() => {
      const t = setInterval(() => {
        setNow(Date.now());
        onChanged();
      }, 15000);
      return () => clearInterval(t);
    }, [onChanged]),
  );

  const live = appointments
    .filter((a) => a.status !== 'iptal' && a.status !== 'gelmedi')
    .sort((x, y) => x.start.localeCompare(y.start));
  const done = live.filter((a) => flowStage(a) === 'cikti').length;
  const count = (t: Tab) => live.filter((a) => tabOf(flowStage(a)) === t).length;
  const shown = tab ? live.filter((a) => tabOf(flowStage(a)) === tab) : live;
  const isCalled = (a: Appointment) => !!a.calledAt && flowStage(a) === 'bekleme';
  // Resepsiyon (ve hekim olmayan herkes): bekleyen çağrılar, en eskisi önce
  const calls =
    !isDoctor && canMove
      ? live.filter(isCalled).sort((x, y) => x.calledAt!.localeCompare(y.calledAt!))
      : [];

  const fail = (e: unknown, fallback: string) =>
    setFlash({ text: e instanceof Error ? e.message : fallback, error: true });

  const run = async (id: string, job: () => Promise<void>, ok?: string, undoable = false) => {
    setBusy(id);
    setFlash(null);
    try {
      await job();
      if (ok) setFlash({ text: ok, undoId: undoable ? id : undefined });
      onChanged();
    } catch (e) {
      fail(e, 'Güncellenemedi.');
    } finally {
      setBusy(null);
    }
  };

  /** Onam kontrolü açıksa ve bu randevuda onamı eksik işlem varsa önce uyarı */
  const withConsent = async (a: Appointment, label: string, go: () => void) => {
    if (!clinic.consent.check || !a.patientId) return go();
    setBusy(a.id);
    let missing: ConsentTreatment[] = [];
    try {
      missing = await fetchAppointmentConsentMissing(a.id);
    } catch {
      // Denetlenemezse iş engellenmez
    }
    setBusy(null);
    if (!missing.length) return go();
    setFlash(null);
    setConsentAsk({ a, missing, label, go });
  };

  const advance = (a: Appointment) => {
    const stage = flowStage(a);
    const next = nextFlow(stage);
    if (!next) return;
    // "Geldi": sağlık teyidi açıksa önce pencere
    if (stage === 'gelecek' && a.patientId && can('saglik.detay.yaz') && clinic.anamnez.askEach) {
      setFlash(null);
      setArriving(a);
      return;
    }
    const titles: Record<string, string> = {
      bekleme: 'bekleme salonu',
      koltukta: 'koltukta',
      odeme: 'ödemede',
      cikti: 'tamamlandı',
    };
    const go = () =>
      run(a.id, () => setFlow(a.id, next.stage), `${a.patientName} → ${titles[next.stage]}`, true);
    if (next.stage === 'koltukta') return withConsent(a, next.label, go);
    go();
  };

  const call = (a: Appointment) =>
    withConsent(a, 'Çağır', () =>
      run(a.id, () => callPatient(a.id), `${a.patientName} çağrıldı · resepsiyona iletildi`),
    );
  const cancelCall = (a: Appointment) =>
    run(a.id, () => callPatient(a.id, true), `${a.patientName} için çağrı geri alındı`);
  const direct = (a: Appointment) =>
    withConsent(a, 'Koltuğa al', () =>
      run(a.id, () => setFlow(a.id, 'koltukta'), `${a.patientName} → ${a.chairName}`, true),
    );

  const undo = async (id: string) => {
    setFlash(null);
    try {
      await setFlow(id, 'geri');
      onChanged();
    } catch (e) {
      fail(e, 'Geri alınamadı.');
    }
  };

  const arrivalDone = () => {
    const a = arriving!;
    setArriving(null);
    setFlash({ text: `${a.patientName} → bekleme salonu`, undoId: a.id });
    onChanged();
  };

  const openPatient = (a: Appointment) =>
    router.push(
      a.patientId
        ? { pathname: '/hastalar/[id]', params: { id: a.patientId } }
        : { pathname: '/takvim/[id]', params: { id: a.id } },
    );

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={styles.title}>Hasta akışı</Text>
          <Text style={styles.sub}>
            Bugün · {live.length} hasta · {done} tamamlandı
          </Text>
        </View>
        <View style={styles.live}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>Canlı</Text>
        </View>
      </View>

      {calls.map((a) => (
        <View key={a.id} style={styles.call}>
          <View style={styles.callTop}>
            <View style={styles.callIcon}>
              <Ionicons name="megaphone-outline" size={20} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={styles.callWho} numberOfLines={1}>
                {a.doctorName} hastayı çağırıyor · {ago(a.calledAt!, now)}
              </Text>
              <Text style={styles.callWhat} numberOfLines={2}>
                {a.patientName} → {a.chairName}
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => direct(a)}
            disabled={busy === a.id}
            accessibilityRole="button"
            accessibilityLabel={`${a.patientName} yönlendirildi`}
            style={({ pressed }) => [styles.callBtn, pressed && { opacity: 0.85 }]}>
            {busy === a.id ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.callBtnText}>Yönlendirdim</Text>
            )}
          </Pressable>
        </View>
      ))}

      {flash ? (
        <View style={[styles.flash, flash.error && { backgroundColor: Colors.dangerSoft }]}>
          <Text style={[styles.flashText, flash.error && { color: Colors.danger }]}>
            {flash.error ? '' : '✓ '}
            {flash.text}
          </Text>
          {flash.undoId ? (
            <Pressable onPress={() => undo(flash.undoId!)} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.undo}>Geri al</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View style={styles.tabs} accessibilityRole="tablist">
        {TABS.map((t) => {
          const on = tab === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => setTab(on ? null : t.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={[styles.tab, on && styles.tabOn]}>
              <Text
                style={[styles.tabText, on && { color: Colors.text }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}>
                {t.label}
              </Text>
              <View style={[styles.tabCount, on && { backgroundColor: Colors.primary }]}>
                <Text style={[styles.tabCountText, tabular, on && { color: '#FFFFFF' }]}>
                  {count(t.key)}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.list}>
        {shown.length === 0 ? (
          <Text style={styles.empty}>
            {live.length === 0 ? 'Bugün hasta yok.' : 'Bu aşamada hasta yok.'}
          </Text>
        ) : null}
        {shown.map((a, i) => {
          const stage = flowStage(a);
          const called = isCalled(a);
          const l = called ? look.cagri : look[stage];
          const what = a.clinical?.procedure ?? visitTypeLabels[a.visitType];
          const mins = minutesInStage(a, now);
          let sub = isDoctor ? what : `${what} · ${a.doctorName}`;
          if (called) sub = `Çağrıldı · ${a.chairName} · ${ago(a.calledAt!, now)}`;
          else if (stage === 'bekleme') sub += ` · ${mins} dk bekliyor`;
          else if (stage === 'koltukta') sub += ` · ${a.chairName}`;
          const mineToCall = isDoctor && canMove && a.doctorMemberId === member.id;
          const canCall = mineToCall && stage === 'bekleme' && !called;
          const next = canMove ? nextFlow(stage) : null;
          const nv = stage === 'odeme' ? nextByAppt.get(a.id) : undefined;
          const expanded = open === a.id;
          return (
            <View key={a.id} style={i > 0 && styles.rowLine}>
              <View style={styles.row}>
                <Pressable
                  onPress={() => setOpen(expanded ? null : a.id)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  accessibilityLabel={`${startTime(a)} ${a.patientName}, ${l.text}`}
                  style={({ pressed }) => [styles.rowMain, pressed && { opacity: 0.7 }]}>
                  <View style={[styles.dot, { backgroundColor: l.dot }]} />
                  <Text style={[styles.time, tabular]}>{startTime(a)}</Text>
                  <View style={styles.divider} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={styles.name} numberOfLines={1}>
                      {a.patientName}
                    </Text>
                    <Text
                      style={[
                        styles.what,
                        called && { color: BLUE },
                        stage === 'bekleme' && !called && mins >= 10 && { color: Colors.danger },
                      ]}
                      numberOfLines={1}>
                      {sub}
                    </Text>
                  </View>
                </Pressable>
                {canCall ? (
                  <Pressable
                    onPress={() => call(a)}
                    disabled={busy === a.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${a.patientName} hastasını çağır`}
                    style={({ pressed }) => [styles.callSmall, pressed && { opacity: 0.85 }]}>
                    {busy === a.id ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <Ionicons name="megaphone-outline" size={15} color="#FFFFFF" />
                        <Text style={styles.callSmallText}>Çağır</Text>
                      </>
                    )}
                  </Pressable>
                ) : (
                  <View style={[styles.pill, { backgroundColor: l.bg }]}>
                    <Text style={[styles.pillText, { color: l.fg }]}>{l.text}</Text>
                  </View>
                )}
              </View>

              {expanded ? (
                <View style={styles.more}>
                  {nv ? (
                    <View style={styles.nextVisit}>
                      <Text style={styles.nextVisitLabel}>Sonraki seans</Text>
                      <Text style={styles.nextVisitText} numberOfLines={2}>
                        {nextVisitSummary(nv)}
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.moreBtns}>
                    {next ? (
                      <Pressable
                        onPress={() => advance(a)}
                        disabled={busy === a.id}
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          styles.btn,
                          styles.btnPrimary,
                          pressed && { opacity: 0.85 },
                        ]}>
                        <Text style={[styles.btnText, { color: '#FFFFFF' }]}>{next.label}</Text>
                      </Pressable>
                    ) : null}
                    {mineToCall && called ? (
                      <Pressable
                        onPress={() => cancelCall(a)}
                        disabled={busy === a.id}
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.btn, pressed && { opacity: 0.85 }]}>
                        <Text style={styles.btnText}>Çağrıyı geri al</Text>
                      </Pressable>
                    ) : null}
                    {nv && can('randevu.yaz') && a.patientId ? (
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: '/takvim/yeni',
                            params: { patientId: a.patientId!, sonraki: nv.id },
                          })
                        }
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.btn, pressed && { opacity: 0.85 }]}>
                        <Text style={styles.btnText}>Randevu ver</Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={() => openPatient(a)}
                      accessibilityRole="link"
                      style={({ pressed }) => [styles.btn, pressed && { opacity: 0.85 }]}>
                      <Text style={styles.btnText}>{a.patientId ? 'Hasta kartı' : 'Randevu'}</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      {consentAsk ? (
        <ConsentSheet
          appointmentId={consentAsk.a.id}
          patientName={consentAsk.a.patientName}
          missing={consentAsk.missing}
          isDoctor={isDoctor}
          proceedLabel={consentAsk.label}
          onClose={() => setConsentAsk(null)}
          onRequested={() => {
            const a = consentAsk.a;
            setConsentAsk(null);
            setFlash({
              text: isDoctor
                ? `${a.patientName}: onam istendi · resepsiyon/asistan uyarıldı`
                : `${a.patientName}: önce onam alınacak · Onay ve Hatırlatmalar'da`,
            });
          }}
          onProceed={() => {
            const go = consentAsk.go;
            setConsentAsk(null);
            go();
          }}
        />
      ) : null}

      {arriving ? (
        <ArrivalHealthSheet
          appointment={arriving}
          onClose={() => setArriving(null)}
          onDone={arrivalDone}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  title: { fontSize: 18, fontFamily: Fonts.headingSemi, color: Colors.text },
  sub: { fontSize: 13, color: Colors.textSecondary },
  live: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.successSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.success },
  liveText: { fontSize: 12, fontFamily: Fonts.bodyBold, color: Colors.success },

  call: {
    backgroundColor: '#EAF0FD',
    borderWidth: 1,
    borderColor: '#C9D7F7',
    borderRadius: 18,
    padding: 14,
    gap: Spacing.md,
  },
  callTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  callIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callWho: { fontSize: 12, fontFamily: Fonts.bodyBold, color: BLUE },
  callWhat: { fontSize: 17, fontFamily: Fonts.heading, color: Colors.text },
  callBtn: {
    height: 44,
    borderRadius: 12,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callBtnText: { fontSize: 15, fontFamily: Fonts.bodyBold, color: '#FFFFFF' },

  flash: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.ink,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  flashText: { flex: 1, fontSize: 14, color: '#FFFFFF' },
  undo: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.mint },

  tabs: {
    flexDirection: 'row',
    gap: 2,
    padding: 4,
    borderRadius: 14,
    backgroundColor: '#E6EBE9',
  },
  tab: {
    flex: 1,
    minWidth: 0,
    height: 40,
    borderRadius: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 2,
  },
  tabOn: {
    backgroundColor: Colors.surface,
    shadowColor: '#0F1E2C',
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  tabText: { flexShrink: 1, fontSize: 12, fontFamily: Fonts.bodyBold, color: Colors.textSecondary },
  tabCount: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#D3DAD8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabCountText: { fontSize: 11, fontFamily: Fonts.bodyBold, color: '#3B4853' },

  list: {
    backgroundColor: Colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  empty: { padding: 22, fontSize: 13, color: Colors.textSecondary, textAlign: 'center' },
  rowLine: { borderTopWidth: 1, borderTopColor: '#EEF1F0' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingRight: 14 },
  rowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: 14,
    paddingLeft: 14,
  },
  dot: { width: 9, height: 9, borderRadius: 5 },
  time: { width: 46, fontSize: 16, fontFamily: Fonts.heading, color: Colors.text },
  divider: { width: 1, alignSelf: 'stretch', backgroundColor: Colors.border },
  name: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  what: { fontSize: 12, color: Colors.textSecondary },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  pillText: { fontSize: 12, fontFamily: Fonts.bodyBold },
  callSmall: {
    minWidth: 82,
    height: 36,
    borderRadius: 999,
    backgroundColor: Colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
  },
  callSmallText: { fontSize: 13, fontFamily: Fonts.bodyBold, color: '#FFFFFF' },

  more: { paddingHorizontal: 14, paddingBottom: 14, gap: Spacing.sm },
  moreBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  btn: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimary: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  btnText: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.text },
  nextVisit: { gap: 4, padding: 10, borderRadius: 10, backgroundColor: '#EEF2FB' },
  nextVisitLabel: { fontSize: 11, fontFamily: Fonts.bodyBold, color: BLUE },
  nextVisitText: { fontSize: 12, color: Colors.text },
});
