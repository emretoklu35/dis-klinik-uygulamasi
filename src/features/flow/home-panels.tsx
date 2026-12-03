/**
 * Ana Sayfa panelleri: Hasta akışı panosu ve İş kutusu.
 * Akış: Gelecek → Bekleme salonu → Koltukta → Ödeme/çıkış (tek düğmeyle ilerler, geri alınabilir).
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter, type Href } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { visitTypeLabels } from '@/features/appointments/clinic';
import type { Appointment } from '@/features/appointments/types';
import { startTime } from '@/features/appointments/utils';
import { nextVisitSummary, useOpenNextVisits } from '@/features/appointments/next-visits';
import { useClinicSession } from '@/features/session/session-context';
import { useTasks } from '@/features/tasks/tasks';
import { leaveRangeLabel, useLeaveInbox } from '@/features/appointments/leaves';
import { addDays, formatDayShort, todayKey } from '@/lib/dates';
import { formatTL } from '@/lib/money';

import { ArrivalHealthSheet } from './arrival-health';
import {
  flowStage,
  flowStages,
  minutesInStage,
  nextFlow,
  setFlow,
  useInboxPatients,
  usePendingAnamnesis,
  useWorkInbox,
  type FlowStage,
  type InboxPatient,
} from './flow';

type IconName = ComponentProps<typeof Ionicons>['name'];

const tabular = { fontVariant: ['tabular-nums' as const] };

export function FlowBoard({
  appointments,
  wide,
  onChanged,
}: {
  /** Bugünün randevuları (iptal/gelmedi hariç tutulur) */
  appointments: Appointment[];
  wide: boolean;
  onChanged: () => void;
}) {
  const router = useRouter();
  const { can, clinic } = useClinicSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [arriving, setArriving] = useState<Appointment | null>(null);
  const [flash, setFlash] = useState<{ text: string; undoId?: string; error?: boolean } | null>(
    null,
  );
  const canMove = can('hasta.akis');
  const { data: nextVisits } = useOpenNextVisits();
  const nextByAppt = new Map(nextVisits.map((n) => [n.fromAppointment, n]));

  const live = appointments.filter((a) => a.status !== 'iptal' && a.status !== 'gelmedi');
  const done = live.filter((a) => flowStage(a) === 'cikti').length;
  const byStage = (s: FlowStage) =>
    live.filter((a) => flowStage(a) === s).sort((x, y) => x.start.localeCompare(y.start));

  const advance = async (a: Appointment) => {
    const next = nextFlow(flowStage(a));
    if (!next) return;
    setBusy(a.id);
    setFlash(null);
    try {
      await setFlow(a.id, next.stage);
      const title =
        next.stage === 'cikti'
          ? 'uğurlandı'
          : flowStages.find((s) => s.key === next.stage)?.title.toLocaleLowerCase('tr');
      setFlash({ text: `${a.patientName} → ${title}`, undoId: a.id });
      onChanged();
    } catch (e) {
      setFlash({ text: e instanceof Error ? e.message : 'Güncellenemedi.', error: true });
    } finally {
      setBusy(null);
    }
  };

  /** "Geldi": sağlık teyidi açıksa önce pencere, değilse doğrudan bekleme salonu */
  const onAdvance = (a: Appointment) => {
    if (
      flowStage(a) === 'gelecek' &&
      a.patientId &&
      can('saglik.detay.yaz') &&
      clinic.anamnez.askEach
    ) {
      setFlash(null);
      setArriving(a);
      return;
    }
    advance(a);
  };

  const arrivalDone = () => {
    const a = arriving!;
    setArriving(null);
    setFlash({ text: `${a.patientName} → bekleme salonu`, undoId: a.id });
    onChanged();
  };

  const undo = async (id: string) => {
    setFlash(null);
    try {
      await setFlow(id, 'geri');
      onChanged();
    } catch (e) {
      setFlash({ text: e instanceof Error ? e.message : 'Geri alınamadı.', error: true });
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>Hasta akışı</Text>
        <Text style={styles.sub}>
          Bugün · {live.length} hasta · {done} uğurlandı
        </Text>
        <View style={styles.live}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>Canlı</Text>
        </View>
      </View>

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

      <View style={[styles.columns, !wide && styles.columnsNarrow]}>
        {flowStages.map((stage) => {
          const items = byStage(stage.key);
          return (
            <View key={stage.key} style={[styles.column, !wide && styles.columnNarrow]}>
              <View style={styles.colHead}>
                <View style={[styles.dot, { backgroundColor: stage.color }]} />
                <Text style={styles.colTitle}>{stage.title}</Text>
                <Text style={[styles.colCount, tabular]}>{items.length}</Text>
              </View>
              {items.length === 0 ? <Text style={styles.colEmpty}>Şu an kimse yok</Text> : null}
              {items.map((a) => {
                const next = nextFlow(stage.key);
                const mins = minutesInStage(a);
                return (
                  <View key={a.id} style={styles.pcard}>
                    <Pressable
                      onPress={() =>
                        router.push(
                          a.patientId
                            ? { pathname: '/hastalar/[id]', params: { id: a.patientId } }
                            : { pathname: '/takvim/[id]', params: { id: a.id } },
                        )
                      }
                      accessibilityRole="link"
                      accessibilityLabel={`${a.patientName}, ${startTime(a)}`}
                      style={({ hovered }) => [styles.pinfo, hovered && { opacity: 0.8 }]}>
                      <View style={styles.prow}>
                        <Text style={styles.pname} numberOfLines={1}>
                          {a.patientName}
                        </Text>
                        <Text style={[styles.ptime, tabular]}>{startTime(a)}</Text>
                      </View>
                      <Text style={styles.pwhat} numberOfLines={1}>
                        {a.clinical?.procedure ?? visitTypeLabels[a.visitType]} · {a.chairName}
                      </Text>
                      {stage.key !== 'gelecek' && mins > 0 ? (
                        <Text
                          style={[
                            styles.pwait,
                            tabular,
                            {
                              color:
                                stage.key === 'bekleme' && mins >= 10 ? Colors.danger : stage.color,
                            },
                          ]}>
                          {stage.key === 'bekleme'
                            ? `${mins} dk bekliyor`
                            : stage.key === 'koltukta'
                              ? `Koltukta ${mins} dk`
                              : `Seans bitti · ${mins} dk önce`}
                        </Text>
                      ) : a.status === 'bekliyor' ? (
                        <Text style={[styles.pwait, { color: Colors.warning }]}>
                          Teyit bekliyor
                        </Text>
                      ) : null}
                    </Pressable>
                    {stage.key === 'odeme' && nextByAppt.get(a.id) ? (
                      <View style={styles.nextVisit}>
                        <Text style={styles.nextVisitLabel}>Sonraki seans</Text>
                        <Text style={styles.nextVisitText} numberOfLines={2}>
                          {nextVisitSummary(nextByAppt.get(a.id)!)}
                        </Text>
                        {can('randevu.yaz') && a.patientId ? (
                          <Pressable
                            onPress={() =>
                              router.push({
                                pathname: '/takvim/yeni',
                                params: {
                                  patientId: a.patientId!,
                                  sonraki: nextByAppt.get(a.id)!.id,
                                },
                              })
                            }
                            accessibilityRole="button"
                            style={({ pressed, hovered }) => [
                              styles.nextVisitBtn,
                              (pressed || hovered) && { opacity: 0.85 },
                            ]}>
                            <Text style={styles.nextVisitBtnText}>Randevu ver</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ) : null}
                    {canMove && next ? (
                      <Pressable
                        onPress={() => onAdvance(a)}
                        disabled={busy === a.id}
                        accessibilityRole="button"
                        accessibilityLabel={`${a.patientName}: ${next.label}`}
                        style={({ pressed, hovered }) => [
                          styles.pbtn,
                          stage.key === 'bekleme' && styles.pbtnPrimary,
                          (pressed || hovered) && { opacity: 0.85 },
                        ]}>
                        {busy === a.id ? (
                          <ActivityIndicator size="small" color={Colors.primary} />
                        ) : (
                          <Text
                            style={[
                              styles.pbtnText,
                              stage.key === 'bekleme' && { color: '#FFFFFF' },
                            ]}>
                            {next.label}
                          </Text>
                        )}
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
            </View>
          );
        })}
      </View>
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

type InboxItem = {
  key: string;
  icon: IconName;
  tone: 'danger' | 'warning' | 'primary' | 'blue';
  title: string;
  sub: string;
  cta: string;
  href: Href;
  /** Ad ad hastalar: her birine tıklayınca hasta sayfası açılır */
  people?: InboxPatient[];
  /** Alt satır kırmızı (ör. geciken görev) */
  subDanger?: boolean;
  /** Kişiye tıklayınca açılacak sayfa (varsayılan: hasta sayfası) */
  personHref?: (p: InboxPatient) => Href;
};

const toneStyle = {
  danger: { bg: Colors.dangerSoft, fg: Colors.danger },
  warning: { bg: Colors.warningSoft, fg: Colors.warning },
  primary: { bg: Colors.primarySoft, fg: Colors.primaryDeep },
  blue: { bg: '#E6EEFB', fg: '#1E4FBF' },
};

export function WorkInbox() {
  const router = useRouter();
  const { data, loading } = useWorkInbox();
  const { member, can, doctors } = useClinicSession();
  const isDoctor = doctors.some((d) => d.id === member.id);
  const { data: tasks } = useTasks();
  const { data: people } = useInboxPatients();
  const { data: pendingAnamnesis } = usePendingAnamnesis();
  const { data: leaveInbox } = useLeaveInbox();
  const items: InboxItem[] = [];
  const add = (
    n: number | null,
    item: Omit<InboxItem, 'title'> & { title: (n: number) => string },
  ) => {
    if (n && n > 0) items.push({ ...item, title: item.title(n) });
  };
  const today = todayKey();
  // "Anamnezi doğrula" görevleri ayrı satırda (hasta adlarıyla) gösterilir
  const myTasks = tasks
    .filter(
      (t) =>
        t.assigneeId === member.id &&
        !t.done &&
        !(t.source === 'sistem' && t.title === 'Anamnezi doğrula'),
    )
    .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
  const lateTasks = myTasks.filter((t) => t.dueDate && t.dueDate < today).length;
  add(can('gorev.oku') ? myTasks.length : 0, {
    key: 'gorev',
    icon: 'checkbox-outline',
    tone: lateTasks > 0 ? 'danger' : 'primary',
    title: (n) => `Size atanmış ${n} görev`,
    sub: lateTasks > 0 ? `${lateTasks} tanesi gecikti` : (myTasks[0]?.title ?? ''),
    subDanger: lateTasks > 0,
    cta: 'Görevler',
    href: '/gorevler',
  });
  add(can('saglik.onay') ? pendingAnamnesis.length : 0, {
    key: 'anamnez',
    icon: 'medkit-outline',
    tone: 'warning',
    title: (n) => `${n} hastanın anamnezi onay bekliyor`,
    sub: 'Resepsiyon/asistan girdi · formla karşılaştırıp hastanın sayfasından onaylayın',
    cta: 'İlk hastayı aç',
    href: {
      pathname: '/hastalar/[id]',
      params: { id: pendingAnamnesis[0]?.patientId ?? '' },
    },
    people: pendingAnamnesis,
  });
  add(leaveInbox.pending, {
    key: 'izin-onay',
    icon: 'airplane-outline',
    tone: 'warning',
    title: (n) => `${n} hekim izin talebi onayınızı bekliyor`,
    sub: 'Etkilenecek randevuları görüp onaylayın ya da reddedin',
    cta: 'İzinler',
    href: '/izinler',
  });
  add(leaveInbox.pendingStaff, {
    key: 'izin-onay-ekip',
    icon: 'airplane-outline',
    tone: 'warning',
    title: (n) => `${n} izin talebi onayınızı bekliyor`,
    sub: 'Kalan izni ve o günlerde yerine bakan olup olmadığını görüp yanıtlayın',
    cta: 'Ekip izinleri',
    href: { pathname: '/ayarlar/ekip', params: { bolum: 'izin' } },
  });
  for (const l of leaveInbox.decided) {
    items.push({
      key: `izin-yanit-${l.id}`,
      icon: 'airplane-outline',
      tone: l.status === 'onaylandi' ? 'primary' : 'danger',
      title: `İzin talebiniz ${l.status === 'onaylandi' ? 'onaylandı' : 'reddedildi'}`,
      sub:
        l.status === 'reddedildi' && l.decisionNote
          ? `${leaveRangeLabel(l)} · ${l.decisionNote}`
          : leaveRangeLabel(l),
      subDanger: l.status === 'reddedildi',
      cta: 'İzinlerim',
      href: isDoctor ? '/izinler' : '/ayarlar/ekip',
    });
  }
  add(leaveInbox.affected.length, {
    key: 'izin-randevu',
    icon: 'call-outline',
    tone: 'danger',
    title: (n) => `İzinli hekimin ${n} randevusuna yeni saat verin`,
    sub: `${[...new Set(leaveInbox.affected.map((a) => a.doctorName))].join(', ')} izinli · hastayı arayıp randevuyu taşıyın`,
    cta: 'İzinler',
    href: '/izinler',
    people: leaveInbox.affected.map((a) => ({
      appointmentId: a.appointmentId,
      patientId: a.patientId ?? '',
      name: a.patientName,
      start: a.start,
    })),
    personHref: (p) => ({ pathname: '/takvim/[id]', params: { id: p.appointmentId ?? '' } }),
  });
  add(data.unconfirmed, {
    key: 'teyit',
    icon: 'call-outline',
    tone: 'warning',
    title: (n) => `${n} randevu teyit bekliyor`,
    sub: 'Bugün ve yarın · arayın ya da mesaj atın',
    cta: 'Takvim',
    href: '/takvim',
    people: people.unconfirmed,
  });
  const kvkkSoon = people.kvkk.filter((p) => p.start).length;
  add(can('kvkk.takip') ? data.missingKvkk : 0, {
    key: 'kvkk',
    icon: 'document-text-outline',
    tone: 'danger',
    title: (n) => `${n} hastanın KVKK formu imzalanmamış`,
    sub:
      kvkkSoon > 0
        ? `${kvkkSoon} tanesi bugün/yarın geliyor · gelince imzalatıp "Belgeler"den yükleyin`
        : 'İmzalı formu hastanın sayfasında "Belgeler"den yükleyin',
    cta: 'Listeyi aç',
    href: { pathname: '/hastalar', params: { gorunum: 'kvkk' } },
    people: people.kvkk,
  });
  add(can('kvkk.takip') ? people.anamnez.length : 0, {
    key: 'anamnez-eksik',
    icon: 'medkit-outline',
    tone: 'warning',
    title: (n) => `Bugün gelecek ${n} hastanın anamnezi eksik ya da eski`,
    sub: 'Hasta gelince “Geldi” penceresi hatırlatır',
    cta: 'Hastalar',
    href: '/hastalar',
    people: people.anamnez,
  });
  add(data.requests, {
    key: 'talep',
    icon: 'globe-outline',
    tone: 'blue',
    title: (n) => `${n} online randevu talebi`,
    sub: 'Onaylayın ya da başka saat önerin',
    cta: 'Yanıtla',
    href: '/takvim',
  });
  add(data.recall, {
    key: 'recall',
    icon: 'refresh-outline',
    tone: 'primary',
    title: (n) => `${n} hastanın kontrolü geldi`,
    sub: 'Kontrol süresi doldu, ileri randevusu yok',
    cta: 'Çağrı gönder',
    href: '/iletisim',
  });
  add(data.lateInstallments, {
    key: 'taksit',
    icon: 'card-outline',
    tone: 'danger',
    title: (n) => `${n} taksit gecikti`,
    sub: data.lateAmount ? `Toplam ${formatTL(data.lateAmount)}` : 'Ödeme bekleniyor',
    cta: 'Kasada aç',
    href: '/kasa',
  });
  add(data.waitlist, {
    key: 'bekleme',
    icon: 'hourglass-outline',
    tone: 'blue',
    title: (n) => `${n} hasta bekleme listesinde`,
    sub: 'Boşalan saate yerleştirin',
    cta: 'Takvim',
    href: '/takvim',
  });
  add(data.lowStock, {
    key: 'stok',
    icon: 'cube-outline',
    tone: 'warning',
    title: (n) => `${n} malzeme kritik seviyede`,
    sub: 'Sipariş verilmeli',
    cta: 'Stok',
    href: '/stok',
  });

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>İş kutusu</Text>
        {items.length > 0 ? (
          <View style={styles.badge}>
            <Text style={[styles.badgeText, tabular]}>{items.length}</Text>
          </View>
        ) : null}
        <Text style={[styles.sub, { marginLeft: 'auto' }]}>Sistem sizin için topladı</Text>
      </View>
      {loading && items.length === 0 ? <ActivityIndicator color={Colors.primary} /> : null}
      {!loading && items.length === 0 ? (
        <View style={styles.allGood}>
          <Ionicons name="checkmark-circle" size={20} color={Colors.success} />
          <Text style={styles.allGoodText}>Her şey yolunda; bekleyen iş yok.</Text>
        </View>
      ) : null}
      {items.map((it) => {
        const t = toneStyle[it.tone];
        return (
          <View key={it.key} style={styles.inboxItem}>
            <Pressable
              onPress={() => router.push(it.href)}
              accessibilityRole="link"
              accessibilityLabel={`${it.title}. ${it.cta}`}
              style={({ hovered, pressed }) => [
                styles.inboxRow,
                (hovered || pressed) && { backgroundColor: '#FAFBFA' },
              ]}>
              <View style={[styles.inboxIcon, { backgroundColor: t.bg }]}>
                <Ionicons name={it.icon} size={17} color={t.fg} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.inboxTitle}>{it.title}</Text>
                <Text
                  style={[styles.inboxSub, it.subDanger && { color: Colors.danger }]}
                  numberOfLines={1}>
                  {it.sub}
                </Text>
              </View>
              <Text style={styles.inboxCta}>{it.cta} ›</Text>
            </Pressable>
            {it.people?.length ? (
              <View style={styles.people}>
                {it.people.slice(0, 6).map((p) => (
                  <Pressable
                    key={p.appointmentId ?? p.patientId}
                    onPress={() =>
                      router.push(
                        it.personHref
                          ? it.personHref(p)
                          : { pathname: '/hastalar/[id]', params: { id: p.patientId } },
                      )
                    }
                    accessibilityRole="link"
                    accessibilityLabel={
                      p.start ? `${p.name}, ${dayLabel(p.start)} ${p.start.slice(11, 16)}` : p.name
                    }
                    style={({ hovered, pressed }) => [
                      styles.person,
                      (hovered || pressed) && { borderColor: t.fg },
                    ]}>
                    <Text style={styles.personName}>{p.name}</Text>
                    {p.start ? (
                      <Text style={[styles.personTime, tabular]}>
                        {dayLabel(p.start)} {p.start.slice(11, 16)}
                      </Text>
                    ) : null}
                  </Pressable>
                ))}
                {it.people.length > 6 ? (
                  <Text style={styles.personMore}>+{it.people.length - 6} hasta daha</Text>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** "Bugün" / "Yarın" / "Çar 9 Ara" */
const dayLabel = (local: string) => {
  const day = local.slice(0, 10);
  const today = todayKey();
  if (day === today) return 'Bugün';
  if (day === addDays(today, 1)) return 'Yarın';
  return formatDayShort(day);
};

const styles = StyleSheet.create({
  nextVisit: {
    gap: 4,
    marginTop: 6,
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#EEF2FB',
  },
  nextVisitLabel: { fontSize: 11, fontWeight: '700', color: '#1E4FBF', textTransform: 'uppercase' },
  nextVisitText: { fontSize: 12, color: Colors.text },
  nextVisitBtn: {
    alignSelf: 'flex-start',
    marginTop: 2,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 7,
    backgroundColor: '#1E4FBF',
  },
  nextVisitBtnText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  title: { fontSize: 18, fontFamily: Fonts.headingSemi, color: Colors.text },
  sub: { fontSize: 12, color: Colors.textSecondary },
  live: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primarySoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.primary },
  liveText: { fontSize: 12, fontFamily: Fonts.bodySemi, color: Colors.primaryDeep },
  flash: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.ink,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
  },
  flashText: { flex: 1, fontSize: 14, color: '#FFFFFF' },
  undo: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.mint },
  columns: { flexDirection: 'row', gap: Spacing.md },
  columnsNarrow: { flexDirection: 'column' },
  column: {
    flex: 1,
    minWidth: 0,
    backgroundColor: Colors.background,
    borderRadius: 12,
    padding: 10,
    gap: 8,
    minHeight: 180,
  },
  columnNarrow: { minHeight: 0 },
  colHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  colTitle: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.text },
  colCount: { marginLeft: 'auto', fontSize: 12, color: Colors.textSecondary },
  colEmpty: { fontSize: 12, color: Colors.textSecondary, textAlign: 'center', paddingVertical: 14 },
  pcard: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 10,
    gap: 8,
  },
  pinfo: { gap: 3 },
  prow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pname: { flex: 1, fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  ptime: { fontSize: 12, color: Colors.textSecondary },
  pwhat: { fontSize: 12, color: '#3B4954' },
  pwait: { fontSize: 11, fontFamily: Fonts.bodySemi },
  pbtn: {
    minHeight: 36,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#D6DDDA',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  pbtnPrimary: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  pbtnText: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.text },
  badge: {
    backgroundColor: Colors.danger,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 1,
  },
  badgeText: { fontSize: 12, fontFamily: Fonts.bodyBold, color: '#FFFFFF' },
  allGood: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  allGoodText: { fontSize: 14, color: Colors.textSecondary },
  inboxItem: { borderTopWidth: 1, borderTopColor: '#F0F3F2', paddingBottom: 4 },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingLeft: 52, paddingBottom: 8 },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  personName: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.text },
  personTime: { fontSize: 12, color: Colors.textSecondary },
  personMore: { fontSize: 12, color: Colors.textSecondary, alignSelf: 'center' },
  inboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 8,
  },
  inboxIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inboxTitle: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  inboxSub: { fontSize: 12, color: Colors.textSecondary },
  inboxCta: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.primary },
});
