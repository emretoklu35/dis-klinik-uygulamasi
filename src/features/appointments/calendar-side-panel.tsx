/**
 * Takvim yan paneli: online randevu talepleri ve bekleme listesi.
 */

import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Badge, Button } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import {
  messagingRepository,
  useAppointmentRequests,
  useWaitlist,
  type AppointmentRequest,
  type WaitlistEntry,
} from '@/features/messaging/messaging';
import { useClinicSession, type ClinicInfo } from '@/features/session/session-context';
import { addDays, formatDayShort, minutesToTime, nowLocalDateTime } from '@/lib/dates';

import { isWorkingDay } from './clinic';
import { appointmentRepository } from './repository';
import { findConflicts, scheduleError } from './rules';
import type { Appointment } from './types';

const REQUEST_DURATION = 30;

type Tab = 'talepler' | 'bekleme';

/** "Per 3 Ara 15:30" */
function formatLocal(local: string) {
  return `${formatDayShort(local.slice(0, 10))} ${local.slice(11, 16)}`;
}

/**
 * Talep için uygun ilk saat: tercih edilen saat boşsa o, değilse o andan (ya da şimdiden)
 * sonraki ilk boş dilim. Hekim ve koltuk çakışması kontrol edilir (14 çalışma gününe kadar).
 */
async function findFreeStart(
  clinic: ClinicInfo,
  doctorId: string,
  chairIds: string[],
  preferred?: string,
): Promise<{ start: string; chairId: string } | null> {
  const now = nowLocalDateTime();
  const from = preferred && preferred > now ? preferred : now;
  let day = from.slice(0, 10);
  for (let checked = 0, guard = 0; checked < 14 && guard < 60; guard++, day = addDays(day, 1)) {
    if (!isWorkingDay(day, clinic)) continue;
    checked++;
    const existing = await appointmentRepository.listRange(clinic.id, day, day);
    const times: string[] = [];
    if (preferred && preferred.startsWith(day) && preferred > now) times.push(preferred);
    for (let m = clinic.openMin; m < clinic.closeMin; m += clinic.slotMin) {
      times.push(`${day}T${minutesToTime(m)}`);
    }
    for (const start of times) {
      if (start < from) continue;
      if (scheduleError({ start, durationMin: REQUEST_DURATION }, clinic)) continue;
      for (const chairId of chairIds) {
        const input = { start, durationMin: REQUEST_DURATION, doctorMemberId: doctorId, chairId };
        if (findConflicts(input, existing).length === 0) return { start, chairId };
      }
    }
  }
  return null;
}

export function CalendarSidePanel({
  day,
  dayAppointments,
  onAppointmentsChanged,
  initialTab = 'talepler',
}: {
  /** Açılışta seçili sekme */
  initialTab?: 'talepler' | 'bekleme';
  /** Takvimde seçili gün */
  day: string;
  dayAppointments: Appointment[];
  /** Randevu oluşturulunca takvimi yeniden yüklemek için */
  onAppointmentsChanged: () => void;
}) {
  const { can } = useClinicSession();
  const [tab, setTab] = useState<Tab>(initialTab);
  const requests = useAppointmentRequests();
  const waitlist = useWaitlist();

  return (
    <View style={styles.panel}>
      <View style={styles.card}>
        <View style={styles.tabs} accessibilityRole="tablist">
          <TabButton
            label={`Online talepler · ${requests.data.length}`}
            selected={tab === 'talepler'}
            onPress={() => setTab('talepler')}
          />
          <TabButton
            label={`Bekleme listesi · ${waitlist.data.length}`}
            selected={tab === 'bekleme'}
            onPress={() => setTab('bekleme')}
          />
        </View>

        {tab === 'talepler' ? (
          <RequestList
            items={requests.data}
            loading={requests.loading}
            error={requests.error}
            canWrite={can('randevu.yaz')}
            onChanged={() => {
              requests.reload();
              onAppointmentsChanged();
            }}
          />
        ) : (
          <WaitlistList
            items={waitlist.data}
            loading={waitlist.loading}
            error={waitlist.error}
            canWrite={can('randevu.yaz')}
            onChanged={waitlist.reload}
          />
        )}
      </View>
    </View>
  );
}

function TabButton({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      style={[styles.tab, selected && styles.tabSelected]}>
      <Text style={[styles.tabText, selected && styles.tabTextSelected]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function ListState({
  loading,
  error,
  empty,
}: {
  loading: boolean;
  error: string | null;
  empty: string;
}) {
  if (error) return <Text style={styles.error}>{error}</Text>;
  if (loading) return <ActivityIndicator color={Colors.primary} />;
  return <Text style={styles.muted}>{empty}</Text>;
}

function RequestList({
  items,
  loading,
  error,
  canWrite,
  onChanged,
}: {
  items: AppointmentRequest[];
  loading: boolean;
  error: string | null;
  canWrite: boolean;
  onChanged: () => void;
}) {
  const { clinic, doctors, chairs, can } = useClinicSession();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  if (items.length === 0) {
    return (
      <>
        {message ? <Notice {...message} /> : null}
        <ListState loading={loading} error={error} empty="Bekleyen online talep yok." />
      </>
    );
  }

  const approve = async (r: AppointmentRequest) => {
    const doctor = doctors[0];
    if (!doctor || chairs.length === 0) {
      setMessage({ text: 'Randevu için hekim ve koltuk tanımlı olmalı.', error: true });
      return;
    }
    setBusyId(r.id);
    setMessage(null);
    try {
      const slot = await findFreeStart(
        clinic,
        doctor.id,
        chairs.map((c) => c.id),
        r.preferredStart,
      );
      if (!slot) throw new Error('Önümüzdeki iki hafta içinde boş saat bulunamadı.');
      const appointmentId = await appointmentRepository.create(
        clinic.id,
        {
          patientId: null,
          start: slot.start,
          durationMin: REQUEST_DURATION,
          visitType: 'muayene',
          doctorMemberId: doctor.id,
          chairId: slot.chairId,
          deskNote: `Online talep: ${r.fullName} · ${r.phone} · ${r.procedure ?? '—'}`,
        },
        can('tedavi.yaz'),
      );
      await messagingRepository.handleRequest(r.id, true, appointmentId);
      setMessage({ text: `${r.fullName} için ${formatLocal(slot.start)} randevusu oluşturuldu.` });
      onChanged();
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : 'Talep onaylanamadı.', error: true });
    } finally {
      setBusyId(null);
    }
  };

  const reject = async (r: AppointmentRequest) => {
    setBusyId(r.id);
    setMessage(null);
    try {
      await messagingRepository.handleRequest(r.id, false, null);
      setMessage({ text: `${r.fullName} talebi reddedildi.` });
      onChanged();
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : 'Talep güncellenemedi.', error: true });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={styles.list}>
      {message ? <Notice {...message} /> : null}
      {items.map((r) => (
        <View key={r.id} style={styles.item}>
          <View style={styles.itemHead}>
            <Text style={styles.itemTitle} numberOfLines={1}>
              {r.fullName}
            </Text>
            <Badge label={r.source} tone="primary" />
          </View>
          {r.procedure ? <Text style={styles.itemText}>{r.procedure}</Text> : null}
          <Text style={styles.itemMeta}>
            {r.preferredStart ? `Tercih: ${formatLocal(r.preferredStart)}` : 'Tercih belirtilmedi'}
            {` · ${r.phone}`}
          </Text>
          {canWrite ? (
            <View style={styles.actions}>
              <View style={styles.action}>
                <Button
                  label="Onayla"
                  icon="checkmark"
                  disabled={busyId !== null}
                  onPress={() => approve(r)}
                />
              </View>
              <View style={styles.action}>
                <Button
                  label="Reddet"
                  variant="secondary"
                  disabled={busyId !== null}
                  onPress={() => reject(r)}
                />
              </View>
            </View>
          ) : null}
          {busyId === r.id ? <ActivityIndicator color={Colors.primary} /> : null}
        </View>
      ))}
      <Text style={styles.footnote}>
        Onaylanan talep hastasız randevu olarak açılır; hasta kaydı randevu ekranından bağlanır.
      </Text>
    </View>
  );
}

function WaitlistList({
  items,
  loading,
  error,
  canWrite,
  onChanged,
}: {
  items: WaitlistEntry[];
  loading: boolean;
  error: string | null;
  canWrite: boolean;
  onChanged: () => void;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  if (items.length === 0) {
    return <ListState loading={loading} error={error} empty="Bekleme listesi boş." />;
  }

  const resolve = async (w: WaitlistEntry) => {
    setBusyId(w.id);
    setFailure(null);
    try {
      await messagingRepository.resolveWaitlist(w.id);
      onChanged();
    } catch (e) {
      setFailure(e instanceof Error ? e.message : 'Bekleme listesi güncellenemedi.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={styles.list}>
      {failure ? <Notice text={failure} error /> : null}
      {items.map((w) => (
        <View key={w.id} style={styles.item}>
          <Link href={{ pathname: '/hastalar/[id]', params: { id: w.patientId } }} asChild>
            <Pressable accessibilityRole="link" style={styles.nameLink}>
              <Text style={[styles.itemTitle, styles.linkText]} numberOfLines={1}>
                {w.patientName}
              </Text>
            </Pressable>
          </Link>
          <Text style={styles.itemText}>{w.procedure}</Text>
          {w.preference ? <Text style={styles.itemMeta}>{w.preference}</Text> : null}
          {canWrite ? (
            <View style={styles.actions}>
              <View style={styles.action}>
                <Button
                  label="Randevu ver"
                  icon="calendar-outline"
                  disabled={busyId !== null}
                  onPress={() =>
                    router.push({ pathname: '/takvim/yeni', params: { patientId: w.patientId } })
                  }
                />
              </View>
              <View style={styles.action}>
                <Button
                  label="Listeden çıkar"
                  variant="secondary"
                  disabled={busyId !== null}
                  onPress={() => resolve(w)}
                />
              </View>
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function Notice({ text, error = false }: { text: string; error?: boolean }) {
  return (
    <View style={[styles.notice, error && styles.noticeError]}>
      <Text style={[styles.noticeText, error && { color: Colors.danger }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: Spacing.lg },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    padding: 3,
    gap: 3,
  },
  tab: {
    flex: 1,
    minHeight: 40,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.sm + 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabSelected: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tabText: {
    fontSize: 13,
    fontFamily: Fonts.bodyMedium,
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  tabTextSelected: { color: Colors.text, fontFamily: Fonts.bodySemi },
  list: { gap: Spacing.md },
  item: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 4,
  },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  itemTitle: { flex: 1, fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  itemText: { fontSize: 13, color: Colors.text },
  itemMeta: { fontSize: 12, color: Colors.textSecondary, fontVariant: ['tabular-nums'] },
  nameLink: { minHeight: 28, justifyContent: 'center' },
  linkText: { color: Colors.primary },
  actions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  action: { flex: 1 },
  footnote: { fontSize: 12, color: Colors.textMuted },
  muted: { fontSize: 13, color: Colors.textSecondary },
  error: { fontSize: 13, color: Colors.danger },
  notice: {
    backgroundColor: Colors.primarySoft,
    borderRadius: Radius.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
  },
  noticeError: { backgroundColor: Colors.dangerSoft },
  noticeText: { fontSize: 13, color: Colors.primaryDeep },
  tabular: { fontVariant: ['tabular-nums'] },
});
