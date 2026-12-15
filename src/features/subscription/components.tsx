/**
 * Klinik tarafı paket bileşenleri:
 *  - SubscriptionBanner: ana sayfada durum şeridi (salt okunur herkese; deneme sonu, gecikme ve
 *    fiyat değişikliği yalnızca sahip/yöneticiye)
 *  - PlanUsageCard: Ayarlar › Ekip'te paket, hekim/personel doluluğu ve "Yükseltme iste"
 *  - InviteSheet: Kişi davet et (ad, e-posta, rol); sınır doluysa yükseltme isteğine yönlendirir
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BottomSheet } from '@/components/bottom-sheet';
import { Badge, Button, Card, Chip, TextField } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { formatDate } from '@/features/patients/utils';
import { roleLabels, useClinicSession, type ClinicRole } from '@/features/session/session-context';

import {
  STATE_LABEL,
  STATE_TONE,
  daysLeft,
  formatLira,
  isWritable,
  subscriptionRepository,
  useSubscription,
  type Subscription,
  type UpgradeKind,
} from './subscription';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function useIsManager() {
  const { roles } = useClinicSession();
  return {
    owner: roles.includes('sahip'),
    manager: roles.includes('sahip') || roles.includes('yonetici'),
  };
}

// ---------------------------------------------------------------------------
// Ana sayfa şeridi
// ---------------------------------------------------------------------------

function bannerFor(s: Subscription, owner: boolean, manager: boolean) {
  if (!isWritable(s.state)) {
    const why =
      s.state === 'deneme_bitti'
        ? 'Deneme süresi bitti.'
        : s.state === 'iptal'
          ? 'Abonelik iptal edildi.'
          : 'Ödeme alınamadı.';
    return {
      tone: 'danger' as const,
      text: `${why} Klinik hesabı salt okunur: kayıtları görebilir ve yazdırabilirsiniz, yeni kayıt açılamaz.${
        manager ? ' Devam etmek için bizimle iletişime geçin.' : ''
      }`,
    };
  }
  if (!manager) return null;
  if (s.state === 'gecikti') {
    const late = -(daysLeft(s.paidUntil) ?? 0);
    return {
      tone: 'warning' as const,
      text: `Ödemeniz ${late} gün gecikti. ${Math.max(7 - late, 0)} gün içinde ödeme alınmazsa hesap salt okunur olur; ekibiniz şimdilik normal çalışıyor.`,
    };
  }
  if (s.state === 'deneme') {
    const left = daysLeft(s.trialEndsAt);
    if (left !== null && left <= 3) {
      return {
        tone: 'primary' as const,
        text: `Deneme sürenizin bitmesine ${left} gün kaldı. Devam etmek için bizimle iletişime geçin; verileriniz korunur.`,
      };
    }
  }
  if (owner && s.repriceOn && s.listPrice) {
    return {
      tone: 'primary' as const,
      text: `Paket ücretiniz ${formatDate(s.repriceOn)} sonrasındaki ilk ödemede ${formatLira(
        s.listPrice,
      )} + KDV / ${s.period === 'aylik' ? 'ay' : 'yıl'} olacak.`,
    };
  }
  return null;
}

export function SubscriptionBanner() {
  const { data } = useSubscription();
  const { owner, manager } = useIsManager();
  const { can } = useClinicSession();
  if (!data) return null;
  const b = bannerFor(data, owner, manager);
  if (!b) return null;
  const color =
    b.tone === 'danger'
      ? Colors.danger
      : b.tone === 'warning'
        ? Colors.warning
        : Colors.primaryDeep;
  const bg =
    b.tone === 'danger'
      ? Colors.dangerSoft
      : b.tone === 'warning'
        ? Colors.warningSoft
        : Colors.primarySoft;
  const linked = can('uye.yonet') || manager;
  return (
    <Pressable
      disabled={!linked}
      onPress={() => router.push('/ayarlar/ekip')}
      accessibilityRole={linked ? 'link' : undefined}
      accessibilityHint={linked ? 'Paket ve ekip ayrıntısını açar' : undefined}
      style={({ pressed }) => [
        styles.banner,
        { backgroundColor: bg },
        pressed && { opacity: 0.85 },
      ]}>
      <Ionicons
        name={b.tone === 'primary' ? 'information-circle-outline' : 'alert-circle-outline'}
        size={22}
        color={color}
      />
      <Text style={styles.bannerText}>{b.text}</Text>
      {linked ? <Ionicons name="chevron-forward" size={18} color={color} /> : null}
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Paket ve doluluk kartı
// ---------------------------------------------------------------------------

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const full = limit !== null && used >= limit;
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.barHead}>
        <Text style={styles.barLabel}>{label}</Text>
        <Text style={[styles.barValue, full && { color: Colors.danger }]}>
          {used} / {limit ?? '∞'}
        </Text>
      </View>
      <View
        style={styles.barTrack}
        accessibilityRole="progressbar"
        accessibilityLabel={`${label}: ${used} / ${limit ?? 'sınırsız'}`}>
        <View
          style={[
            styles.barFill,
            {
              width: `${limit ? pct : 0}%`,
              backgroundColor: full ? Colors.danger : Colors.primary,
            },
          ]}
        />
      </View>
    </View>
  );
}

export function PlanUsageCard({ sub, onChanged }: { sub: Subscription; onChanged: () => void }) {
  const { owner, manager } = useIsManager();
  const [asking, setAsking] = useState(false);
  const trial = daysLeft(sub.trialEndsAt);
  const when =
    sub.state === 'deneme'
      ? `Deneme · ${formatDate(sub.trialEndsAt ?? undefined)} tarihine kadar${
          trial !== null ? ` (${trial} gün)` : ''
        }`
      : sub.paidUntil
        ? `Sonraki ödeme ${formatDate(sub.paidUntil)}`
        : null;
  return (
    <Card
      title={`Paket: ${sub.planName}`}
      action={<Badge label={STATE_LABEL[sub.state]} tone={STATE_TONE[sub.state]} />}>
      <UsageBar label="Hekim" used={sub.doctorsUsed} limit={sub.doctorLimit} />
      <UsageBar label="Personel" used={sub.staffUsed} limit={sub.staffLimit} />
      <Text style={styles.muted}>
        Sahip her pakette dahildir ve personelden sayılmaz; sahip hekimse hekim hakkından biri
        onundur. Pasif kişiler ve mesai ekranı sayılmaz.
      </Text>
      {when ? <Text style={styles.line}>{when}</Text> : null}
      {owner && sub.amount !== null && sub.amount !== undefined ? (
        <Text style={styles.line}>
          {formatLira(sub.amount)} + KDV / {sub.period === 'aylik' ? 'ay' : 'yıl'}
          {sub.discountPct
            ? ` · %${sub.discountPct} indirim${
                sub.discountUntil ? `, ${formatDate(sub.discountUntil)} tarihine kadar` : ''
              }`
            : ''}
        </Text>
      ) : null}
      {owner && sub.repriceOn && sub.listPrice ? (
        <Text style={styles.muted}>
          {formatDate(sub.repriceOn)} sonrasındaki ilk ödemede güncel liste fiyatına (
          {formatLira(sub.listPrice)} + KDV) geçilecek.
        </Text>
      ) : null}
      {manager ? (
        sub.openRequests > 0 ? (
          <View style={styles.pending}>
            <Ionicons name="time-outline" size={18} color={Colors.primaryDeep} />
            <Text style={styles.pendingText}>
              Bekleyen yükseltme talebiniz var; sizi arayacağız.
            </Text>
          </View>
        ) : asking ? (
          <UpgradeRequestForm
            onCancel={() => setAsking(false)}
            onSent={() => {
              setAsking(false);
              onChanged();
            }}
          />
        ) : (
          <View style={styles.actions}>
            <Button
              label="Yükseltme iste"
              icon="trending-up-outline"
              variant="secondary"
              onPress={() => setAsking(true)}
            />
          </View>
        )
      ) : null}
    </Card>
  );
}

const KIND_OPTIONS: { value: UpgradeKind; label: string }[] = [
  { value: 'hekim', label: 'Ek hekim' },
  { value: 'personel', label: 'Ek personel' },
  { value: 'paket', label: 'Paket değişikliği' },
  { value: 'diger', label: 'Diğer' },
];

function UpgradeRequestForm({
  initialKind = 'hekim',
  onCancel,
  onSent,
}: {
  initialKind?: UpgradeKind;
  onCancel: () => void;
  onSent: () => void;
}) {
  const { clinic } = useClinicSession();
  const [kind, setKind] = useState<UpgradeKind>(initialKind);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await subscriptionRepository.requestUpgrade(clinic.id, kind, message);
      onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Talep gönderilemedi.');
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: Spacing.sm }}>
      <Text style={styles.label}>Ne istiyorsunuz?</Text>
      <View style={styles.chips}>
        {KIND_OPTIONS.map((o) => (
          <Chip
            key={o.value}
            label={o.label}
            selected={kind === o.value}
            onPress={() => setKind(o.value)}
          />
        ))}
      </View>
      <TextField
        label="Not (isteğe bağlı)"
        value={message}
        onChangeText={setMessage}
        placeholder="Ör. Ocak'ta yeni bir hekim başlıyor"
        maxLength={300}
        multiline
      />
      <Text style={styles.muted}>Talebiniz bize iletilir; sizi arayıp paketinizi güncelleriz.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <Button label="Vazgeç" variant="secondary" onPress={onCancel} disabled={busy} />
        <Button
          label={busy ? 'Gönderiliyor…' : 'Talebi gönder'}
          icon="send-outline"
          onPress={send}
          disabled={busy}
        />
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Kişi davet et
// ---------------------------------------------------------------------------

const INVITE_ROLES: ClinicRole[] = ['hekim', 'yonetici', 'resepsiyonist', 'asistan', 'muhasebe'];

export function InviteSheet({
  sub,
  onClose,
  onDone,
}: {
  sub: Subscription | null;
  onClose: () => void;
  onDone: (notice: string) => void;
}) {
  const { clinic, can } = useClinicSession();
  const { manager } = useIsManager();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [roles, setRoles] = useState<ClinicRole[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [requested, setRequested] = useState(false);

  const canGive = (r: ClinicRole) => (r === 'hekim' ? can('hekim.ata') : can('uye.yonet'));
  const toggle = (r: ClinicRole) =>
    setRoles((list) => (list.includes(r) ? list.filter((x) => x !== r) : [...list, r]));

  const isDoctor = roles.includes('hekim');
  const used = isDoctor ? sub?.doctorsUsed : sub?.staffUsed;
  const limit = isDoctor ? sub?.doctorLimit : sub?.staffLimit;
  const full = roles.length > 0 && limit !== null && limit !== undefined && (used ?? 0) >= limit;

  const save = async () => {
    if (name.trim().length < 2) return setError('Ad soyad yazın.');
    if (!EMAIL_RE.test(email.trim())) return setError('Geçerli bir e-posta adresi girin.');
    if (roles.length === 0) return setError('En az bir rol seçin.');
    setBusy(true);
    setError(null);
    try {
      const r = await subscriptionRepository.invite({
        clinicId: clinic.id,
        name: name.trim(),
        email: email.trim(),
        roles,
      });
      const who = name.trim();
      onDone(
        !r.newAccount
          ? `${who} ekibe eklendi. Bu e-postayla hesabı zaten vardı; mevcut şifresiyle giriş yapar.`
          : r.mailSent
            ? `${who} ekibe eklendi. E-postasına şifre kodu gitti; uygulamada “Şifremi unuttum › Kodum var” ile şifresini belirler.`
            : `${who} ekibe eklendi ama e-posta gönderilemedi. Uygulamada “Şifremi unuttum” ile kod isteyerek şifresini belirleyebilir.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kişi eklenemedi.');
      setBusy(false);
    }
  };

  return (
    <BottomSheet title="Kişi davet et" onClose={onClose}>
      <View style={{ gap: Spacing.md }}>
        <TextField
          label="Ad soyad"
          value={name}
          onChangeText={setName}
          placeholder="Ör. Dr. Ad Soyad"
          maxLength={80}
        />
        <TextField
          label="E-posta"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="ornek@klinik.com"
          hint="Bu adrese şifre belirleme kodu gider."
        />
        <Text style={styles.label}>Rol</Text>
        <View style={styles.chips}>
          {INVITE_ROLES.filter(canGive).map((r) => (
            <Chip
              key={r}
              label={roleLabels[r]}
              selected={roles.includes(r)}
              onPress={() => toggle(r)}
            />
          ))}
        </View>
        {roles.length > 0 && sub ? (
          <Text style={[styles.muted, full && { color: Colors.danger }]}>
            {isDoctor ? 'Hekim hakkı' : 'Personel hakkı'}: {used} / {limit ?? '∞'}
          </Text>
        ) : null}

        {full ? (
          <View style={styles.limitBox}>
            <Ionicons name="alert-circle-outline" size={20} color={Colors.danger} />
            <Text style={styles.limitText}>
              Paketinizde {limit} {isDoctor ? 'hekim' : 'personel'} hakkı var, hepsi dolu.
              {isDoctor
                ? ' Asistan, resepsiyon ve muhasebe eklemeye devam edebilirsiniz.'
                : ' Kullanılmayan bir hesabı pasife alarak yer açabilirsiniz.'}
            </Text>
          </View>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {full && manager ? (
          requested || (sub?.openRequests ?? 0) > 0 ? (
            <View style={styles.pending}>
              <Ionicons name="time-outline" size={18} color={Colors.primaryDeep} />
              <Text style={styles.pendingText}>Talebiniz bize iletildi; sizi arayacağız.</Text>
            </View>
          ) : asking ? (
            <UpgradeRequestForm
              initialKind={isDoctor ? 'hekim' : 'personel'}
              onCancel={() => setAsking(false)}
              onSent={() => {
                setAsking(false);
                setRequested(true);
              }}
            />
          ) : (
            <Button
              label="Yükseltme iste"
              icon="trending-up-outline"
              onPress={() => setAsking(true)}
            />
          )
        ) : (
          <View style={styles.actions}>
            <Button label="Vazgeç" variant="secondary" onPress={onClose} disabled={busy} />
            <Button
              label={busy ? 'Ekleniyor…' : 'Davet et'}
              icon="person-add-outline"
              onPress={save}
              disabled={busy || full}
            />
          </View>
        )}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.lg,
  },
  bannerText: { flex: 1, fontSize: 14, lineHeight: 20, color: Colors.text },
  barHead: { flexDirection: 'row', justifyContent: 'space-between' },
  barLabel: { fontSize: 13, color: Colors.text },
  barValue: { fontSize: 13, fontFamily: Fonts.bodyBold, color: Colors.text },
  barTrack: { height: 8, borderRadius: 99, backgroundColor: Colors.background, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 99 },
  label: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  line: { fontSize: 14, color: Colors.text },
  muted: { fontSize: 12, color: Colors.textSecondary, lineHeight: 17 },
  error: { fontSize: 13, color: Colors.danger },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  pending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.primarySoft,
  },
  pendingText: { flex: 1, fontSize: 13, lineHeight: 18, color: Colors.text },
  limitBox: {
    flexDirection: 'row',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.dangerSoft,
  },
  limitText: { flex: 1, fontSize: 13, lineHeight: 19, color: Colors.text },
});
