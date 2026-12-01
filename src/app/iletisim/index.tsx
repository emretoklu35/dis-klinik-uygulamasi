/**
 * İletişim merkezi: otomatik hatırlatmalar, kontrol çağrısı kampanyası ve gönderim kuyruğu.
 * WhatsApp/SMS sağlayıcısı henüz bağlı değil: mesajlar kuyruğa yazılır.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Badge, Button, Card, Chip, Divider, Screen, type BadgeTone } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { useCenterStats, useRecentMessages } from '@/features/messaging/center';
import {
  AUTOMATION_ORDER,
  automationInfo,
  messagingRepository,
  useAutomations,
  useRecallDue,
  type AutomationKind,
  type Channel,
  type OutboxMessage,
} from '@/features/messaging/messaging';
import { StatTile, TileGrid } from '@/features/reports/components';
import { useClinicSession } from '@/features/session/session-context';
import { useIsWideLayout } from '@/hooks/use-is-wide-layout';
import { formatDateInput } from '@/lib/dates';

type TemplateKey = 'kontrol' | 'yarim' | 'bos_saat';

const templates: Record<TemplateKey, { label: string; body: (clinic: string) => string }> = {
  kontrol: {
    label: 'Kontrol çağrısı',
    body: (c) =>
      `Merhaba {ad}, son kontrolünüzün üzerinden zaman geçti. Diş sağlığınız için kontrol randevunuzu oluşturalım mı? Bu mesajı yanıtlamanız yeterli. — ${c}`,
  },
  yarim: {
    label: 'Yarım tedavi',
    body: (c) =>
      `Merhaba {ad}, tedavinizin kalan seanslarını planlamak için sizi bekliyoruz. Size uygun gün ve saati yanıt olarak yazabilirsiniz. — ${c}`,
  },
  bos_saat: {
    label: 'Boş saat duyurusu',
    body: (c) =>
      `Merhaba {ad}, bu hafta takvimimizde boş saatler açıldı. Kontrolünüzü yaptırmak isterseniz bu mesajı yanıtlamanız yeterli. — ${c}`,
  },
};

const TEMPLATE_ORDER = Object.keys(templates) as TemplateKey[];

const statusInfo: Record<OutboxMessage['status'], { label: string; tone: BadgeTone }> = {
  kuyrukta: { label: 'Kuyrukta', tone: 'warning' },
  gonderildi: { label: 'Gönderildi', tone: 'success' },
  basarisiz: { label: 'Başarısız', tone: 'danger' },
};

const channelLabel: Record<Channel, string> = { whatsapp: 'WhatsApp', sms: 'SMS' };

const errorText = (e: unknown, fallback: string) =>
  e instanceof Error && e.message ? e.message : fallback;

function timeText(iso: string) {
  return new Date(iso).toLocaleString('tr-TR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function TwoColumns({ left, right }: { left: ReactNode; right: ReactNode }) {
  const isWide = useIsWideLayout();
  return (
    <View style={[styles.cols, isWide && styles.colsWide]}>
      <View style={isWide ? styles.col : undefined}>{left}</View>
      <View style={isWide ? styles.col : undefined}>{right}</View>
    </View>
  );
}

function ConsentIcons({ sms, whatsapp }: { sms: boolean; whatsapp: boolean }) {
  return (
    <View style={styles.consent}>
      <Ionicons
        name="logo-whatsapp"
        size={18}
        color={whatsapp ? Colors.success : Colors.border}
        accessibilityLabel={whatsapp ? 'WhatsApp izni var' : 'WhatsApp izni yok'}
      />
      <Ionicons
        name="chatbubble-ellipses-outline"
        size={18}
        color={sms ? Colors.success : Colors.border}
        accessibilityLabel={sms ? 'SMS izni var' : 'SMS izni yok'}
      />
    </View>
  );
}

// ----------------------------------------------------------------------------
// Otomasyonlar
// ----------------------------------------------------------------------------
function AutomationsCard({ data, loading, error, reload }: ReturnType<typeof useAutomations>) {
  const { clinic } = useClinicSession();
  const [pending, setPending] = useState<Partial<Record<AutomationKind, boolean>>>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  const toggle = async (kind: AutomationKind, enabled: boolean) => {
    setSaveError(null);
    setPending((p) => ({ ...p, [kind]: enabled }));
    try {
      await messagingRepository.setAutomation(clinic.id, kind, enabled);
      reload();
    } catch (e) {
      setSaveError(errorText(e, 'Ayar kaydedilemedi.'));
    } finally {
      setPending((p) => {
        const next = { ...p };
        delete next[kind];
        return next;
      });
    }
  };

  return (
    <Card title="Otomasyonlar">
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading && !Object.values(data).some(Boolean) ? (
        <ActivityIndicator color={Colors.primary} />
      ) : null}
      {AUTOMATION_ORDER.map((kind, i) => {
        const value = pending[kind] ?? data[kind];
        return (
          <View key={kind} style={{ gap: Spacing.md }}>
            {i > 0 ? <Divider /> : null}
            <View style={styles.autoRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.rowTitle}>{automationInfo[kind].title}</Text>
                <Text style={styles.muted}>{automationInfo[kind].when}</Text>
              </View>
              <Switch
                value={value}
                onValueChange={(v) => toggle(kind, v)}
                disabled={pending[kind] !== undefined}
                trackColor={{ false: Colors.border, true: Colors.primary }}
                thumbColor="#FFFFFF"
                accessibilityLabel={automationInfo[kind].title}
              />
            </View>
          </View>
        );
      })}
      {saveError ? <Text style={styles.error}>{saveError}</Text> : null}
      <View style={styles.note}>
        <Ionicons name="shield-checkmark-outline" size={16} color={Colors.textSecondary} />
        <Text style={styles.noteText}>
          Yalnızca iletişim izni olan hastalara gönderilir (KVKK).
        </Text>
      </View>
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Kontrol çağrısı kampanyası
// ----------------------------------------------------------------------------
function RecallCampaign({
  recall,
  onQueued,
}: {
  recall: ReturnType<typeof useRecallDue>;
  onQueued: () => void;
}) {
  const { clinic } = useClinicSession();
  const [template, setTemplate] = useState<TemplateKey>('kontrol');
  const [body, setBody] = useState(() => templates.kontrol.body(clinic.name));
  const [channel, setChannel] = useState<Channel>('whatsapp');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const list = recall.data;
  const preview = body.split('{ad}').join('Ayşe');

  const pickTemplate = (k: TemplateKey) => {
    setTemplate(k);
    setBody(templates[k].body(clinic.name));
    setResult(null);
  };

  const send = async () => {
    setSending(true);
    setResult(null);
    try {
      const r = await messagingRepository.queue(
        clinic.id,
        list.map((p) => p.patientId),
        channel,
        'recall',
        body,
      );
      setResult({ ok: true, text: `${r.queued} kuyruğa alındı · ${r.skipped} izinsiz atlandı` });
      onQueued();
    } catch (e) {
      setResult({ ok: false, text: errorText(e, 'Mesaj kuyruğa alınamadı.') });
    } finally {
      setSending(false);
    }
  };

  return (
    <Card
      title="Kontrol çağrısı"
      action={<Badge label={`${list.length} hasta`} tone={list.length ? 'primary' : 'muted'} />}>
      <Text style={styles.muted}>
        Kontrol zamanı gelmiş ve ileri tarihli randevusu olmayan hastalar.
      </Text>

      {recall.error ? (
        <Text style={styles.error}>{recall.error}</Text>
      ) : recall.loading && list.length === 0 ? (
        <ActivityIndicator color={Colors.primary} />
      ) : list.length === 0 ? (
        <Text style={styles.empty}>Şu an kontrolü gelen hasta yok.</Text>
      ) : (
        <View style={styles.recallList}>
          {list.map((p, i) => (
            <View key={p.patientId}>
              {i > 0 ? <Divider /> : null}
              <View style={styles.recallRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {p.fullName}
                  </Text>
                  <Text style={[styles.muted, styles.nums]}>
                    Son ziyaret {formatDateInput(p.lastVisit)} · Kontrol{' '}
                    {formatDateInput(p.dueDate)}
                  </Text>
                </View>
                <ConsentIcons sms={p.smsOk} whatsapp={p.whatsappOk} />
              </View>
            </View>
          ))}
        </View>
      )}

      <Text style={styles.label}>Şablon</Text>
      <View style={styles.chips}>
        {TEMPLATE_ORDER.map((k) => (
          <Chip
            key={k}
            label={templates[k].label}
            selected={template === k}
            onPress={() => pickTemplate(k)}
          />
        ))}
      </View>

      <Text style={styles.label}>Mesaj</Text>
      <TextInput
        value={body}
        onChangeText={setBody}
        multiline
        accessibilityLabel="Mesaj metni"
        placeholderTextColor={Colors.textMuted}
        style={styles.bodyInput}
      />
      <Text style={styles.hint}>{'{ad}'} yerine her hastanın adı yazılır.</Text>

      <Text style={styles.label}>Önizleme</Text>
      <View style={styles.chatBg}>
        <View style={styles.bubble}>
          <Text style={styles.bubbleText}>{preview}</Text>
          <Text style={styles.bubbleTime}>10:00 ✓✓</Text>
        </View>
      </View>

      <Text style={styles.label}>Kanal</Text>
      <View style={styles.chips}>
        {(['whatsapp', 'sms'] as Channel[]).map((c) => (
          <Chip
            key={c}
            label={channelLabel[c]}
            selected={channel === c}
            onPress={() => setChannel(c)}
          />
        ))}
      </View>

      <Button
        label={sending ? 'Kuyruğa alınıyor…' : `${list.length} hastaya gönder`}
        icon="paper-plane-outline"
        onPress={send}
        disabled={sending || list.length === 0 || body.trim().length === 0}
      />
      {result ? (
        <Text style={result.ok ? styles.success : styles.error} accessibilityLiveRegion="polite">
          {result.text}
        </Text>
      ) : null}
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Son gönderilenler
// ----------------------------------------------------------------------------
function RecentCard({ recent }: { recent: ReturnType<typeof useRecentMessages> }) {
  return (
    <Card title="Son gönderilenler">
      {recent.error ? (
        <Text style={styles.error}>{recent.error}</Text>
      ) : recent.loading && recent.data.length === 0 ? (
        <ActivityIndicator color={Colors.primary} />
      ) : recent.data.length === 0 ? (
        <Text style={styles.empty}>Henüz mesaj yok.</Text>
      ) : (
        recent.data.map((m, i) => (
          <View key={m.id} style={{ gap: Spacing.md }}>
            {i > 0 ? <Divider /> : null}
            <View style={styles.msgRow}>
              <View style={styles.msgIcon}>
                <Ionicons
                  name={m.channel === 'whatsapp' ? 'logo-whatsapp' : 'chatbubble-ellipses-outline'}
                  size={18}
                  color={Colors.primary}
                />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={styles.msgHead}>
                  <Text style={[styles.rowTitle, { flexShrink: 1 }]} numberOfLines={1}>
                    {m.patientName}
                  </Text>
                  <Badge label={statusInfo[m.status].label} tone={statusInfo[m.status].tone} />
                </View>
                <Text style={styles.muted} numberOfLines={2}>
                  {m.body}
                </Text>
                <Text style={[styles.small, styles.nums]}>
                  {channelLabel[m.channel]} ·{' '}
                  {automationInfo[m.kind as AutomationKind]?.title ?? m.kind} ·{' '}
                  {timeText(m.createdAt)}
                </Text>
              </View>
            </View>
          </View>
        ))
      )}
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Ekran
// ----------------------------------------------------------------------------
function MessagingCenter() {
  const automations = useAutomations();
  const recall = useRecallDue();
  const stats = useCenterStats();
  const recent = useRecentMessages();

  const enabledCount = AUTOMATION_ORDER.filter((k) => automations.data[k]).length;
  const consentPct = stats.data.patients
    ? Math.round((stats.data.consented / stats.data.patients) * 100)
    : 0;

  const afterQueue = () => {
    stats.reload();
    recent.reload();
  };

  return (
    <Screen
      title="İletişim merkezi"
      subtitle="Hatırlatmalar kendiliğinden gider; siz yalnızca yanıtlara bakarsınız.">
      <View style={styles.banner} accessibilityRole="alert">
        <Ionicons name="warning-outline" size={20} color={Colors.warning} />
        <Text style={styles.bannerText}>
          WhatsApp/SMS sağlayıcısı henüz bağlı değil. Mesajlar gönderim kuyruğuna yazılır; sağlayıcı
          bağlanınca gönderilir.
        </Text>
      </View>

      <TileGrid>
        <StatTile
          icon="hourglass-outline"
          label="Kuyruktaki mesaj"
          value={String(stats.data.queued)}
          tone="green"
        />
        <StatTile
          icon="shield-checkmark-outline"
          label="İletişim izni olan hasta"
          value={`%${consentPct}`}
        />
        <StatTile
          icon="calendar-outline"
          label="Kontrolü gelen"
          value={String(recall.data.length)}
        />
        <StatTile
          icon="flash-outline"
          label="Açık otomasyon"
          value={`${enabledCount}/${AUTOMATION_ORDER.length}`}
        />
      </TileGrid>

      <TwoColumns
        left={<AutomationsCard {...automations} />}
        right={<RecallCampaign recall={recall} onQueued={afterQueue} />}
      />

      <RecentCard recent={recent} />
    </Screen>
  );
}

export default function MessagingScreen() {
  const { can } = useClinicSession();
  if (!can('iletisim.yonet')) {
    return (
      <Screen title="İletişim merkezi">
        <Card>
          <Text style={styles.muted}>
            İletişim ayarlarını resepsiyon, yönetici ve klinik sahibi yönetir. Bu sayfa için
            yetkiniz bulunmuyor.
          </Text>
        </Card>
      </Screen>
    );
  }
  return <MessagingCenter />;
}

const styles = StyleSheet.create({
  cols: { gap: Spacing.lg },
  colsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  col: { flex: 1, minWidth: 0 },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    backgroundColor: Colors.warningSoft,
    borderWidth: 1,
    borderColor: '#F3D6B3',
    borderRadius: 14,
    padding: Spacing.md,
  },
  bannerText: { flex: 1, fontSize: 14, lineHeight: 20, color: Colors.warning },
  autoRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 44 },
  rowTitle: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  muted: { fontSize: 13, color: Colors.textSecondary },
  small: { fontSize: 12, color: Colors.textMuted },
  nums: { fontVariant: ['tabular-nums'] },
  label: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text, marginTop: Spacing.xs },
  hint: { fontSize: 12, color: Colors.textMuted, marginTop: -Spacing.sm },
  error: { fontSize: 13, color: Colors.danger },
  success: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.success },
  empty: { fontSize: 14, color: Colors.textSecondary, paddingVertical: Spacing.md },
  note: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  noteText: { flex: 1, fontSize: 13, color: Colors.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  recallList: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
    paddingHorizontal: Spacing.md,
  },
  recallRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 56,
    paddingVertical: Spacing.sm,
  },
  consent: { flexDirection: 'row', gap: Spacing.sm },
  bodyInput: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    fontSize: 15,
    lineHeight: 21,
    color: Colors.text,
    minHeight: 110,
    textAlignVertical: 'top',
  },
  chatBg: { backgroundColor: '#ECE5DD', borderRadius: 14, padding: Spacing.md },
  bubble: {
    alignSelf: 'flex-start',
    maxWidth: '88%',
    backgroundColor: '#DCF8C6',
    borderRadius: 12,
    borderTopLeftRadius: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: 2,
  },
  bubbleText: { fontSize: 14, lineHeight: 20, color: '#111B21' },
  bubbleTime: { fontSize: 11, color: '#667781', alignSelf: 'flex-end' },
  msgRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  msgIcon: {
    width: 36,
    height: 36,
    borderRadius: Radius.md,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  msgHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
});
