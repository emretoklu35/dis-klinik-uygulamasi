/**
 * Hastaya mesaj: toplu gönderim penceresi (hasta listesi) ve hasta kartındaki mesaj geçmişi.
 * Mesajlar henüz gerçek bir sağlayıcıya gitmez; message_outbox'ta "kuyrukta" bekler.
 * İzni olmayan hasta veritabanında atlanır; ekran bunu önceden de gösterir.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { BottomSheet } from '@/components/bottom-sheet';
import { Badge, Button, Card, type BadgeTone } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import {
  messagingRepository,
  useOutbox,
  type Channel,
  type OutboxMessage,
} from '@/features/messaging/messaging';
import { useClinicSession } from '@/features/session/session-context';

import type { Patient } from './types';

export const channelLabels: Record<Channel, string> = { whatsapp: 'WhatsApp', sms: 'SMS' };

const statusInfo: Record<OutboxMessage['status'], { label: string; tone: BadgeTone }> = {
  kuyrukta: { label: 'Kuyrukta', tone: 'warning' },
  gonderildi: { label: 'Gönderildi', tone: 'success' },
  basarisiz: { label: 'Başarısız', tone: 'danger' },
};

export function ProviderNote() {
  return (
    <View style={styles.note}>
      <Ionicons name="information-circle-outline" size={16} color={Colors.textMuted} />
      <Text style={styles.noteText}>
        Sağlayıcı henüz bağlı değil; mesajlar gönderim kuyruğunda bekler.
      </Text>
    </View>
  );
}

function ChannelPicker({ value, onChange }: { value: Channel; onChange: (c: Channel) => void }) {
  return (
    <View style={styles.channels} accessibilityRole="radiogroup">
      {(['whatsapp', 'sms'] as const).map((c) => {
        const selected = c === value;
        return (
          <Pressable
            key={c}
            onPress={() => onChange(c)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={[styles.channel, selected && styles.channelSelected]}>
            <Ionicons
              name={c === 'whatsapp' ? 'logo-whatsapp' : 'chatbox-ellipses-outline'}
              size={16}
              color={selected ? '#FFFFFF' : Colors.textSecondary}
            />
            <Text style={[styles.channelText, selected && styles.channelTextSelected]}>
              {channelLabels[c]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function bulkTemplate(clinicName: string) {
  return `Merhaba {ad}, ${clinicName} olarak sizi kontrol randevunuz için bekliyoruz. Uygun gün ve saati yanıtlayarak bize iletebilirsiniz.`;
}

/** Seçili hastalara toplu mesaj */
export function BulkMessageSheet({
  patients,
  onClose,
  onQueued,
}: {
  patients: { id: string; smsOk?: boolean; whatsappOk?: boolean }[];
  onClose: () => void;
  onQueued: () => void;
}) {
  const { clinic } = useClinicSession();
  const [channel, setChannel] = useState<Channel>('whatsapp');
  const [body, setBody] = useState(() => bulkTemplate(clinic.name));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ queued: number; skipped: number } | null>(null);

  const allowed = patients.filter((p) =>
    channel === 'sms' ? p.smsOk !== false : p.whatsappOk !== false,
  ).length;

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      const r = await messagingRepository.queue(
        clinic.id,
        patients.map((p) => p.id),
        channel,
        'toplu',
        body.trim(),
      );
      setResult(r);
      onQueued();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Mesaj kuyruğa alınamadı.');
    } finally {
      setSending(false);
    }
  };

  return (
    <BottomSheet title={`${patients.length} hastaya mesaj`} onClose={onClose}>
      {result ? (
        <View style={styles.sheetBody}>
          <View style={styles.result}>
            <Ionicons name="checkmark-circle" size={22} color={Colors.success} />
            <Text style={styles.resultText}>
              {result.queued} hastaya kuyruğa alındı
              {result.skipped > 0 ? ` · ${result.skipped} hastanın izni yok` : ''}
            </Text>
          </View>
          <ProviderNote />
          <Button label="Kapat" onPress={onClose} />
        </View>
      ) : (
        <View style={styles.sheetBody}>
          <Text style={styles.label}>Kanal</Text>
          <ChannelPicker value={channel} onChange={setChannel} />
          <Text style={styles.hint}>
            {allowed === patients.length
              ? `Seçilen hastaların hepsinin ${channelLabels[channel]} izni var.`
              : `${allowed} hastanın ${channelLabels[channel]} izni var; ${patients.length - allowed} hasta atlanacak.`}
          </Text>

          <Text style={styles.label}>Mesaj</Text>
          <TextInput
            value={body}
            onChangeText={setBody}
            multiline
            style={styles.textarea}
            accessibilityLabel="Mesaj metni"
            placeholderTextColor={Colors.textMuted}
          />
          <Text style={styles.hint}>{'{ad}'} her hastanın adıyla değişir.</Text>
          <ProviderNote />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <Button label="Vazgeç" variant="secondary" onPress={onClose} />
            <Button
              label={sending ? 'Gönderiliyor…' : 'Gönder'}
              icon="send"
              onPress={send}
              disabled={sending || !body.trim() || allowed === 0}
            />
          </View>
        </View>
      )}
    </BottomSheet>
  );
}

function formatStamp(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('tr-TR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Hasta kartı > İletişim: mesaj geçmişi ve tek hastaya mesaj */
export function PatientMessagesCard({ patient }: { patient: Patient }) {
  const { clinic, can } = useClinicSession();
  const { data: messages, loading, error, reload } = useOutbox(patient.id);
  const canSend = can('iletisim.yonet');
  const [channel, setChannel] = useState<Channel>(patient.prefs.whatsappOk ? 'whatsapp' : 'sms');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const permitted = channel === 'sms' ? patient.prefs.smsOk : patient.prefs.whatsappOk;

  const send = async () => {
    setSending(true);
    setStatus(null);
    try {
      const r = await messagingRepository.queue(
        clinic.id,
        [patient.id],
        channel,
        'manuel',
        body.trim(),
      );
      if (r.queued > 0) {
        setBody('');
        setStatus({ ok: true, text: 'Mesaj kuyruğa alındı.' });
      } else {
        setStatus({ ok: false, text: `Hastanın ${channelLabels[channel]} izni yok.` });
      }
      reload();
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : 'Mesaj kuyruğa alınamadı.' });
    } finally {
      setSending(false);
    }
  };

  // En eski üstte, sohbet gibi
  const ordered = [...messages].reverse();

  return (
    <Card title="Mesajlar">
      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : loading && messages.length === 0 ? (
        <ActivityIndicator color={Colors.primary} />
      ) : messages.length === 0 ? (
        <Text style={styles.empty}>Bu hastaya henüz mesaj gönderilmedi.</Text>
      ) : (
        <View style={styles.thread}>
          {ordered.map((m) => (
            <View key={m.id} style={styles.bubbleWrap}>
              <View style={styles.bubble}>
                <Text style={styles.bubbleText}>{m.body}</Text>
              </View>
              <View style={styles.bubbleMeta}>
                <Ionicons
                  name={m.channel === 'whatsapp' ? 'logo-whatsapp' : 'chatbox-ellipses-outline'}
                  size={13}
                  color={Colors.textMuted}
                />
                <Text style={styles.meta}>
                  {channelLabels[m.channel]} · {formatStamp(m.createdAt)}
                </Text>
                <Badge label={statusInfo[m.status].label} tone={statusInfo[m.status].tone} />
              </View>
            </View>
          ))}
        </View>
      )}

      {canSend ? (
        <View style={styles.composer}>
          <ChannelPicker
            value={channel}
            onChange={(c) => {
              setChannel(c);
              setStatus(null);
            }}
          />
          {!permitted ? (
            <View style={styles.warn}>
              <Ionicons name="lock-closed-outline" size={16} color={Colors.warning} />
              <Text style={styles.warnText}>
                Hastanın {channelLabels[channel]} izni yok. İzni Genel Bakış’taki “Formlar ve
                izinler” kartından güncelleyebilirsiniz.
              </Text>
            </View>
          ) : null}
          <TextInput
            value={body}
            onChangeText={setBody}
            multiline
            placeholder={`Merhaba ${patient.firstName}, …`}
            placeholderTextColor={Colors.textMuted}
            style={styles.textarea}
            editable={permitted}
            accessibilityLabel="Mesaj metni"
          />
          {status ? <Text style={status.ok ? styles.ok : styles.error}>{status.text}</Text> : null}
          <View style={styles.composerFoot}>
            <View style={{ flex: 1 }}>
              <ProviderNote />
            </View>
            <Button
              label={sending ? 'Gönderiliyor…' : 'Gönder'}
              icon="send"
              onPress={send}
              disabled={sending || !permitted || !body.trim()}
            />
          </View>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  sheetBody: { gap: Spacing.md },
  label: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  hint: { fontSize: 12, color: Colors.textMuted },
  channels: { flexDirection: 'row', gap: Spacing.sm },
  channel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  channelSelected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  channelText: { fontSize: 14, fontFamily: Fonts.bodyMedium, color: Colors.text },
  channelTextSelected: { color: '#FFFFFF', fontFamily: Fonts.bodySemi },
  textarea: {
    minHeight: 96,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    fontSize: 15,
    lineHeight: 21,
    color: Colors.text,
    backgroundColor: Colors.surface,
    textAlignVertical: 'top',
  },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  noteText: { flex: 1, fontSize: 12, lineHeight: 17, color: Colors.textMuted },
  error: { fontSize: 13, color: Colors.danger },
  ok: { fontSize: 13, color: Colors.success },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.successSoft,
  },
  resultText: { flex: 1, fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.success },
  empty: { fontSize: 14, color: Colors.textMuted },
  meta: { fontSize: 12, color: Colors.textMuted, fontVariant: ['tabular-nums'] },
  thread: { gap: Spacing.md },
  bubbleWrap: { alignItems: 'flex-end', gap: 4 },
  bubble: {
    maxWidth: '85%',
    backgroundColor: Colors.primarySoft,
    borderRadius: 14,
    borderBottomRightRadius: 4,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
  },
  bubbleText: { fontSize: 14, lineHeight: 20, color: Colors.text },
  bubbleMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  composer: {
    gap: Spacing.sm,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  composerFoot: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, flexWrap: 'wrap' },
  warn: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: Radius.sm,
    backgroundColor: Colors.warningSoft,
  },
  warnText: { flex: 1, fontSize: 13, lineHeight: 18, color: Colors.warning },
});
