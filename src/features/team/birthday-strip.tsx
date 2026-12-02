/**
 * Ana Sayfa doğum günü şeridi.
 *  - Ekip arkadaşları: "Bugün X'in doğum günü" + Kutla (bir kez) + × (o gün gizle).
 *  - Doğum günü sahibi: "İyi ki doğdunuz" + kutlayanların adları.
 * Yalnızca doğum gününü paylaşmayı seçen kişi için çıkar; mesaj ya da SMS gitmez.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { useClinicSession } from '@/features/session/session-context';
import { todayKey } from '@/lib/dates';

import { possessive, teamRepository, useBirthdayToday } from './team';

/** "×" ile gizlenenler (gün + kişi); uygulama açık kaldıkça o gün geçerli */
const hidden = new Set<string>();

function joinNames(names: string[]) {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} ve ${names[names.length - 1]}`;
}

export function BirthdayStrip() {
  const { clinic } = useClinicSession();
  const { data, reload } = useBirthdayToday();
  const [, setTick] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = todayKey();

  const hide = (key: string) => {
    hidden.add(`${today}:${key}`);
    setTick((t) => t + 1);
  };
  const wish = async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      await teamRepository.wish(clinic.id, id);
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kutlama gönderilemedi.');
    } finally {
      setBusy(null);
    }
  };

  const mates = data.mates.filter((m) => !hidden.has(`${today}:${m.id}`));
  const mine = data.mine && !hidden.has(`${today}:me`) ? data.mine : null;
  if (!mine && mates.length === 0) return null;

  return (
    <View style={{ gap: Spacing.sm }}>
      {mine ? (
        <View style={[styles.strip, styles.stripMine]}>
          <View style={styles.icon}>
            <Ionicons name="gift-outline" size={20} color={Colors.primaryDeep} />
          </View>
          <View style={styles.text}>
            <Text style={styles.title}>İyi ki doğdunuz, {mine.name}!</Text>
            <Text style={styles.sub}>
              {mine.wishers.length > 0
                ? `${joinNames(mine.wishers)} sizi kutladı.`
                : 'Ekip arkadaşlarınız bugün doğum gününüzü görüyor.'}
            </Text>
          </View>
          <CloseButton label="Şeridi bugün için gizle" onPress={() => hide('me')} />
        </View>
      ) : null}
      {mates.map((m) => (
        <View key={m.id} style={styles.strip}>
          <View style={styles.icon}>
            <Ionicons name="gift-outline" size={20} color={Colors.primaryDeep} />
          </View>
          <View style={styles.text}>
            <Text style={styles.title}>Bugün {possessive(m.name)} doğum günü</Text>
            <Text style={styles.sub}>
              {m.wished
                ? 'Kutlamanız iletildi; adınız onun şeridinde görünür.'
                : 'Kutlarsanız adınız onun şeridinde görünür.'}
            </Text>
          </View>
          <Pressable
            onPress={() => wish(m.id)}
            disabled={m.wished || busy === m.id}
            accessibilityRole="button"
            accessibilityState={{ disabled: m.wished }}
            accessibilityLabel={m.wished ? 'Kutladınız' : `${m.name} kişisini kutla`}
            style={({ pressed }) => [
              styles.wish,
              m.wished && styles.wished,
              pressed && { opacity: 0.85 },
            ]}>
            <Text style={[styles.wishText, m.wished && styles.wishedText]}>
              {m.wished ? 'Kutladınız' : busy === m.id ? 'Gönderiliyor…' : 'Kutla'}
            </Text>
          </Pressable>
          <CloseButton label="Şeridi bugün için gizle" onPress={() => hide(m.id)} />
        </View>
      ))}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function CloseButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={styles.close}>
      <Ionicons name="close" size={18} color={Colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  stripMine: { backgroundColor: Colors.primarySoft, borderColor: Colors.primarySoft },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  sub: { fontSize: 13, color: Colors.textSecondary },
  wish: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.md,
    backgroundColor: Colors.primary,
  },
  wished: { backgroundColor: Colors.background },
  wishText: { fontSize: 14, fontFamily: Fonts.bodySemi, color: '#FFFFFF' },
  wishedText: { color: Colors.textSecondary },
  close: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  error: { fontSize: 13, color: Colors.danger },
});
