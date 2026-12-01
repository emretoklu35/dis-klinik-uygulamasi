/**
 * Anamnez soruları: kâğıt formdaki evet/hayır sorularının ekrandaki karşılığı.
 * "Evet" işaretlenenler hastanın sağlık durumu listesine (kırmızı uyarı) yazılır.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TextField } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';

import { splitList } from './utils';

export type Anamnesis = Record<string, boolean | string | undefined>;

type Question = { key: string; label: string };

export const ANAMNESIS_GROUPS: { title: string; items: Question[] }[] = [
  {
    title: 'Hastalıklar',
    items: [
      { key: 'tansiyon', label: 'Yüksek tansiyon' },
      { key: 'kalp', label: 'Kalp hastalığı / kalp krizi' },
      { key: 'diyabet', label: 'Diyabet' },
      { key: 'astim', label: 'Astım / KOAH' },
      { key: 'kanama', label: 'Kanama / pıhtılaşma sorunu' },
      { key: 'bobrek', label: 'Böbrek hastalığı' },
      { key: 'tiroid', label: 'Tiroid hastalığı' },
      { key: 'hepatit', label: 'Hepatit B / C' },
      { key: 'hiv', label: 'HIV' },
      { key: 'tbc', label: 'Tüberküloz' },
    ],
  },
  {
    title: 'İlaç ve tedavi',
    items: [
      { key: 'kan_sulandirici', label: 'Kan sulandırıcı kullanıyor' },
      { key: 'bifosfonat', label: 'Kemik erimesi ilacı (bifosfonat)' },
      { key: 'anestezi', label: 'Anestezide sorun yaşamış' },
      { key: 'iyilesme', label: 'Yara iyileşme sorunu (keloid)' },
    ],
  },
  {
    title: 'Diğer',
    items: [
      { key: 'gebelik', label: 'Gebe' },
      { key: 'emzirme', label: 'Emziriyor' },
      { key: 'sigara', label: 'Sigara kullanıyor' },
    ],
  },
];

const ALL = ANAMNESIS_GROUPS.flatMap((g) => g.items);
const LABELS = new Set(ALL.map((q) => q.label));

export type AnamnesisValue = { answers: Anamnesis; allergies: string };

/** Kayıtlı bilgiden form değeri (eski serbest metin "Diğer"e düşer) */
export function toFormValue(m?: {
  allergies: string[];
  conditions: string[];
  anamnesis?: Anamnesis;
}): AnamnesisValue {
  const answers: Anamnesis = { ...(m?.anamnesis ?? {}) };
  const free = (m?.conditions ?? []).filter((c) => !LABELS.has(c) && !c.startsWith('İlaç: '));
  if (!answers.diger && free.length) answers.diger = free.join(', ');
  return { answers, allergies: (m?.allergies ?? []).join(', ') };
}

/** Form değerinden kaydedilecek alanlar */
export function fromFormValue(v: AnamnesisValue) {
  const yes = ALL.filter((q) => v.answers[q.key] === true).map((q) => q.label);
  const other = splitList(String(v.answers.diger ?? ''));
  const meds = String(v.answers.ilaclar ?? '').trim();
  return {
    allergies: splitList(v.allergies),
    conditions: [...yes, ...other, ...(meds ? [`İlaç: ${meds}`] : [])],
    anamnesis: Object.fromEntries(
      Object.entries(v.answers).filter(([, x]) => x !== undefined && x !== '' && x !== false),
    ) as Anamnesis,
  };
}

export function AnamnesisFields({
  value,
  onChange,
}: {
  value: AnamnesisValue;
  onChange: (v: AnamnesisValue) => void;
}) {
  const set = (key: string, x: boolean | string) =>
    onChange({ ...value, answers: { ...value.answers, [key]: x } });
  return (
    <View style={styles.wrap}>
      <TextField
        label="Alerjiler"
        value={value.allergies}
        onChangeText={(t) => onChange({ ...value, allergies: t })}
        placeholder="Ör. Penisilin, Lateks, lokal anestezik"
        hint="Birden fazlaysa virgülle ayırın. Yoksa boş bırakın."
      />
      {ANAMNESIS_GROUPS.map((g) => (
        <View key={g.title} style={styles.group}>
          <Text style={styles.groupTitle}>{g.title}</Text>
          <View style={styles.items}>
            {g.items.map((q) => {
              const on = value.answers[q.key] === true;
              return (
                <Pressable
                  key={q.key}
                  onPress={() => set(q.key, !on)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  style={[styles.item, on && styles.itemOn]}>
                  <View style={[styles.box, on && styles.boxOn]}>
                    {on ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
                  </View>
                  <Text style={[styles.itemText, on && styles.itemTextOn]}>{q.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      <TextField
        label="Düzenli kullandığı ilaçlar"
        value={String(value.answers.ilaclar ?? '')}
        onChangeText={(t) => set('ilaclar', t)}
        placeholder="Ör. Coraspin 100 mg günde 1"
      />
      <TextField
        label="Geçirdiği ameliyatlar"
        value={String(value.answers.ameliyat ?? '')}
        onChangeText={(t) => set('ameliyat', t)}
        placeholder="Ör. Bypass, 2019"
      />
      <TextField
        label="Diğer hastalıklar / notlar"
        value={String(value.answers.diger ?? '')}
        onChangeText={(t) => set('diger', t)}
        placeholder="Formda yazan diğer bilgiler"
        hint="Birden fazlaysa virgülle ayırın."
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.md },
  group: { gap: Spacing.sm },
  groupTitle: {
    fontSize: 11,
    fontFamily: Fonts.bodySemi,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: Colors.textMuted,
  },
  items: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  itemOn: { borderColor: Colors.danger, backgroundColor: Colors.dangerSoft },
  box: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#B8C3BF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: Colors.danger, borderColor: Colors.danger },
  itemText: { fontSize: 14, color: Colors.text },
  itemTextOn: { color: Colors.danger, fontFamily: Fonts.bodySemi },
});
