/**
 * Onay ve Hatırlatmalar (eski adıyla İş kutusu): KVKK, teyit, anamnez, izin, görev, stok…
 * Ana Sayfa'da Hasta akışının üstünde tek satırlık şerit (InboxStrip) olarak görünür;
 * dokununca /hatirlatmalar ekranı (InboxList) açılır. Bekleyen iş yoksa şerit hiç çizilmez.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter, type Href } from 'expo-router';
import { useCallback, type ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts, Spacing } from '@/constants/theme';
import { appointmentBeforeReturn, isLate, useLabJobs } from '@/features/lab/lab-jobs';
import { useNotificationLive } from '@/features/notifications/live';
import { useConsentInbox } from '@/features/consent/consent';
import { useClinicSession } from '@/features/session/session-context';
import { useTasks } from '@/features/tasks/tasks';
import { leaveRangeLabel, useLeaveInbox } from '@/features/appointments/leaves';
import { addDays, formatDayShort, todayKey } from '@/lib/dates';
import { formatTL } from '@/lib/money';

import { useInboxPatients, usePendingAnamnesis, useWorkInbox, type InboxPatient } from './flow';

type IconName = ComponentProps<typeof Ionicons>['name'];

const tabular = { fontVariant: ['tabular-nums' as const] };

export type InboxItem = {
  key: string;
  /** onay: kişinin yanıtını bekleyen iş; hatirlatma: gözden kaçmaması gereken durum */
  kind: 'onay' | 'hatirlatma';
  /** Kaç kişi/kayıt (şeritteki sayaç için) */
  n: number;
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
  /** Yalnızca bilgi (izin yanıtı): görülünce düşer */
  leaveId?: string;
  /** Kişiye tıklayınca açılacak sayfa (varsayılan: hasta sayfası) */
  personHref?: (p: InboxPatient) => Href;
};

const toneStyle = {
  danger: { bg: Colors.dangerSoft, fg: Colors.danger },
  warning: { bg: Colors.warningSoft, fg: Colors.warning },
  primary: { bg: Colors.primarySoft, fg: Colors.primaryDeep },
  blue: { bg: '#E6EEFB', fg: '#1E4FBF' },
};

const ONAY_KEYS = new Set(['anamnez', 'izin-onay', 'talep']);

/** Giriş yapan kişinin yetkisine göre bekleyen işler */
export function useInboxItems() {
  const { data, loading, reload: r1 } = useWorkInbox();
  const { member, can } = useClinicSession();
  const { data: tasks, reload: r2 } = useTasks();
  const { data: people, reload: r3 } = useInboxPatients();
  const { data: pendingAnamnesis, reload: r4 } = usePendingAnamnesis();
  const { data: leaveInbox, reload: r5 } = useLeaveInbox();
  const { data: consent, reload: r6 } = useConsentInbox();
  const { data: labJobs, reload: r7 } = useLabJobs();
  // Yeni bildirim (görev, hasta geldi, izin, onam…) gelince bekleyen işler de tazelenir
  const reloadAll = useCallback(() => {
    [r1, r2, r3, r4, r5, r6, r7].forEach((r) => r());
  }, [r1, r2, r3, r4, r5, r6, r7]);
  useNotificationLive(reloadAll);
  const items: InboxItem[] = [];
  const add = (
    n: number | null,
    item: Omit<InboxItem, 'title' | 'kind' | 'n'> & { title: (n: number) => string },
  ) => {
    if (n && n > 0)
      items.push({
        ...item,
        kind: ONAY_KEYS.has(item.key) ? 'onay' : 'hatirlatma',
        n,
        title: item.title(n),
      });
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
    title: (n) => `${n} izin talebi onayınızı bekliyor`,
    sub: 'Kalan izni, yerine bakan olup olmadığını ve hekimde etkilenecek randevuları görüp yanıtlayın',
    cta: 'İzinler',
    href: '/izinler',
  });
  for (const l of leaveInbox.decided) {
    items.push({
      key: `izin-yanit-${l.id}`,
      kind: 'hatirlatma',
      leaveId: l.id,
      n: 1,
      icon: 'airplane-outline',
      tone: l.status === 'onaylandi' ? 'primary' : 'danger',
      title: `İzin talebiniz ${l.status === 'onaylandi' ? 'onaylandı' : 'reddedildi'}`,
      sub:
        l.status === 'reddedildi' && l.decisionNote
          ? `${leaveRangeLabel(l)} · ${l.decisionNote}`
          : leaveRangeLabel(l),
      subDanger: l.status === 'reddedildi',
      cta: 'İzinlerim',
      href: '/izinler',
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
  const lateLab = labJobs.filter((j) => isLate(j));
  add(lateLab.length, {
    key: 'lab-gecikme',
    icon: 'flask-outline',
    tone: 'danger',
    title: (n) => `Laboratuvardan ${n} iş gecikti`,
    sub: [...new Set(lateLab.map((j) => j.labName))].join(', ') + ' · laboratuvarı arayın',
    subDanger: true,
    cta: 'Laboratuvar',
    href: '/laboratuvar',
    people: lateLab.map((j) => ({ patientId: j.patientId, name: `${j.patientName} · ${j.work}` })),
  });
  const earlyLab = labJobs.filter((j) => !isLate(j) && appointmentBeforeReturn(j));
  add(earlyLab.length, {
    key: 'lab-randevu',
    icon: 'flask-outline',
    tone: 'warning',
    title: (n) => `${n} hastanın randevusu laboratuvar işi dönmeden önce`,
    sub: 'Randevuyu kaydırın ya da laboratuvardan erken isteyin',
    cta: 'Laboratuvar',
    href: '/laboratuvar',
    people: earlyLab.map((j) => ({
      patientId: j.patientId,
      name: `${j.patientName} · ${j.work}`,
      start: j.nextStart,
    })),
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
  const consentWaiting = consent.find((c) => c.waiting);
  const consentProceeded = consent.filter((c) => c.proceeded).length;
  const tomorrow = addDays(today, 1);
  const consentSoon = consent.filter((c) => c.start && c.start.slice(0, 10) <= tomorrow).length;
  add(consent.length, {
    key: 'onam',
    icon: 'document-text-outline',
    tone: consentWaiting || consentProceeded ? 'danger' : 'warning',
    title: (n) => `${n} hastanın tedavi onamı eksik`,
    sub: consentWaiting
      ? `Onam bekleniyor: ${consentWaiting.name} · şimdi imzalatıp yükleyin`
      : consentProceeded > 0
        ? `${consentProceeded} hastada işleme onamsız başlandı · imzalı formu yükleyin`
        : consentSoon > 0
          ? `${consentSoon} tanesinin randevusu bugün/yarın · ${consent[0].items}`
          : `${consent[0]?.items ?? ''} · imzalatıp "Belgeler"den yükleyin`,
    subDanger: !!consentWaiting || consentProceeded > 0 || consentSoon > 0,
    cta: 'İlk hastayı aç',
    href: {
      pathname: '/hastalar/[id]',
      params: { id: consent[0]?.patientId ?? '', belge: 'tedavi_onam' },
    },
    people: consent,
    personHref: (p) => ({
      pathname: '/hastalar/[id]',
      params: { id: p.patientId, belge: 'tedavi_onam' },
    }),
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

  // Onaylar önce, sonra hatırlatmalar
  items.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'onay' ? -1 : 1));
  return { items, loading };
}

/** Ana Sayfa şeridi: bekleyen iş yoksa hiç görünmez */
export function InboxStrip() {
  const router = useRouter();
  const { items } = useInboxItems();
  if (items.length === 0) return null;
  const approvals = items.filter((i) => i.kind === 'onay').reduce((t, i) => t + i.n, 0);
  const reminders = items.filter((i) => i.kind === 'hatirlatma').length;
  const urgent = items.some((i) => i.tone === 'danger' || i.subDanger);
  const accent = urgent ? Colors.danger : approvals > 0 ? Colors.warning : Colors.primary;
  const soft = urgent ? Colors.dangerSoft : approvals > 0 ? Colors.warningSoft : Colors.primarySoft;
  const parts = [
    approvals > 0 ? `${approvals} onay` : null,
    reminders > 0 ? `${reminders} hatırlatma` : null,
  ].filter(Boolean);
  const summary = `${parts.join(' · ')} bekliyor`;
  return (
    <Pressable
      onPress={() => router.push('/hatirlatmalar')}
      accessibilityRole="button"
      accessibilityLabel={`Onay ve Hatırlatmalar: ${summary}`}
      style={({ hovered, pressed }) => [
        styles.strip,
        { borderLeftColor: accent },
        (hovered || pressed) && { backgroundColor: '#FAFBFA' },
      ]}>
      <View style={[styles.stripIcon, { backgroundColor: soft }]}>
        <Ionicons name="notifications-outline" size={21} color={accent} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.stripTitle} numberOfLines={1}>
          Onay ve Hatırlatmalar
        </Text>
        <Text style={styles.stripSub} numberOfLines={1}>
          {summary}
        </Text>
      </View>
      <View style={styles.badge}>
        <Text style={[styles.badgeText, tabular]}>{approvals + reminders}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
    </Pressable>
  );
}

/** Onay ve Hatırlatmalar ekranındaki liste */
export function InboxList({ items }: { items: InboxItem[] }) {
  const router = useRouter();
  return (
    <View style={styles.card}>
      {items.map((it, i) => {
        const t = toneStyle[it.tone];
        return (
          <View key={it.key} style={[styles.inboxItem, i === 0 && { borderTopWidth: 0 }]}>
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
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderLeftWidth: 4,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  stripIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stripTitle: { fontSize: 16, fontFamily: Fonts.heading, color: Colors.text },
  stripSub: { fontSize: 13, color: Colors.textSecondary },
  badge: {
    minWidth: 26,
    height: 26,
    borderRadius: 13,
    paddingHorizontal: 7,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.danger,
  },
  badgeText: { fontSize: 13, fontFamily: Fonts.bodyBold, color: '#FFFFFF' },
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
