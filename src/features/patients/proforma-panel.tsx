/**
 * Proforma seçenek paneli: dil, belge türü, belgede görünen bölümler, notlar ve gönderme.
 * Geniş ekranda belgenin yanında, telefonda alttan açılan sayfada gösterilir.
 */

import { Platform, StyleSheet, Switch, Text, View } from 'react-native';

import { Button, Card, Chip, TextField } from '@/components/ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';

import {
  NOTE_SNIPPETS,
  SHOW_LABELS,
  type ProformaOptions,
  type ProformaShow,
} from './proforma-options';

export function ProformaPanel({
  options,
  onChange,
  onShare,
  onSaveDefault,
  busy,
  message,
}: {
  options: ProformaOptions;
  onChange: (next: ProformaOptions) => void;
  onShare: () => void;
  /** Yalnızca yönetim için verilir */
  onSaveDefault?: () => void;
  busy: boolean;
  message?: { ok: boolean; text: string } | null;
}) {
  const set = (patch: Partial<ProformaOptions>) => onChange({ ...options, ...patch });
  const setShow = (k: keyof ProformaShow, v: boolean) =>
    onChange({ ...options, show: { ...options.show, [k]: v } });
  const addSnippet = (text: string) =>
    set({ notes: options.notes.trim() ? `${options.notes.trim()}\n${text}` : text });

  return (
    <View style={{ gap: Spacing.md }}>
      <Card title="Belge">
        <Text style={styles.label}>Dil</Text>
        <View style={styles.chips}>
          <Chip
            label="Türkçe"
            selected={options.lang === 'tr'}
            onPress={() => set({ lang: 'tr' })}
          />
          <Chip
            label="English"
            selected={options.lang === 'en'}
            onPress={() => set({ lang: 'en' })}
          />
        </View>
        <Text style={styles.hint}>
          Başlıklar ve tedavi adları seçilen dilde yazılır. İngilizce adı olmayan tedaviler Ayarlar
          › Tedaviler&apos;den eklenebilir.
        </Text>
        <Text style={[styles.label, { marginTop: Spacing.sm }]}>Belge türü</Text>
        <View style={styles.chips}>
          <Chip
            label="Fiyatlı teklif"
            selected={options.priced}
            onPress={() => set({ priced: true })}
          />
          <Chip
            label="Fiyatsız tedavi planı"
            selected={!options.priced}
            onPress={() => set({ priced: false })}
          />
        </View>
      </Card>

      <Card title="Belgede görünsün">
        {SHOW_LABELS.filter((o) => options.priced || !o.priced).map((o) => (
          <View key={o.key} style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchLabel}>{o.label}</Text>
              {o.hint ? <Text style={styles.hint}>{o.hint}</Text> : null}
            </View>
            <Switch
              value={options.show[o.key]}
              onValueChange={(v) => setShow(o.key, v)}
              accessibilityLabel={o.label}
              trackColor={{ true: Colors.primary, false: Colors.border }}
              thumbColor="#FFFFFF"
            />
          </View>
        ))}
      </Card>

      <Card title="Notlar">
        <View style={styles.chips}>
          {NOTE_SNIPPETS.map((n) => (
            <Chip
              key={n.label}
              label={`+ ${n.label}`}
              onPress={() => addSnippet(options.lang === 'en' ? n.en : n.tr)}
            />
          ))}
        </View>
        <TextField
          label="Belgenin altına yazılacak not"
          value={options.notes}
          onChangeText={(notes) => set({ notes })}
          multiline
          numberOfLines={5}
          maxLength={2000}
          style={{ minHeight: 110, textAlignVertical: 'top' }}
          placeholder="Ör. fiyata dahil olanlar, ödeme planı, geçerlilik süresi"
          hint="Hazır notlar seçilen dilde eklenir; sonra düzenleyebilirsiniz."
        />
      </Card>

      <Card title="Gönder">
        <Button
          label={Platform.OS === 'web' ? 'Yazdır / PDF olarak kaydet' : "PDF'i paylaş"}
          icon={Platform.OS === 'web' ? 'print-outline' : 'share-outline'}
          onPress={onShare}
          disabled={busy}
        />
        <Text style={styles.hint}>
          {Platform.OS === 'web'
            ? 'Kaydettiğiniz PDF’i WhatsApp ya da e-postaya ekleyebilirsiniz.'
            : 'Telefonun paylaş menüsü açılır: WhatsApp, e-posta, Dosyalar…'}
        </Text>
        <Button
          label="Link ile paylaş · yakında"
          icon="link-outline"
          variant="secondary"
          onPress={() => {}}
          disabled
        />
        {onSaveDefault ? (
          <>
            <View style={styles.divider} />
            <Button
              label="Bu seçimleri klinik varsayılanı yap"
              icon="bookmark-outline"
              variant="secondary"
              onPress={onSaveDefault}
              disabled={busy}
            />
            <Text style={styles.hint}>
              Dil, belge türü, görünen bölümler ve not, yeni açılan her proformada hazır gelir.
            </Text>
          </>
        ) : null}
        {message ? (
          <Text style={[styles.hint, { color: message.ok ? Colors.success : Colors.danger }]}>
            {message.text}
          </Text>
        ) : null}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  hint: { fontSize: 12, color: Colors.textMuted, lineHeight: 17 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 40 },
  switchLabel: { fontSize: 14, color: Colors.text },
  divider: { height: 1, backgroundColor: Colors.border, marginVertical: Spacing.xs },
});
