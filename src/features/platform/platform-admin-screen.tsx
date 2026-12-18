/**
 * Yönetici paneli: uygulamayı satan tarafın ekranı.
 *  - Klinikler: aç, listele, paket/durum/doluluk, abonelik düzenle, ödeme al, durdur
 *  - Paketler ve Fiyatlar: liste fiyatı ve sınırlar (geçmişiyle)
 *  - Talepler: kliniklerden gelen yükseltme istekleri
 * Platform yöneticisi hiçbir kliniğin içine girmez; hasta verisi görmez.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { Badge, Button, Card, Chip, Screen, Segmented, TextField } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { formatDate, formatDateTime } from '@/features/patients/utils';
import {
  PERIOD_LABEL,
  STATE_LABEL,
  STATE_TONE,
  daysLeft,
  formatLira,
} from '@/features/subscription/subscription';

import { platformRepository, usePlatformClinics, type Plan, type PlatformClinic } from './platform';
import {
  PlansTab,
  RequestsTab,
  SubscriptionPanel,
  usePlans,
  useUpgradeRequests,
} from './platform-billing';

type Tab = 'klinikler' | 'paketler' | 'talepler';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function PlatformAdminScreen({
  email,
  onSignOut,
}: {
  email: string;
  onSignOut: () => void;
}) {
  const { data, loading, error, reload } = usePlatformClinics();
  const plans = usePlans();
  const requests = useUpgradeRequests();
  const [tab, setTab] = useState<Tab>('klinikler');
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const subs = data.map((c) => c.subscription);
  const count = (...states: string[]) => subs.filter((s) => s && states.includes(s.state)).length;
  // Aylık düzenli gelir (yıllık ödeyenin 1/12'si), KDV hariç
  const mrr = subs.reduce((sum, s) => {
    if (!s || !['aktif', 'gecikti'].includes(s.state) || !s.amount) return sum;
    return sum + (s.period === 'yillik' ? s.amount / 12 : s.amount);
  }, 0);
  const openRequests = requests.data.filter((r) => r.status === 'bekliyor').length;
  const stats = [
    { label: 'Klinik', value: String(data.length) },
    { label: 'Denemede', value: String(count('deneme', 'deneme_bitti')) },
    { label: 'Ödemesi geciken', value: String(count('gecikti', 'salt_okunur')) },
    { label: 'Bekleyen talep', value: String(openRequests) },
    { label: 'Aylık gelir (KDV hariç)', value: formatLira(Math.round(mrr)) },
  ];

  const changed = (text?: string) => {
    if (text) setNotice(text);
    reload();
    requests.reload();
  };

  return (
    <Screen
      title="Yönetici Paneli"
      subtitle={`Klinikler, paketler ve talepler · ${email}`}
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

      <Segmented
        label="Bölüm"
        value={tab}
        onChange={(t) => {
          setTab(t);
          setNotice(null);
        }}
        options={[
          { value: 'klinikler', label: 'Klinikler' },
          { value: 'paketler', label: 'Paketler ve Fiyatlar' },
          { value: 'talepler', label: openRequests ? `Talepler · ${openRequests}` : 'Talepler' },
        ]}
      />

      {tab === 'paketler' ? (
        <PlansTab
          onSaved={(text) => {
            setNotice(text);
            plans.reload();
            reload();
          }}
        />
      ) : tab === 'talepler' ? (
        <RequestsTab
          requests={requests}
          onChanged={changed}
          onOpenClinic={(id) => {
            setOpenId(id);
            setTab('klinikler');
          }}
        />
      ) : (
        <>
          {adding ? (
            <NewClinicForm
              plans={plans.data}
              onCancel={() => setAdding(false)}
              onDone={(text) => {
                setAdding(false);
                changed(text);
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
                <ClinicRow
                  key={c.id}
                  clinic={c}
                  plans={plans.data}
                  open={openId === c.id}
                  onToggle={() => setOpenId((id) => (id === c.id ? null : c.id))}
                  onChanged={changed}
                />
              ))}
            </View>
          </Card>
        </>
      )}
    </Screen>
  );
}

function ClinicRow({
  clinic: c,
  plans,
  open,
  onToggle,
  onChanged,
}: {
  clinic: PlatformClinic;
  plans: Plan[];
  open: boolean;
  onToggle: () => void;
  onChanged: (notice?: string) => void;
}) {
  const sub = c.subscription;
  const [stopping, setStopping] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmName, setConfirmName] = useState('');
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

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await platformRepository.remove(c.id, confirmName);
      onChanged(
        `${c.name} silindi` +
          (r.accounts ? ` · ${r.accounts} hesap kapatıldı` : '') +
          (r.files ? ` · ${r.files - r.fileErrors} dosya silindi` : '') +
          (r.fileErrors ? ` (${r.fileErrors} dosya silinemedi)` : '') +
          '.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Klinik silinemedi.');
      setBusy(false);
    }
  };

  return (
    <View style={[styles.clinic, c.suspendedAt && styles.clinicOff]}>
      <View style={styles.clinicHead}>
        <Text style={styles.clinicName} numberOfLines={2}>
          {c.name}
        </Text>
        {sub ? (
          <Badge label={STATE_LABEL[sub.state]} tone={STATE_TONE[sub.state]} />
        ) : (
          <Badge
            label={c.suspendedAt ? 'Durduruldu' : 'Aktif'}
            tone={c.suspendedAt ? 'danger' : 'success'}
          />
        )}
      </View>
      <Text style={styles.line}>
        {c.ownerName ? `${c.ownerName} · ${c.ownerEmail ?? ''}` : 'Sahibi yok'}
      </Text>
      {sub ? <SubscriptionSummary clinic={c} /> : null}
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

      {deleting ? (
        <View style={styles.danger}>
          <Text style={[styles.label, { color: Colors.danger }]}>Kliniği kalıcı olarak sil</Text>
          <Text style={styles.muted}>
            Hastalar, randevular, ödemeler, röntgen ve belgeler dahil tüm kayıtlar silinir; yalnızca bu
            klinikte olan kullanıcı hesapları da kapatılır. Bu işlem geri alınamaz. Onaylamak için
            kliniğin adını aynen yazın: {c.name}
          </Text>
          <TextField
            label="Kliniğin adı"
            value={confirmName}
            onChangeText={setConfirmName}
            placeholder={c.name}
            autoCapitalize="none"
          />
          <View style={styles.actions}>
            <Button
              label="Vazgeç"
              variant="secondary"
              onPress={() => {
                setDeleting(false);
                setConfirmName('');
              }}
              disabled={busy}
            />
            <Button
              label={busy ? 'Siliniyor…' : 'Kalıcı olarak sil'}
              icon="trash-outline"
              variant="danger"
              onPress={remove}
              disabled={busy || confirmName.trim() !== c.name.trim()}
            />
          </View>
        </View>
      ) : stopping ? (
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
          <Button
            label={open ? 'Kapat' : 'Abonelik'}
            icon={open ? 'chevron-up' : 'card-outline'}
            variant="secondary"
            onPress={onToggle}
          />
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
          <Button
            label="Sil"
            icon="trash-outline"
            variant="secondary"
            onPress={() => {
              setError(null);
              setDeleting(true);
            }}
            disabled={busy}
          />
        </View>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {open ? <SubscriptionPanel clinic={c} plans={plans} onChanged={onChanged} /> : null}
    </View>
  );
}

function SubscriptionSummary({ clinic: c }: { clinic: PlatformClinic }) {
  const s = c.subscription!;
  const trial = daysLeft(s.trialEndsAt);
  const due =
    s.state === 'deneme' || s.state === 'deneme_bitti'
      ? `Deneme bitişi ${formatDate(s.trialEndsAt ?? undefined)}${
          trial !== null && trial >= 0 ? ` (${trial} gün)` : ''
        }`
      : s.paidUntil
        ? `Sonraki ödeme ${formatDate(s.paidUntil)}`
        : 'Ödeme tarihi yok';
  const full =
    (s.doctorLimit !== null && s.doctorsUsed >= s.doctorLimit) ||
    (s.staffLimit !== null && s.staffUsed >= s.staffLimit);
  return (
    <>
      <Text style={styles.line}>
        {s.planName} · {PERIOD_LABEL[s.period]} ·{' '}
        {s.amount !== null && s.amount !== undefined
          ? `${formatLira(s.amount)} + KDV`
          : 'Teklif bekleniyor'}
        {s.discountPct ? ` · %${s.discountPct} indirim` : ''}
      </Text>
      <Text style={[styles.muted, full && { color: Colors.danger }]}>
        Hekim {s.doctorsUsed}/{s.doctorLimit ?? '∞'} · Personel {s.staffUsed}/{s.staffLimit ?? '∞'}
        {full ? ' · sınırda' : ''}
        {s.overrideUntil
          ? ` · özel sınır (${s.overrideUntil === 'süresiz' ? 'süresiz' : formatDate(s.overrideUntil)})`
          : ''}
      </Text>
      <Text
        style={[
          styles.muted,
          (s.state === 'gecikti' || s.state === 'salt_okunur' || s.state === 'deneme_bitti') && {
            color: Colors.warning,
          },
        ]}>
        {due}
        {s.openRequests ? ` · ${s.openRequests} bekleyen talep` : ''}
      </Text>
    </>
  );
}

function NewClinicForm({
  plans,
  onCancel,
  onDone,
}: {
  plans: Plan[];
  onCancel: () => void;
  onDone: (notice: string) => void;
}) {
  const [clinicName, setClinicName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerIsDoctor, setOwnerIsDoctor] = useState(true);
  const [chairs, setChairs] = useState(2);
  const [plan, setPlan] = useState('baslangic');
  const [trialDays, setTrialDays] = useState(14);
  const [sampleData, setSampleData] = useState(false);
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
        plan,
        trialDays,
        sampleData,
      });
      const name = clinicName.trim();
      const sample =
        sampleData && !r.sampleAdded ? ' Örnek veriler eklenemedi; klinik boş açıldı.' : '';
      onDone(
        (!r.newAccount
          ? `${name} açıldı. ${ownerEmail.trim()} hesabı zaten vardı; sahibi mevcut şifresiyle giriş yapar.`
          : r.mailSent
            ? `${name} açıldı. Sahibine şifre kodu e-postayla gönderildi; uygulamada “Şifremi unuttum › Kodum var” ile şifresini belirler.`
            : `${name} açıldı ama e-posta gönderilemedi. Sahibi uygulamada “Şifremi unuttum” ile kod isteyerek şifresini belirleyebilir.`) +
          sample,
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
        hint="Bu adrese hoş geldiniz e-postası ve şifre belirleme kodu gider."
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
      <Text style={styles.label}>Paket</Text>
      <View style={styles.chips}>
        {plans
          .filter((p) => p.onSale)
          .map((p) => (
            <Chip
              key={p.code}
              label={`${p.name} · ${p.monthlyPrice !== null ? `${formatLira(p.monthlyPrice)}/ay` : 'teklif'}`}
              selected={plan === p.code}
              onPress={() => setPlan(p.code)}
            />
          ))}
      </View>
      <Text style={styles.muted}>
        Fiyat, indirim ve hekim hakkı açıldıktan sonra Abonelik bölümünden düzenlenir.
      </Text>
      <Text style={styles.label}>Deneme süresi</Text>
      <View style={styles.chips}>
        {[0, 7, 14, 30].map((n) => (
          <Chip
            key={n}
            label={n ? `${n} gün` : 'Denemesiz (aktif)'}
            selected={trialDays === n}
            onPress={() => setTrialDays(n)}
          />
        ))}
      </View>
      <View style={styles.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Örnek verilerle başlat</Text>
          <Text style={styles.muted}>
            Deneme/demo için: içine sahte hastalar, bugünün ve önümüzdeki günlerin randevuları, fiyatlar, ödemeler ve stok
            konur. Sahip satın aldıktan sonra Ayarlar › Klinik ekranından tek düğmeyle temizler.
            {ownerIsDoctor ? '' : ' Sahip hekim değilse randevu ve tedavi örnekleri eklenmez.'}
          </Text>
        </View>
        <Switch
          value={sampleData}
          onValueChange={setSampleData}
          accessibilityLabel="Örnek verilerle başlat"
          trackColor={{ true: Colors.primary, false: Colors.border }}
          thumbColor="#FFFFFF"
        />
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
  danger: {
    gap: Spacing.sm,
    marginTop: 4,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.danger,
    backgroundColor: Colors.dangerSoft,
  },
});
