/**
 * Hasta kartı > Genel Bakış: KVKK onamı, iletişim izinleri, kontrol süresi, kaynak ve
 * anlaşmalı kurum.
 * Düzenleme yalnızca hasta.temel.yaz yetkisiyle; diğer roller salt okur.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, Switch, Text, TextInput, View, type ViewStyle } from 'react-native';

import { Badge, Card, Chip, Divider } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { PatientInstitutionSection } from '@/features/pricing/patient-institution';
import { useClinicSession } from '@/features/session/session-context';

import { patientRepository } from './repository';
import type { Patient, PatientPrefs } from './types';
import { formatDate } from './utils';

const RECALL_OPTIONS = [
  { value: 3, label: '3 ay' },
  { value: 6, label: '6 ay' },
  { value: 12, label: '12 ay' },
  { value: 0, label: 'Kapalı' },
];

function ToggleRow({
  icon,
  label,
  value,
  disabled,
  onChange,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <Ionicons name={icon} size={18} color={Colors.textMuted} />
      <Text style={styles.rowLabel}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={label}
        trackColor={{ false: Colors.border, true: Colors.primary }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

export function PrefsCard({
  patient,
  onSaved,
  style,
}: {
  patient: Patient;
  onSaved: () => void;
  style?: ViewStyle;
}) {
  const { can } = useClinicSession();
  const canEdit = can('hasta.temel.yaz');
  const [prefs, setPrefs] = useState<PatientPrefs>(patient.prefs);
  const [referral, setReferral] = useState(patient.prefs.referralSource ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (change: Partial<PatientPrefs>) => {
    const previous = prefs;
    setPrefs({ ...prefs, ...change });
    setSaving(true);
    setError(null);
    try {
      await patientRepository.updateContactPrefs(patient.id, change);
      onSaved();
    } catch (e) {
      setPrefs(previous);
      setError(e instanceof Error ? e.message : 'Kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  };

  const saveReferral = () => {
    const next = referral.trim();
    if (next === (prefs.referralSource ?? '')) return;
    save({ referralSource: next || undefined });
  };

  const disabled = !canEdit || saving;

  return (
    <Card title="Formlar ve izinler" style={style}>
      {/* KVKK */}
      <View style={styles.block}>
        <View style={styles.row}>
          <Ionicons name="document-text-outline" size={18} color={Colors.textMuted} />
          <Text style={styles.rowLabel}>KVKK onamı</Text>
          {prefs.kvkkSignedAt ? (
            <Badge label={`İmzalı · ${formatDate(prefs.kvkkSignedAt)}`} tone="success" />
          ) : (
            <Badge label="İmzalanmadı" tone="warning" />
          )}
        </View>
        {!prefs.kvkkSignedAt && can('kvkk.takip') ? (
          <Text style={styles.kvkkHint}>
            Hastaya formu imzalatıp “Belgeler” kartından KVKK formu olarak yükleyin; onam
            kendiliğinden işaretlenir.
          </Text>
        ) : null}
      </View>

      <Divider />
      <Text style={styles.section}>İletişim izni</Text>
      <ToggleRow
        icon="chatbox-ellipses-outline"
        label="SMS"
        value={prefs.smsOk}
        disabled={disabled}
        onChange={(v) => save({ smsOk: v })}
      />
      <ToggleRow
        icon="logo-whatsapp"
        label="WhatsApp"
        value={prefs.whatsappOk}
        disabled={disabled}
        onChange={(v) => save({ whatsappOk: v })}
      />
      <ToggleRow
        icon="call-outline"
        label="Arama"
        value={prefs.callOk}
        disabled={disabled}
        onChange={(v) => save({ callOk: v })}
      />

      <Divider />
      <Text style={styles.section}>Kontrol süresi</Text>
      <View style={styles.chips}>
        {RECALL_OPTIONS.map((o) => (
          <Chip
            key={o.value}
            label={o.label}
            selected={prefs.recallMonths === o.value}
            onPress={() => {
              if (!disabled && prefs.recallMonths !== o.value) save({ recallMonths: o.value });
            }}
          />
        ))}
      </View>
      <Text style={styles.hint}>
        {prefs.recallMonths > 0
          ? `Son ziyaretten ${prefs.recallMonths} ay sonra kontrol listesine düşer.`
          : 'Kontrol çağrısı yapılmaz.'}
      </Text>

      <Divider />
      <Text style={styles.section}>Nereden geldi</Text>
      {canEdit ? (
        <TextInput
          value={referral}
          onChangeText={setReferral}
          onBlur={saveReferral}
          onSubmitEditing={saveReferral}
          returnKeyType="done"
          placeholder="Ör. Instagram, tavsiye, Google"
          placeholderTextColor={Colors.textMuted}
          style={styles.input}
          accessibilityLabel="Nereden geldi"
          maxLength={80}
        />
      ) : (
        <Text style={prefs.referralSource ? styles.value : styles.hint}>
          {prefs.referralSource || 'Belirtilmemiş'}
        </Text>
      )}

      <Divider />
      <PatientInstitutionSection patient={patient} onSaved={onSaved} />

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!canEdit ? <Text style={styles.hint}>Bu bilgileri düzenleme yetkiniz yok.</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  kvkkHint: { fontSize: 13, color: Colors.textSecondary, lineHeight: 18 },
  block: { gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44 },
  rowLabel: { flex: 1, fontSize: 14, color: Colors.text },
  section: {
    fontSize: 12,
    fontFamily: Fonts.bodySemi,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  hint: { fontSize: 12, color: Colors.textMuted },
  value: { fontSize: 14, color: Colors.text },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    fontSize: 15,
    color: Colors.text,
    backgroundColor: Colors.surface,
  },
  error: { fontSize: 13, color: Colors.danger },
});
