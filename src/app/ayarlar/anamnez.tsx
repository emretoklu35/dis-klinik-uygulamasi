/**
 * Anamnez kuralları: yazılı formun geçerlilik süresi, her gelişte sözlü teyit,
 * büyük işlem öncesi hekim teyidi. Yalnızca klinik sahibi ve yönetici değiştirir.
 */

import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { Button, Card, Chip, Divider, Screen } from '@/components/ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { healthRepository } from '@/features/patients/health';
import { useClinicSession, useSession, type ClinicInfo } from '@/features/session/session-context';

type Settings = ClinicInfo['anamnez'];

const MAJOR_KIND_OPTIONS: { kind: string; label: string }[] = [
  { kind: 'implant', label: 'İmplant' },
  { kind: 'cekim', label: 'Çekim' },
  { kind: 'cerrahi', label: 'Cerrahi' },
  { kind: 'kanal', label: 'Kanal tedavisi' },
  { kind: 'protez', label: 'Protez' },
  { kind: 'dis_eti', label: 'Diş eti tedavisi' },
];

function SwitchRow({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled: boolean;
}) {
  return (
    <View style={styles.switchRow}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.hint}>{hint}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={label}
        trackColor={{ true: Colors.primary, false: Colors.border }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

export default function AnamnezSettingsScreen() {
  const { clinic, roles } = useClinicSession();
  // Kaydedince klinik bilgisi yeniden yüklensin; kurallar hemen tüm ekranlara yansısın
  const { reload } = useSession();
  const canEdit = roles.includes('sahip') || roles.includes('yonetici');

  const [value, setValue] = useState<Settings>(() => ({
    ...clinic.anamnez,
    majorKinds: [...clinic.anamnez.majorKinds],
  }));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const set = (patch: Partial<Settings>) => {
    setValue((v) => ({ ...v, ...patch }));
    setMsg(null);
  };

  const toggleKind = (kind: string) =>
    set({
      majorKinds: value.majorKinds.includes(kind)
        ? value.majorKinds.filter((k) => k !== kind)
        : [...value.majorKinds, kind],
    });

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await healthRepository.saveSettings(clinic.id, value);
      setMsg({ ok: true, text: 'Kaydedildi. Değişiklikler tüm ekranlara yansır.' });
      reload();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Kaydedilemedi.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen inStack>
      <Card title="Yazılı anamnez formu">
        <Text style={styles.hint}>
          Hastanın imzaladığı kâğıt form bu süre boyunca geçerli sayılır; süre dolunca hasta
          sayfasında “yenileme zamanı” görünür.
        </Text>
        <Text style={styles.label}>Yazılı form geçerlilik süresi</Text>
        <View style={styles.chips}>
          {([6, 12] as const).map((m) => (
            <Chip
              key={m}
              label={`${m} ay`}
              selected={value.validMonths === m}
              disabled={!canEdit}
              onPress={() => set({ validMonths: m })}
            />
          ))}
        </View>
      </Card>

      <Card title="Teyit kuralları">
        <SwitchRow
          label="Her gelişte sözlü teyit sor"
          hint="Resepsiyon hastayı karşılarken “Sağlığınızda değişiklik var mı?” diye sorar."
          value={value.askEach}
          onChange={(v) => set({ askEach: v })}
          disabled={!canEdit}
        />
        <Divider />
        <SwitchRow
          label="Büyük işlemde hekim teyidi"
          hint="Seansı kapatırken hekim, sağlık bilgisinin bugün teyit edilip edilmediğini görür."
          value={value.majorCheck}
          onChange={(v) => set({ majorCheck: v })}
          disabled={!canEdit}
        />
        <Divider />
        <SwitchRow
          label="Teyit yoksa seans kapatılmasın"
          hint="Büyük işlemde o gün teyit yapılmadıysa “Seansı kapat” düğmesi kilitlenir."
          value={value.block}
          onChange={(v) => set({ block: v })}
          disabled={!canEdit || !value.majorCheck}
        />
      </Card>

      <Card title="Büyük işlem sayılanlar">
        <Text style={styles.hint}>Seçilen tedavilerde hekim teyidi istenir.</Text>
        <View style={styles.chips}>
          {MAJOR_KIND_OPTIONS.map((o) => (
            <Chip
              key={o.kind}
              label={o.label}
              selected={value.majorKinds.includes(o.kind)}
              disabled={!canEdit}
              onPress={() => toggleKind(o.kind)}
            />
          ))}
        </View>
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
  hint: { fontSize: 13, color: Colors.textSecondary },
  label: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  msg: { fontSize: 13 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
});
