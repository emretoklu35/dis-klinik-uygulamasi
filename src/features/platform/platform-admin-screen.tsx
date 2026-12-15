/**
 * Yönetici paneli: uygulamayı satan tarafın ekranı. Klinik açar, listeler, durdurur.
 * Platform yöneticisi hiçbir kliniğin içine girmez; hasta verisi görmez.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { Badge, Button, Card, Chip, Screen, TextField } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { formatDate, formatDateTime } from '@/features/patients/utils';

import { platformRepository, usePlatformClinics, type PlatformClinic } from './platform';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function PlatformAdminScreen({
  email,
  onSignOut,
}: {
  email: string;
  onSignOut: () => void;
}) {
  const { data, loading, error, reload } = usePlatformClinics();
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const active = data.filter((c) => !c.suspendedAt);
  const stats = [
    { label: 'Klinik', value: data.length },
    { label: 'Aktif', value: active.length },
    { label: 'Durdurulan', value: data.length - active.length },
    { label: 'Toplam hasta', value: data.reduce((s, c) => s + c.patients, 0) },
  ];

  return (
    <Screen
      title="Yönetici Paneli"
      subtitle={`Klinikler · ${email}`}
      headerRight={
        <Button label="Çıkış" icon="log-out-outline" variant="secondary" onPress={onSignOut} />
      }>
      <View style={styles.stats}>
        {stats.map((s) => (
          <View key={s.label} style={styles.stat}>
            <Text style={styles.statValue}>{s.value}</Text>
            <Text style={styles.statLabel}>{s.label}</Text>
          </View>
        ))}
      </View>

      {notice ? (
        <View style={styles.notice} accessibilityRole="alert">
          <Ionicons name="checkmark-circle" size={18} color={Colors.success} />
          <Text style={styles.noticeText}>{notice}</Text>
          <Pressable onPress={() => setNotice(null)} accessibilityLabel="Kapat" hitSlop={8}>
            <Ionicons name="close" size={18} color={Colors.textSecondary} />
          </Pressable>
        </View>
      ) : null}

      {adding ? (
        <NewClinicForm
          onCancel={() => setAdding(false)}
          onDone={(text) => {
            setAdding(false);
            setNotice(text);
            reload();
          }}
        />
      ) : (
        <Button
          label="Yeni klinik aç"
          icon="add"
          onPress={() => {
            setNotice(null);
            setAdding(true);
          }}
        />
      )}

      <Card title={`Klinikler · ${data.length}`}>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {loading && data.length === 0 ? <ActivityIndicator color={Colors.primary} /> : null}
        {!loading && !error && data.length === 0 ? (
          <Text style={styles.muted}>Henüz klinik yok. “Yeni klinik aç” ile ilkini açın.</Text>
        ) : null}
        <View style={{ gap: Spacing.md }}>
          {data.map((c) => (
            <ClinicRow key={c.id} clinic={c} onChanged={reload} />
          ))}
        </View>
      </Card>
    </Screen>
  );
}

function ClinicRow({ clinic: c, onChanged }: { clinic: PlatformClinic; onChanged: () => void }) {
  const [stopping, setStopping] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = async (suspend: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await platformRepository.setSuspended(c.id, suspend, suspend ? note : undefined);
      setStopping(false);
      setNote('');
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'İşlem yapılamadı.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.clinic, c.suspendedAt && styles.clinicOff]}>
      <View style={styles.clinicHead}>
        <Text style={styles.clinicName} numberOfLines={2}>
          {c.name}
        </Text>
        <Badge
          label={c.suspendedAt ? 'Durduruldu' : 'Aktif'}
          tone={c.suspendedAt ? 'danger' : 'success'}
        />
      </View>
      <Text style={styles.line}>
        {c.ownerName ? `${c.ownerName} · ${c.ownerEmail ?? ''}` : 'Sahibi yok'}
      </Text>
      <Text style={styles.muted}>
        {c.members} üye · {c.patients} hasta · son 30 günde {c.appointments30d} randevu
      </Text>
      <Text style={styles.muted}>
        Açılış {formatDate(c.createdAt)} · son hareket{' '}
        {c.lastActivity ? formatDateTime(c.lastActivity) : '—'}
      </Text>
      {c.suspendedAt ? (
        <Text style={[styles.muted, { color: Colors.danger }]}>
          {formatDate(c.suspendedAt)} tarihinde durduruldu
          {c.suspendedNote ? ` · ${c.suspendedNote}` : ''}
        </Text>
      ) : null}

      {stopping ? (
        <View style={{ gap: Spacing.sm }}>
          <TextField
            label="Durdurma gerekçesi"
            value={note}
            onChangeText={setNote}
            placeholder="Ör. Ödeme gecikti"
            hint="Kliniğin tüm kullanıcıları girişte “hesap durduruldu” mesajı görür. Veriler silinmez."
          />
          <View style={styles.actions}>
            <Button
              label="Vazgeç"
              variant="secondary"
              onPress={() => setStopping(false)}
              disabled={busy}
            />
            <Button
              label="Durdur"
              icon="pause-outline"
              onPress={() => set(true)}
              disabled={busy || note.trim().length < 3}
            />
          </View>
        </View>
      ) : (
        <View style={styles.actions}>
          {c.suspendedAt ? (
            <Button
              label="Yeniden aç"
              icon="play-outline"
              variant="secondary"
              onPress={() => set(false)}
              disabled={busy}
            />
          ) : (
            <Button
              label="Durdur"
              icon="pause-outline"
              variant="secondary"
              onPress={() => setStopping(true)}
              disabled={busy}
            />
          )}
        </View>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function NewClinicForm({
  onCancel,
  onDone,
}: {
  onCancel: () => void;
  onDone: (notice: string) => void;
}) {
  const [clinicName, setClinicName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerIsDoctor, setOwnerIsDoctor] = useState(true);
  const [chairs, setChairs] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (clinicName.trim().length < 2) return setError('Klinik adını yazın.');
    if (ownerName.trim().length < 2) return setError('Sahibin adını yazın.');
    if (!EMAIL_RE.test(ownerEmail.trim())) return setError('Geçerli bir e-posta adresi girin.');
    setBusy(true);
    setError(null);
    try {
      const r = await platformRepository.create({
        clinicName: clinicName.trim(),
        ownerName: ownerName.trim(),
        ownerEmail: ownerEmail.trim(),
        ownerIsDoctor,
        chairs,
      });
      const name = clinicName.trim();
      onDone(
        !r.newAccount
          ? `${name} açıldı. ${ownerEmail.trim()} hesabı zaten vardı; sahibi mevcut şifresiyle giriş yapar.`
          : r.mailSent
            ? `${name} açıldı. Sahibine şifre kodu e-postayla gönderildi; uygulamada “Şifremi unuttum › Kodum var” ile şifresini belirler.`
            : `${name} açıldı ama e-posta gönderilemedi. Sahibi uygulamada “Şifremi unuttum” ile kod isteyerek şifresini belirleyebilir.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Klinik açılamadı.');
      setBusy(false);
    }
  };

  return (
    <Card title="Yeni klinik">
      <TextField
        label="Klinik adı"
        value={clinicName}
        onChangeText={setClinicName}
        placeholder="Ör. Örnek Ağız ve Diş Sağlığı Polikliniği"
      />
      <TextField
        label="Sahibin adı"
        value={ownerName}
        onChangeText={setOwnerName}
        placeholder="Ör. Dr. Ad Soyad"
        hint="Uygulamada ekipte böyle görünür."
      />
      <TextField
        label="Sahibin e-postası"
        value={ownerEmail}
        onChangeText={setOwnerEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        placeholder="ornek@klinik.com"
        hint="Bu adrese şifre belirleme kodu gider."
      />
      <View style={styles.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Sahip aynı zamanda hekim</Text>
          <Text style={styles.muted}>Açıksa takvimde hekim olarak da görünür.</Text>
        </View>
        <Switch
          value={ownerIsDoctor}
          onValueChange={setOwnerIsDoctor}
          accessibilityLabel="Sahip aynı zamanda hekim"
          trackColor={{ true: Colors.primary, false: Colors.border }}
          thumbColor="#FFFFFF"
        />
      </View>
      <Text style={styles.label}>Koltuk sayısı</Text>
      <View style={styles.chips}>
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <Chip key={n} label={String(n)} selected={chairs === n} onPress={() => setChairs(n)} />
        ))}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <Button label="Vazgeç" variant="secondary" onPress={onCancel} disabled={busy} />
        <Button
          label={busy ? 'Açılıyor…' : 'Kliniği aç'}
          icon="checkmark"
          onPress={save}
          disabled={busy}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  stat: {
    flexGrow: 1,
    flexBasis: 120,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 2,
  },
  statValue: { fontSize: 24, fontFamily: Fonts.heading, color: Colors.text },
  statLabel: { fontSize: 12, color: Colors.textSecondary },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.successSoft,
  },
  noticeText: { flex: 1, fontSize: 14, color: Colors.text, lineHeight: 20 },
  clinic: {
    gap: 4,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  clinicOff: { backgroundColor: Colors.dangerSoft },
  clinicHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  clinicName: { flex: 1, fontSize: 16, fontFamily: Fonts.bodySemi, color: Colors.text },
  line: { fontSize: 14, color: Colors.text },
  muted: { fontSize: 12, color: Colors.textSecondary, lineHeight: 17 },
  label: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.sm,
    flexWrap: 'wrap',
    marginTop: 4,
  },
  error: { fontSize: 13, color: Colors.danger },
});
