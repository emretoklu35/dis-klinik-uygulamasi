/**
 * Form yazdır: hasta adı basılı boş formu (KVKK, anamnez, tedavi onamı) yazdırma penceresinde açar.
 * Hasta elle doldurup imzalar; form sonra "Belge yükle" ile kaydedilir.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { BottomSheet } from '@/components/bottom-sheet';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { fetchConsentCandidates } from '@/features/consent/consent';
import { useClinicSession } from '@/features/session/session-context';

import { BLANK_FORMS, buildBlankFormHtml, type BlankFormKind } from './blank-forms';
import { printProforma } from './proforma';

const ICONS: Record<BlankFormKind, React.ComponentProps<typeof Ionicons>['name']> = {
  kvkk: 'shield-checkmark-outline',
  anamnez: 'medkit-outline',
  tedavi_onam: 'document-text-outline',
};

export function PrintFormSheet({
  patientId,
  patientName,
  patientInfo,
  onClose,
}: {
  patientId: string;
  patientName: string;
  patientInfo?: { birthDate?: string; phone?: string };
  onClose: () => void;
}) {
  const { clinic } = useClinicSession();
  const [busy, setBusy] = useState<BlankFormKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  const print = async (kind: BlankFormKind) => {
    setBusy(kind);
    setError(null);
    try {
      const treatments =
        kind === 'tedavi_onam'
          ? (await fetchConsentCandidates(patientId))
              .filter((t) => !t.covered)
              .map((t) => ({
                procedure: t.procedure,
                tooth: t.tooth,
              }))
          : undefined;
      await printProforma(
        buildBlankFormHtml(kind, {
          clinic: {
            name: clinic.name,
            address: clinic.address,
            phone: clinic.phone,
            email: clinic.email,
          },
          patient: { name: patientName, ...patientInfo },
          treatments,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Form yazdırılamadı.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <BottomSheet title={`Form yazdır · ${patientName}`} onClose={onClose}>
      <View style={styles.body}>
        <Text style={styles.hint}>
          Hasta adı ve klinik bilgisi basılı boş form açılır. Hasta doldurup imzaladıktan sonra
          &quot;Belge yükle&quot; ile fotoğrafını ya da taramasını ekleyin.
        </Text>
        {BLANK_FORMS.map((f) => (
          <Pressable
            key={f.kind}
            onPress={() => print(f.kind)}
            disabled={!!busy}
            accessibilityRole="button"
            accessibilityLabel={`${f.label} yazdır`}
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
            <View style={styles.icon}>
              <Ionicons name={ICONS[f.kind]} size={20} color={Colors.primary} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.label}>{f.label}</Text>
              <Text style={styles.hint}>{f.hint}</Text>
            </View>
            {busy === f.kind ? (
              <ActivityIndicator color={Colors.primary} />
            ) : (
              <Ionicons name="print-outline" size={20} color={Colors.textMuted} />
            )}
          </Pressable>
        ))}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: Spacing.md, paddingBottom: Spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primarySoft,
  },
  label: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  hint: { fontSize: 12, color: Colors.textMuted, lineHeight: 17 },
  error: { fontSize: 13, color: Colors.danger },
});
