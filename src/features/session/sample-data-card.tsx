/**
 * Örnek veriler (deneme/demo kliniği): klinik yönetici panelinden "örnek verilerle" açıldıysa
 * klinik sahibi sahte hastaları ve onlara bağlı her şeyi tek düğmeyle temizler.
 * Örnek veri kalmadıysa ya da kullanıcı sahip değilse hiçbir şey göstermez.
 */

import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { toAppError } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';

import { useClinicSession } from './session-context';

export function SampleDataCard() {
  const { clinic, roles } = useClinicSession();
  const isOwner = roles.includes('sahip');
  const [count, setCount] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!isOwner) return;
    let alive = true;
    void supabase.rpc('sample_data_count', { p_clinic: clinic.id }).then(({ data }) => {
      if (alive) setCount(data ?? 0);
    });
    return () => {
      alive = false;
    };
  }, [isOwner, clinic.id]);

  const clear = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const { data, error } = await supabase.rpc('clear_sample_data', { p_clinic: clinic.id });
      if (error) throw toAppError(error, 'Örnek veriler temizlenemedi.');
      setConfirming(false);
      setCount(0);
      setMsg({
        ok: true,
        text: `Örnek veriler temizlendi (${data ?? 0} örnek hasta ve bağlı kayıtları). Kendi kayıtlarınız yerinde.`,
      });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Örnek veriler temizlenemedi.' });
    } finally {
      setBusy(false);
    }
  };

  if (!isOwner || (count === 0 && !msg)) return null;

  return (
    <Card title="Örnek veriler">
      {count > 0 ? (
        <>
          <Text style={styles.hint}>
            Kliniğiniz sistemi tanımanız için örnek verilerle açıldı: {count} örnek hasta ve onların
            randevuları, tedavileri, ödemeleri ve notları; ayrıca örnek fiyat listesi, stok kalemleri ve
            görevler. Gerçek kullanıma geçerken bunları temizleyin. Sizin eklediğiniz hastalar ve
            kayıtlar silinmez.
          </Text>
          {confirming ? (
            <View style={styles.confirm}>
              <Text style={[styles.hint, { color: Colors.text }]}>
                Örnek hastalara sonradan eklediğiniz randevu, ödeme ve notlar da silinir. Bu işlem geri
                alınamaz. Temizlensin mi?
              </Text>
              <View style={styles.actions}>
                <Button
                  label="Vazgeç"
                  variant="secondary"
                  onPress={() => setConfirming(false)}
                  disabled={busy}
                />
                <Button
                  label={busy ? 'Temizleniyor…' : 'Evet, temizle'}
                  icon="trash-outline"
                  variant="danger"
                  onPress={clear}
                  disabled={busy}
                />
              </View>
            </View>
          ) : (
            <View style={styles.actions}>
              <Button
                label="Örnek verileri temizle"
                icon="trash-outline"
                variant="secondary"
                onPress={() => {
                  setMsg(null);
                  setConfirming(true);
                }}
              />
            </View>
          )}
        </>
      ) : null}
      {msg ? (
        <Text style={{ color: msg.ok ? Colors.success : Colors.danger, fontSize: 13 }}>{msg.text}</Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 13, color: Colors.textSecondary, lineHeight: 19 },
  confirm: { gap: Spacing.sm },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, flexWrap: 'wrap' },
});
