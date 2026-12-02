/**
 * "Geldi" penceresi: hasta gelince sağlık (anamnez) teyidi.
 *  - Form hiç yok → ilk geliş adımları (formu ver, yanıtları işle, imzalı formu yükle)
 *  - Form süresi dolmuş → yeniden imza / değişiklik
 *  - Form geçerli → tek soru: "Son gelişinizden beri … değişiklik oldu mu?"
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { BottomSheet } from '@/components/bottom-sheet';
import { Chip } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import type { Appointment } from '@/features/appointments/types';
import {
  agoLabel,
  formState,
  healthRepository,
  type CheckSource,
  type HealthSummary,
} from '@/features/patients/health';
import { useClinicSession } from '@/features/session/session-context';
import { fromDateKey } from '@/lib/dates';

import { setFlow } from './flow';

const CHANGE_KINDS = ['Yeni ilaç', 'Yeni hastalık / teşhis', 'Yeni alerji', 'Ameliyat', 'Gebelik'];

const FIRST_STEPS = [
  '1. Formu hastaya verin',
  '2. Yanıtları sisteme işleyin',
  '3. İmzalı formu yükleyin',
] as const;

const longDate = (key: string) =>
  fromDateKey(key).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

function registeredInfo(s: HealthSummary) {
  const parts = [s.allergies.length ? `Alerji: ${s.allergies.join(', ')}` : 'Alerji yok'];
  if (s.conditions.length) parts.push(s.conditions.join(', '));
  return parts.join(' · ');
}

export function ArrivalHealthSheet({
  appointment,
  onClose,
  onDone,
}: {
  appointment: Appointment;
  onClose: () => void;
  onDone: () => void;
}) {
  const router = useRouter();
  const { clinic } = useClinicSession();
  const patientId = appointment.patientId!;
  const [summary, setSummary] = useState<HealthSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticked, setTicked] = useState<boolean[]>([false, false, false]);
  const [changing, setChanging] = useState(false);
  const [kinds, setKinds] = useState<string[]>([]);
  const [detail, setDetail] = useState('');

  useEffect(() => {
    let active = true;
    healthRepository
      .summary(patientId)
      .then((s) => active && setSummary(s))
      .catch((e) => {
        if (active) setLoadError(e instanceof Error ? e.message : 'Sağlık bilgisi yüklenemedi.');
      });
    return () => {
      active = false;
    };
  }, [patientId]);

  const state = summary ? formState(summary.lastFormAt, clinic.anamnez.validMonths) : null;
  const source: CheckSource = state === 'yenileme' ? 'yenileme' : 'geldi';

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'İşlem tamamlanamadı.');
      setBusy(false);
    }
  };

  const toWaiting = () => setFlow(appointment.id, 'bekleme');

  // Pencere açıkken başka sayfaya geçilirse üstte kalır; önce kapatılır.
  const openPatient = (params: Record<string, string>, close = true) => {
    if (close) onClose();
    router.push({ pathname: '/hastalar/[id]', params: { id: patientId, ...params } });
  };

  const noChange = () =>
    run(async () => {
      await healthRepository.record({
        patientId,
        appointmentId: appointment.id,
        changed: false,
        source,
      });
      await toWaiting();
    });

  const saveChange = () =>
    run(async () => {
      const note = [kinds.join(', '), detail.trim()].filter(Boolean).join(' · ');
      await healthRepository.record({
        patientId,
        appointmentId: appointment.id,
        changed: true,
        source,
        note: note || undefined,
      });
      await toWaiting();
      openPatient({ saglik: 'duzenle' }, false);
    });

  const allTicked = ticked.every(Boolean);

  return (
    <BottomSheet title={`${appointment.patientName} geldi`} onClose={onClose}>
      {!summary && !loadError ? <ActivityIndicator color={Colors.primary} /> : null}
      {loadError ? <Text style={styles.error}>{loadError}</Text> : null}

      {summary?.pendingApproval ? (
        <View style={[styles.note, { backgroundColor: Colors.warningSoft }]}>
          <Ionicons name="time-outline" size={15} color={Colors.warning} />
          <Text style={[styles.noteText, { color: Colors.warning }]}>
            Hekim onayı bekleyen sağlık bilgisi var.
          </Text>
        </View>
      ) : null}

      {summary && state === 'yok' ? (
        <>
          <View style={[styles.box, { backgroundColor: Colors.dangerSoft }]}>
            <Text style={[styles.boxTitle, { color: Colors.danger }]}>İlk geliş · anamnez yok</Text>
            <Text style={styles.boxText}>
              Hasta koltuğa alınmadan önce sağlık formunu doldurmalı.
            </Text>
          </View>
          {FIRST_STEPS.map((label, i) => (
            <View key={label} style={styles.step}>
              <Pressable
                onPress={() => setTicked((t) => t.map((v, j) => (j === i ? !v : v)))}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: ticked[i] }}
                accessibilityLabel={label}
                style={styles.stepTick}>
                <Ionicons
                  name={ticked[i] ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={ticked[i] ? Colors.success : Colors.textMuted}
                />
                <Text style={[styles.stepText, ticked[i] && styles.stepDone]}>{label}</Text>
              </Pressable>
              {i === 1 ? (
                <SmallButton
                  label="Sağlık bilgileri"
                  onPress={() => openPatient({ saglik: 'duzenle' })}
                />
              ) : i === 2 ? (
                <SmallButton
                  label="Belge yükle"
                  onPress={() => openPatient({ belge: 'anamnez' })}
                />
              ) : null}
            </View>
          ))}
          <BigButton
            label={allTicked ? 'Bekleme salonuna al' : 'Sonra tamamla · bekleme salonuna al'}
            primary
            disabled={busy}
            onPress={() => run(toWaiting)}
          />
        </>
      ) : null}

      {summary && state === 'yenileme' && !changing ? (
        <>
          <View style={[styles.box, { backgroundColor: Colors.warningSoft }]}>
            <Text style={[styles.boxTitle, { color: Colors.warning }]}>
              {clinic.anamnez.validMonths === 6 ? '6 aylık' : 'Yıllık'} yenileme zamanı
            </Text>
            <Text style={styles.boxText}>
              Son yazılı form {agoLabel(summary.lastFormAt!)} ({longDate(summary.lastFormAt!)})
            </Text>
          </View>
          <View style={styles.greyBox}>
            <Text style={styles.greyLabel}>Kayıtlı bilgiler (hastaya okuyun)</Text>
            <Text style={styles.boxText}>{registeredInfo(summary)}</Text>
          </View>
          <BigButton
            label="Yeniden imzaladı · değişiklik yok"
            primary
            disabled={busy}
            onPress={noChange}
          />
          <BigButton label="Değişiklik var" disabled={busy} onPress={() => setChanging(true)} />
          <Text style={styles.hint}>
            İmzalı formun fotoğrafını “Belgeler”e yükleyin; son form tarihi yüklenince güncellenir.
          </Text>
        </>
      ) : null}

      {summary && state === 'guncel' && !changing ? (
        <>
          <Text style={styles.question}>
            “Son gelişinizden beri sağlığınızda ya da kullandığınız ilaçlarda bir değişiklik oldu
            mu?”
          </Text>
          <View style={styles.greyBox}>
            <Text style={styles.greyLabel}>Kayıtlı bilgiler</Text>
            <Text style={styles.boxText}>{registeredInfo(summary)}</Text>
            <Text style={styles.hint}>
              Son yazılı form {longDate(summary.lastFormAt!)} (geçerli)
            </Text>
          </View>
          {summary.checkedToday ? (
            <View style={styles.note}>
              <Ionicons name="checkmark-circle" size={15} color={Colors.success} />
              <Text style={[styles.noteText, { color: Colors.success }]}>
                Bugün zaten teyit edildi
                {summary.lastCheck?.byName ? ` · ${summary.lastCheck.byName}` : ''}
              </Text>
            </View>
          ) : null}
          <BigButton label="✓ Değişiklik yok" primary disabled={busy} onPress={noChange} />
          <BigButton label="Değişiklik var" disabled={busy} onPress={() => setChanging(true)} />
        </>
      ) : null}

      {summary && changing && state !== 'yok' ? (
        <>
          <Text style={styles.greyLabel}>Ne değişti?</Text>
          <View style={styles.chips}>
            {CHANGE_KINDS.map((k) => (
              <Chip
                key={k}
                label={k}
                selected={kinds.includes(k)}
                onPress={() =>
                  setKinds((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]))
                }
              />
            ))}
          </View>
          <TextInput
            value={detail}
            onChangeText={setDetail}
            placeholder="Ayrıntı (ilaç adı, teşhis, tarih…)"
            placeholderTextColor={Colors.textMuted}
            accessibilityLabel="Değişiklik ayrıntısı"
            multiline
            style={styles.input}
          />
          <BigButton
            label="Kaydet ve sağlık bilgilerini güncelle"
            primary
            disabled={busy || (kinds.length === 0 && !detail.trim())}
            onPress={saveChange}
          />
          <Text style={styles.hint}>Sağlık bilgileri güncellenince hekim onayına düşer.</Text>
          <Pressable
            onPress={() => setChanging(false)}
            disabled={busy}
            accessibilityRole="button"
            style={styles.textBtn}>
            <Text style={styles.textBtnLabel}>‹ Geri</Text>
          </Pressable>
        </>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {busy ? <ActivityIndicator color={Colors.primary} /> : null}

      <Pressable
        onPress={() => run(toWaiting)}
        disabled={busy}
        accessibilityRole="button"
        style={styles.textBtn}>
        <Text style={styles.skip}>Sormadan devam et</Text>
      </Pressable>
    </BottomSheet>
  );
}

function BigButton({
  label,
  onPress,
  primary,
  disabled,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed, hovered }) => [
        styles.big,
        primary && styles.bigPrimary,
        (pressed || hovered) && { opacity: 0.88 },
        disabled && { opacity: 0.5 },
      ]}>
      <Text style={[styles.bigText, primary && { color: '#FFFFFF' }]}>{label}</Text>
    </Pressable>
  );
}

function SmallButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed, hovered }) => [styles.small, (pressed || hovered) && { opacity: 0.85 }]}>
      <Text style={styles.smallText}>{label} ›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: Radius.md, padding: Spacing.md, gap: 4 },
  boxTitle: { fontSize: 15, fontFamily: Fonts.bodySemi },
  boxText: { fontSize: 14, color: Colors.text },
  greyBox: {
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 4,
    backgroundColor: Colors.background,
  },
  greyLabel: { fontSize: 12, fontFamily: Fonts.bodySemi, color: Colors.textSecondary },
  question: {
    fontSize: 20,
    lineHeight: 27,
    fontFamily: Fonts.headingSemi,
    color: Colors.text,
    marginVertical: Spacing.xs,
  },
  note: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: Radius.sm, padding: 6 },
  noteText: { flex: 1, fontSize: 13, fontFamily: Fonts.bodyMedium },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 44,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  stepTick: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44 },
  stepText: { flex: 1, fontSize: 15, color: Colors.text },
  stepDone: { color: Colors.textSecondary, textDecorationLine: 'line-through' },
  small: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: Colors.primarySoft,
  },
  smallText: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.primaryDeep },
  big: {
    minHeight: 52,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: '#D6DDDA',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.xs,
  },
  bigPrimary: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  bigText: { fontSize: 16, fontFamily: Fonts.bodySemi, color: Colors.text, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    minHeight: 72,
    fontSize: 15,
    color: Colors.text,
    textAlignVertical: 'top',
  },
  hint: { fontSize: 12, color: Colors.textSecondary },
  error: { fontSize: 13, color: Colors.danger },
  textBtn: { alignSelf: 'center', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md },
  textBtnLabel: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.primary },
  skip: { fontSize: 13, color: Colors.textSecondary, textDecorationLine: 'underline' },
});
