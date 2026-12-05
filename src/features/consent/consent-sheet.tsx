/**
 * Hasta koltuğa alınırken (ya da hekim çağırırken) imzalı tedavi onamı yoksa çıkan uyarı.
 * Engellemez: "onam alınsın" (hasta bekler, resepsiyon/asistan uyarılır) ya da gerekçeyle devam.
 * Her iki karar da kayda geçer; form yüklenene kadar Onay ve Hatırlatmalar'da kalır.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BottomSheet } from '@/components/bottom-sheet';
import { Button } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';

import {
  recordConsentOverride,
  treatmentLabel,
  type ConsentReason,
  type ConsentTreatment,
} from './consent';

const REASONS: { key: Exclude<ConsentReason, 'bekle'>; label: string }[] = [
  { key: 'sonra', label: 'Onam alındı, form sonra yüklenecek' },
  { key: 'acil', label: 'Acil durum' },
];

export function ConsentSheet({
  appointmentId,
  patientName,
  missing,
  isDoctor,
  proceedLabel,
  onClose,
  onRequested,
  onProceed,
}: {
  appointmentId: string;
  patientName: string;
  missing: ConsentTreatment[];
  isDoctor: boolean;
  /** Devam düğmesi: "Koltuğa al" / "Çağır" */
  proceedLabel: string;
  onClose: () => void;
  /** "Onam alınsın" kaydedildi */
  onRequested: () => void;
  /** Gerekçe kaydedildi; asıl iş (koltuğa alma / çağırma) yapılsın */
  onProceed: () => void;
}) {
  const [reason, setReason] = useState<Exclude<ConsentReason, 'bekle'>>('sonra');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = missing.map((m) => m.id);

  const save = async (r: ConsentReason, then: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await recordConsentOverride(appointmentId, r, ids);
      then();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kaydedilemedi.');
      setBusy(false);
    }
  };

  return (
    <BottomSheet title="İmzalı tedavi onamı yok" onClose={onClose}>
      <View style={styles.body}>
        <View style={styles.head}>
          <View style={styles.icon}>
            <Ionicons name="warning-outline" size={22} color={Colors.warning} />
          </View>
          <Text style={styles.text}>
            {patientName} ·{' '}
            <Text style={styles.bold}>{missing.map(treatmentLabel).join(', ')}</Text> için yüklenmiş
            onam formu bulunmuyor.
          </Text>
        </View>

        <Button
          label={isDoctor ? 'Asistana bildir, onam alınsın' : 'Önce onam alınsın'}
          icon="paper-plane-outline"
          onPress={() => save('bekle', onRequested)}
          disabled={busy}
        />

        <View style={{ gap: Spacing.sm }}>
          <Text style={styles.label}>Yine de devam etmek için gerekçe seçin</Text>
          {REASONS.map((r) => {
            const on = reason === r.key;
            return (
              <Pressable
                key={r.key}
                onPress={() => setReason(r.key)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={[styles.reason, on && styles.reasonOn]}>
                <Ionicons
                  name={on ? 'radio-button-on' : 'radio-button-off'}
                  size={22}
                  color={on ? Colors.primary : Colors.textMuted}
                />
                <Text style={styles.reasonText}>{r.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.actions}>
          <Button label="Vazgeç" variant="secondary" onPress={onClose} disabled={busy} />
          <Button
            label={proceedLabel}
            icon="arrow-forward"
            variant="secondary"
            onPress={() => save(reason, onProceed)}
            disabled={busy}
          />
        </View>
        <Text style={styles.foot}>
          Seçilen gerekçe kayda geçer. Form yüklenene kadar Onay ve Hatırlatmalar&apos;da kalır.
        </Text>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: Spacing.lg, paddingBottom: Spacing.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: Colors.warningSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, fontSize: 15, lineHeight: 21, color: Colors.text },
  bold: { fontFamily: Fonts.bodySemi },
  label: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.textSecondary },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 48,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  reasonOn: { borderColor: Colors.primary, backgroundColor: Colors.primarySoft },
  reasonText: { flex: 1, fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  error: { fontSize: 13, color: Colors.danger },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: Spacing.sm },
  foot: { fontSize: 12, color: Colors.textMuted, textAlign: 'center', lineHeight: 17 },
});
