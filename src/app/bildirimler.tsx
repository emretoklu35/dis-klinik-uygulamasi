/**
 * Bildirimler: Ana Sayfa'daki zile dokununca açılır. Kişinin kendi işiyle ilgili olaylar,
 * en yenisi üstte, güne göre gruplu. Ekran açılınca hepsi okundu sayılır; yeni gelenler
 * bu ziyarette vurgulu kalır.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import {
  markNotificationsRead,
  notificationHref,
  notificationStyle,
  timeAgo,
  useNotifications,
  type AppNotification,
} from '@/features/notifications/notifications';
import { addDays, formatDayShort, todayKey, toClinicLocal } from '@/lib/dates';

const toneStyle = {
  danger: { bg: Colors.dangerSoft, fg: Colors.danger },
  warning: { bg: Colors.warningSoft, fg: Colors.warning },
  primary: { bg: Colors.primarySoft, fg: Colors.primaryDeep },
  blue: { bg: '#E6EEFB', fg: '#1E4FBF' },
};

function dayTitle(key: string) {
  const today = todayKey();
  if (key === today) return 'Bugün';
  if (key === addDays(today, -1)) return 'Dün';
  return formatDayShort(key);
}

export default function NotificationsScreen() {
  const router = useRouter();
  const { data, loading, error } = useNotifications();
  // Okunmamış gelenler bu ziyarette vurgulu kalır (liste odaklanınca yeniden yüklenir)
  const [now] = useState(() => Date.now());
  const unreadKey = data
    .filter((n) => !n.read)
    .map((n) => n.id)
    .join(',');

  useEffect(() => {
    if (!unreadKey) return;
    markNotificationsRead(unreadKey.split(',')).catch(() => {});
  }, [unreadKey]);

  const groups: { key: string; items: AppNotification[] }[] = [];
  for (const n of data) {
    const key = toClinicLocal(n.createdAt).slice(0, 10);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(n);
    else groups.push({ key, items: [n] });
  }

  const open = (n: AppNotification) => {
    const href = notificationHref(n);
    if (href) router.push(href);
  };

  return (
    <Screen title="Bildirimler" onBack={() => router.navigate('/')}>
      {loading && data.length === 0 ? <ActivityIndicator color={Colors.primary} /> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!loading && !error && data.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="notifications-off-outline" size={22} color={Colors.textSecondary} />
          <Text style={styles.emptyText}>
            Henüz bildirim yok. Hastanız geldiğinde, randevunuz değiştiğinde ya da size görev
            atandığında burada görünür.
          </Text>
        </View>
      ) : null}

      {groups.map((g) => (
        <View key={g.key} style={{ gap: Spacing.sm }}>
          <Text style={styles.day}>{dayTitle(g.key)}</Text>
          {g.items.map((n) => {
            const st = notificationStyle[n.kind] ?? notificationStyle.gorev;
            const tone = toneStyle[st.tone];
            const isNew = !n.read;
            const href = notificationHref(n);
            return (
              <Pressable
                key={n.id}
                onPress={() => open(n)}
                disabled={!href}
                accessibilityRole={href ? 'button' : undefined}
                accessibilityLabel={`${isNew ? 'Yeni: ' : ''}${n.title}. ${n.body}`}
                style={({ pressed }) => [
                  styles.card,
                  isNew && styles.cardNew,
                  pressed && { opacity: 0.75 },
                ]}>
                <View style={[styles.icon, { backgroundColor: tone.bg }]}>
                  <Ionicons name={st.icon} size={20} color={tone.fg} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <View style={styles.titleRow}>
                    <Text style={styles.title} numberOfLines={1}>
                      {n.title}
                    </Text>
                    {isNew ? <View style={styles.dot} /> : null}
                  </View>
                  <Text style={styles.body}>{n.body}</Text>
                  <View style={styles.timeRow}>
                    <Ionicons name="time-outline" size={13} color={Colors.textMuted} />
                    <Text style={styles.time}>{timeAgo(n.createdAt, now)}</Text>
                  </View>
                </View>
                {href ? (
                  <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  error: { fontSize: 14, color: Colors.danger },
  empty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
  },
  emptyText: { flex: 1, fontSize: 14, color: Colors.textSecondary, lineHeight: 20 },
  day: {
    fontSize: 13,
    fontFamily: Fonts.bodySemi,
    color: Colors.textSecondary,
    marginTop: Spacing.sm,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  cardNew: { borderColor: Colors.primary, backgroundColor: '#F2FAF8' },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flexShrink: 1, fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.primary },
  body: { fontSize: 14, color: Colors.textSecondary, lineHeight: 20 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  time: { fontSize: 12, color: Colors.textMuted },
});
