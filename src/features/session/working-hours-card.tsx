/**
 * Kliniğin açık olduğu günler ve açılış/kapanış saati (Ayarlar › Klinik Bilgileri).
 * Takvim, hekim çalışma planı, izin günü hesabı ve görev tekrarları bu bilgiyi okur.
 * Kapanan güne ya da yeni saatlerin dışına düşen ileri tarihli randevu varsa kaydetmeden
 * önce sayısı gösterilir ve ikinci kez onay istenir (randevular silinmez, yerinde kalır).
 */

import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BottomSheet, SheetOption } from '@/components/bottom-sheet';
import { Button, Card, Chip } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useClinicSession, useSession } from '@/features/session/session-context';
import { unwrap } from '@/lib/db-errors';
import { isoWeekday, minutesToTime, toClinicLocal, timeToMinutes } from '@/lib/dates';
import { supabase } from '@/lib/supabase';

const DAYS = [
  { d: 1, short: 'Pzt', name: 'Pazartesi' },
  { d: 2, short: 'Sal', name: 'Salı' },
  { d: 3, short: 'Çar', name: 'Çarşamba' },
  { d: 4, short: 'Per', name: 'Perşembe' },
  { d: 5, short: 'Cum', name: 'Cuma' },
  { d: 6, short: 'Cmt', name: 'Cumartesi' },
  { d: 7, short: 'Paz', name: 'Pazar' },
];

/** 06:00 – 23:30 arası yarım saatlik seçenekler */
const TIME_OPTIONS = Array.from({ length: 36 }, (_, i) => 6 * 60 + i * 30);

type Edge = 'open' | 'close';

export function WorkingHoursCard() {
  const { clinic, can } = useClinicSession();
  const { reload } = useSession();
  const canEdit = can('klinik.yonet');

  const [days, setDays] = useState<number[]>(() => [...clinic.workingDays]);
  const [openMin, setOpenMin] = useState(clinic.openMin);
  const [closeMin, setCloseMin] = useState(clinic.closeMin);
  const [picker, setPicker] = useState<Edge | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  /** Etkilenen randevu sayısı gösterildi; ikinci "Kaydet" onay sayılır */
  const [confirmCount, setConfirmCount] = useState<number | null>(null);

  const changed =
    days.slice().sort().join(',') !== clinic.workingDays.join(',') ||
    openMin !== clinic.openMin ||
    closeMin !== clinic.closeMin;

  const touch = () => {
    setMsg(null);
    setConfirmCount(null);
  };

  const toggleDay = (d: number) => {
    setDays((s) => (s.includes(d) ? s.filter((x) => x !== d) : [...s, d].sort()));
    touch();
  };

  const choose = (m: number) => {
    if (picker === 'open') setOpenMin(m);
    if (picker === 'close') setCloseMin(m);
    setPicker(null);
    touch();
  };

  /** Yeni plana göre kapalı güne ya da saat dışına düşen ileri tarihli randevular */
  const countAffected = async () => {
    const rows = unwrap(
      await supabase
        .from('appointments')
        .select('starts_at, ends_at')
        .eq('clinic_id', clinic.id)
        .neq('status', 'iptal')
        .gte('starts_at', new Date().toISOString()),
      'Randevular kontrol edilemedi.',
    );
    return rows.filter((r) => {
      const start = toClinicLocal(r.starts_at);
      const end = toClinicLocal(r.ends_at);
      const [key, sTime] = start.split('T');
      const [endKey, eTime] = end.split('T');
      if (!days.includes(isoWeekday(key))) return true;
      if (timeToMinutes(sTime) < openMin) return true;
      return endKey !== key || timeToMinutes(eTime) > closeMin;
    }).length;
  };

  const save = async () => {
    if (days.length === 0) {
      setMsg({ ok: false, text: 'En az bir gün açık olmalı.' });
      return;
    }
    if (closeMin <= openMin) {
      setMsg({ ok: false, text: 'Kapanış saati açılıştan sonra olmalı.' });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      if (confirmCount === null) {
        const n = await countAffected();
        if (n > 0) {
          setConfirmCount(n);
          return;
        }
      }
      unwrap(
        await supabase
          .from('clinics')
          .update({
            working_days: days,
            open_time: minutesToTime(openMin),
            close_time: minutesToTime(closeMin),
          })
          .eq('id', clinic.id)
          .select('id')
          .single(),
        'Çalışma saatleri kaydedilemedi.',
      );
      setConfirmCount(null);
      setMsg({ ok: true, text: 'Kaydedildi. Takvim ve hekim planları yeni saatlere göre açılır.' });
      reload();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Kaydedilemedi.' });
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setDays([...clinic.workingDays]);
    setOpenMin(clinic.openMin);
    setCloseMin(clinic.closeMin);
    touch();
  };

  return (
    <Card title="Çalışma günleri ve saatleri">
      <Text style={styles.hint}>
        Kliniğin açık olduğu günler. Takvim, hekim çalışma planı ve izin günü hesabı buna göre
        çalışır; kapalı günde randevu verilmez.
      </Text>

      <View style={styles.days} accessibilityRole="none">
        {DAYS.map(({ d, short, name }) => {
          const on = days.includes(d);
          return (
            <Chip
              key={d}
              label={short}
              selected={on}
              disabled={!canEdit}
              onPress={() => toggleDay(d)}
              accessibilityHint={`${name} ${on ? 'açık, kapatmak için dokunun' : 'kapalı, açmak için dokunun'}`}
            />
          );
        })}
      </View>

      <View style={styles.timesRow}>
        <Text style={styles.label}>Açılış</Text>
        <TimeButton
          value={openMin}
          label="Açılış saati"
          disabled={!canEdit}
          invalid={closeMin <= openMin}
          onPress={() => setPicker('open')}
        />
        <Text style={styles.dash}>–</Text>
        <Text style={styles.label}>Kapanış</Text>
        <TimeButton
          value={closeMin}
          label="Kapanış saati"
          disabled={!canEdit}
          invalid={closeMin <= openMin}
          onPress={() => setPicker('close')}
        />
      </View>

      {confirmCount !== null ? (
        <View style={styles.warn}>
          <Text style={styles.warnText}>
            İleri tarihli {confirmCount} randevu yeni çalışma saatlerinin dışında kalıyor.
            Randevular silinmez, takvimde yerinde kalır; onları ayrıca taşımanız gerekir. Yine de
            kaydetmek için tekrar Kaydet’e basın.
          </Text>
        </View>
      ) : null}

      {msg ? (
        <Text style={{ color: msg.ok ? Colors.success : Colors.danger, fontSize: 13 }}>
          {msg.text}
        </Text>
      ) : null}

      {canEdit ? (
        <View style={styles.actions}>
          {changed ? (
            <Button label="Vazgeç" variant="secondary" onPress={reset} disabled={busy} />
          ) : null}
          <Button
            label={confirmCount !== null ? 'Yine de kaydet' : 'Kaydet'}
            icon="checkmark"
            onPress={save}
            disabled={busy || !changed}
          />
        </View>
      ) : (
        <Text style={styles.hint}>Çalışma günlerini klinik yönetimi değiştirebilir.</Text>
      )}

      {picker ? (
        <BottomSheet
          title={picker === 'open' ? 'Açılış saati' : 'Kapanış saati'}
          onClose={() => setPicker(null)}>
          {TIME_OPTIONS.map((m) => (
            <SheetOption
              key={m}
              label={minutesToTime(m)}
              selected={m === (picker === 'open' ? openMin : closeMin)}
              onPress={() => choose(m)}
            />
          ))}
        </BottomSheet>
      ) : null}
    </Card>
  );
}

function TimeButton({
  value,
  label,
  disabled,
  invalid,
  onPress,
}: {
  value: number;
  label: string;
  disabled: boolean;
  invalid: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${minutesToTime(value)}`}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.time,
        invalid && styles.timeInvalid,
        disabled && styles.timeDisabled,
        pressed && { opacity: 0.7 },
      ]}>
      <Text style={[styles.timeText, disabled && { color: Colors.textSecondary }]}>
        {minutesToTime(value)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 13, color: Colors.textSecondary },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  timesRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm },
  label: { fontSize: 14, color: Colors.textSecondary },
  dash: { fontSize: 16, color: Colors.textSecondary },
  time: {
    minWidth: 76,
    minHeight: 44,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeInvalid: { borderColor: Colors.danger },
  timeDisabled: { backgroundColor: Colors.background },
  timeText: { fontSize: 16, fontWeight: '600', color: Colors.text },
  warn: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.warningSoft,
  },
  warnText: { fontSize: 13, color: Colors.warning },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
});
