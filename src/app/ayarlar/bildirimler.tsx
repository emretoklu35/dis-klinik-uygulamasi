/**
 * Bildirim tercihleri: kişi kendisine düşen bildirim türlerini tek tek açıp kapatır.
 * Yalnızca rolüne göre alabileceği türler listelenir. Değişiklik anında kaydedilir.
 */

import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';

import { Card, Divider, Screen } from '@/components/ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import {
  NOTIFICATION_KIND_INFO,
  receivableKinds,
  saveNotificationMutes,
  useNotificationMutes,
  type NotificationKind,
} from '@/features/notifications/notifications';
import { useClinicSession } from '@/features/session/session-context';

export default function NotificationSettingsScreen() {
  const { clinic, roles, can } = useClinicSession();
  const { data, loading, error } = useNotificationMutes();
  // Kaydedilene kadar ekrandaki seçim; yoksa sunucudaki
  const [local, setMuted] = useState<NotificationKind[] | null>(null);
  const muted = local ?? data;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const kinds = receivableKinds(roles, can('klinik.yonet'));

  const toggle = async (kind: NotificationKind, on: boolean) => {
    const prev = muted;
    const next = on ? muted.filter((k) => k !== kind) : [...muted, kind];
    setMuted(next);
    setMsg(null);
    try {
      await saveNotificationMutes(clinic.id, next);
      setMsg({ ok: true, text: 'Kaydedildi.' });
    } catch (e) {
      setMuted(prev);
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Kaydedilemedi.' });
    }
  };

  return (
    <Screen inStack>
      <Card title="Uygulama içi bildirimler">
        <Text style={styles.hint}>
          Kapattığınız türler size hiç düşmez; sonradan açarsanız yalnızca yeni olaylar gelir.
          Tercihler yalnızca sizin içindir.
        </Text>
        {error ? (
          <Text style={styles.error}>{error}</Text>
        ) : loading && !data.length ? (
          <ActivityIndicator color={Colors.primary} />
        ) : (
          kinds.map((k, i) => {
            const info = NOTIFICATION_KIND_INFO[k];
            const on = !muted.includes(k);
            return (
              <View key={k}>
                {i > 0 ? <Divider /> : null}
                <View style={styles.row}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.label}>{info.label}</Text>
                    <Text style={styles.hint}>{info.hint}</Text>
                  </View>
                  <Switch
                    value={on}
                    onValueChange={(v) => toggle(k, v)}
                    accessibilityLabel={info.label}
                    trackColor={{ true: Colors.primary, false: Colors.border }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </View>
            );
          })
        )}
        {msg ? (
          <Text style={[styles.hint, { color: msg.ok ? Colors.success : Colors.danger }]}>
            {msg.text}
          </Text>
        ) : null}
      </Card>
      <Card title="Telefon bildirimi">
        <Text style={styles.hint}>
          Uygulama kapalıyken telefona bildirim (push) gelmesi, uygulama mağazaya çıkınca eklenecek.
          Şimdilik bildirimler uygulamadaki zil simgesinde görünür.
        </Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: 8 },
  label: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  hint: { fontSize: 12, color: Colors.textMuted, lineHeight: 17 },
  error: { fontSize: 13, color: Colors.danger },
});
