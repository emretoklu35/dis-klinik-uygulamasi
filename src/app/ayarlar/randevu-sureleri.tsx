/**
 * Randevu süreleri: randevu türüne ve işleme göre varsayılan süre.
 * Randevu formunda tür ya da işlem seçilince süre buradan gelir. Yalnızca sahip ve yönetici değiştirir.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Card, Divider, Screen } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { visitTypeColors, visitTypeLabels, VISIT_TYPE_ORDER } from '@/features/appointments/clinic';
import { durationRepository, type Durations } from '@/features/appointments/durations';
import { useClinicSession, useSession } from '@/features/session/session-context';

const MIN = 10;
const MAX = 240;
const STEP = 5;
const clamp = (m: number) => Math.min(MAX, Math.max(MIN, m));

function Stepper({
  value,
  label,
  disabled,
  onChange,
}: {
  value: number;
  label: string;
  disabled: boolean;
  onChange: (m: number) => void;
}) {
  const btn = (delta: number, icon: 'remove' | 'add') => (
    <Pressable
      onPress={() => onChange(clamp(value + delta))}
      disabled={disabled || (delta < 0 ? value <= MIN : value >= MAX)}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${delta < 0 ? 'azalt' : 'artır'}`}
      hitSlop={6}
      style={({ pressed }) => [
        styles.stepBtn,
        (disabled || (delta < 0 ? value <= MIN : value >= MAX)) && { opacity: 0.4 },
        pressed && { opacity: 0.7 },
      ]}>
      <Ionicons name={icon} size={18} color={Colors.text} />
    </Pressable>
  );
  return (
    <View style={styles.stepper}>
      {btn(-STEP, 'remove')}
      <Text style={styles.stepValue} accessibilityLabel={`${label}: ${value} dakika`}>
        {value} dk
      </Text>
      {btn(STEP, 'add')}
    </View>
  );
}

export default function DurationSettingsScreen() {
  const { clinic, can } = useClinicSession();
  const { reload } = useSession();
  const canEdit = can('klinik.yonet');
  const [value, setValue] = useState<Durations>(() => ({
    byType: { ...clinic.durations.byType },
    procedures: clinic.durations.procedures.map((p) => ({ ...p })),
  }));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const update = (fn: (d: Durations) => Durations) => {
    setValue(fn);
    setMsg(null);
  };
  const setProcedure = (i: number, patch: Partial<{ name: string; min: number }>) =>
    update((d) => ({
      ...d,
      procedures: d.procedures.map((p, j) => (j === i ? { ...p, ...patch } : p)),
    }));

  const save = async () => {
    const names = value.procedures.map((p) => p.name.trim().toLocaleLowerCase('tr-TR'));
    if (names.some((n) => !n)) {
      setMsg({ ok: false, text: 'İşlem adı boş bırakılamaz; gerekmiyorsa satırı silin.' });
      return;
    }
    const dup = names.find((n, i) => names.indexOf(n) !== i);
    if (dup) {
      setMsg({ ok: false, text: 'Aynı işlem listede iki kez var.' });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await durationRepository.save(clinic.id, value);
      setMsg({ ok: true, text: 'Kaydedildi. Yeni randevularda bu süreler önerilir.' });
      reload();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Kaydedilemedi.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen inStack>
      <Card title="Randevu türüne göre">
        <Text style={styles.hint}>
          Resepsiyon randevu verirken türü seçince süre kendiliğinden gelir; gerekirse elle
          değiştirilebilir.
        </Text>
        {VISIT_TYPE_ORDER.map((t, i) => (
          <View key={t}>
            {i > 0 ? <Divider /> : null}
            <View style={styles.row}>
              <View style={[styles.dot, { backgroundColor: visitTypeColors[t] }]} />
              <Text style={[styles.label, { flex: 1 }]}>{visitTypeLabels[t]}</Text>
              <Stepper
                value={value.byType[t]}
                label={visitTypeLabels[t]}
                disabled={!canEdit}
                onChange={(m) => update((d) => ({ ...d, byType: { ...d.byType, [t]: m } }))}
              />
            </View>
          </View>
        ))}
      </Card>

      <Card title="İşleme göre">
        <Text style={styles.hint}>
          Hekim randevuya işlem yazınca (ör. Kanal tedavisi) bu süre gelir. Liste, randevu
          formundaki işlem önerileri olarak da görünür.
        </Text>
        {value.procedures.map((p, i) => (
          <View key={i}>
            {i > 0 ? <Divider /> : null}
            <View style={styles.row}>
              <TextInput
                value={p.name}
                onChangeText={(t) => setProcedure(i, { name: t })}
                editable={canEdit}
                maxLength={80}
                placeholder="İşlem adı"
                placeholderTextColor={Colors.textMuted}
                accessibilityLabel={`İşlem ${i + 1} adı`}
                style={styles.input}
              />
              <Stepper
                value={p.min}
                label={p.name || `İşlem ${i + 1}`}
                disabled={!canEdit}
                onChange={(m) => setProcedure(i, { min: m })}
              />
              {canEdit ? (
                <Pressable
                  onPress={() =>
                    update((d) => ({ ...d, procedures: d.procedures.filter((_, j) => j !== i) }))
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`${p.name || 'İşlem'} satırını sil`}
                  hitSlop={8}
                  style={styles.remove}>
                  <Ionicons name="close" size={18} color={Colors.textSecondary} />
                </Pressable>
              ) : null}
            </View>
          </View>
        ))}
        {canEdit && value.procedures.length < 40 ? (
          <View style={styles.actionsLeft}>
            <Button
              label="İşlem ekle"
              icon="add"
              variant="secondary"
              onPress={() =>
                update((d) => ({ ...d, procedures: [...d.procedures, { name: '', min: 30 }] }))
              }
            />
          </View>
        ) : null}
      </Card>

      <Card>
        {msg ? (
          <Text style={[styles.msg, { color: msg.ok ? Colors.success : Colors.danger }]}>
            {msg.text}
          </Text>
        ) : null}
        {canEdit ? (
          <View style={styles.actions}>
            <Button
              label={busy ? 'Kaydediliyor…' : 'Kaydet'}
              icon="checkmark"
              onPress={save}
              disabled={busy}
            />
          </View>
        ) : (
          <Text style={styles.hint}>Yalnızca sahip ve yönetici değiştirir.</Text>
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 13, color: Colors.textSecondary, lineHeight: 19 },
  label: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  msg: { fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
  },
  stepValue: {
    minWidth: 58,
    textAlign: 'center',
    fontSize: 15,
    fontFamily: Fonts.bodySemi,
    color: Colors.text,
    fontVariant: ['tabular-nums'],
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    fontSize: 15,
    color: Colors.text,
    backgroundColor: Colors.surface,
  },
  remove: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
  actionsLeft: { flexDirection: 'row' },
});
