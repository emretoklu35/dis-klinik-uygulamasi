/**
 * Onam kuralları: hangi işlem türleri imzalı tedavi onamı ister.
 * Onam, uygulanan tedavi planı boyunca geçerlidir. Yalnızca klinik sahibi ve yönetici değiştirir.
 */

import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { Button, Card, Chip, Screen } from '@/components/ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { CONSENT_KIND_OPTIONS, saveConsentSettings } from '@/features/consent/consent';
import { useClinicSession, useSession } from '@/features/session/session-context';

export default function ConsentSettingsScreen() {
  const { clinic, roles } = useClinicSession();
  const { reload } = useSession();
  const canEdit = roles.includes('sahip') || roles.includes('yonetici');

  const [check, setCheck] = useState(clinic.consent.check);
  const [kinds, setKinds] = useState<string[]>(() => [...clinic.consent.kinds]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const toggleKind = (kind: string) => {
    setKinds((list) => (list.includes(kind) ? list.filter((k) => k !== kind) : [...list, kind]));
    setMsg(null);
  };

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await saveConsentSettings(clinic.id, check, kinds);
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
      <Card title="Tedavi onamı kontrolü">
        <View style={styles.switchRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.label}>İmzalı onamı takip et</Text>
            <Text style={styles.hint}>
              Onamı eksik hastalar Onay ve Hatırlatmalar&apos;da listelenir; hasta koltuğa alınırken
              onam yoksa uyarı çıkar. İş engellenmez: gerekçeyle devam edilebilir.
            </Text>
          </View>
          <Switch
            value={check}
            onValueChange={(v) => {
              setCheck(v);
              setMsg(null);
            }}
            disabled={!canEdit}
            accessibilityLabel="İmzalı onamı takip et"
            trackColor={{ true: Colors.primary, false: Colors.border }}
            thumbColor="#FFFFFF"
          />
        </View>
      </Card>

      <Card title="Hangi işlemler onam ister?">
        <Text style={styles.hint}>
          Seçilen türdeki plan işlemleri için imzalı tedavi onamı aranır.
        </Text>
        <View style={styles.chips}>
          {CONSENT_KIND_OPTIONS.map((o) => (
            <Chip
              key={o.kind}
              label={o.label}
              selected={kinds.includes(o.kind)}
              disabled={!canEdit || !check}
              onPress={() => toggleKind(o.kind)}
            />
          ))}
        </View>
      </Card>

      <Card title="Onam ne kadar geçerli?">
        <Text style={styles.label}>Tedavi planı boyunca</Text>
        <Text style={styles.hint}>
          Onam, yüklenirken seçilen plan işlemleri için geçerlidir. Yeni plan açılınca yeniden
          alınır. Form geçersiz sayılırsa onam da kalkar.
        </Text>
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
