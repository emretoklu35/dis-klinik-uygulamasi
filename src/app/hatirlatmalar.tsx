/**
 * Onay ve Hatırlatmalar: Ana Sayfa'daki şeride dokununca açılır.
 * Kişinin onayını bekleyen işler üstte, hatırlatmalar altta. Bir iş bitince listeden düşer.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { markLeavesSeen } from '@/features/appointments/leaves';
import { InboxList, useInboxItems, type InboxItem } from '@/features/flow/home-panels';

export default function RemindersScreen() {
  const router = useRouter();
  const { items, loading } = useInboxItems();
  const approvals = items.filter((i) => i.kind === 'onay');
  const reminders = items.filter((i) => i.kind === 'hatirlatma');

  // Bilgi niteliğindeki maddeler (izin yanıtı) bu ekranda bir kez görülünce düşer:
  // şimdi listede kalır, bir sonraki açılışta ve Ana Sayfa şeridinde artık çıkmaz.
  const seenKey = items
    .map((i) => i.leaveId)
    .filter(Boolean)
    .join(',');
  useEffect(() => {
    if (seenKey) markLeavesSeen(seenKey.split(',')).catch(() => {});
  }, [seenKey]);

  return (
    <Screen title="Onay ve Hatırlatmalar" onBack={() => router.navigate('/')}>
      {loading && items.length === 0 ? <ActivityIndicator color={Colors.primary} /> : null}
      {!loading && items.length === 0 ? (
        <View style={styles.allGood}>
          <Ionicons name="checkmark-circle" size={22} color={Colors.success} />
          <Text style={styles.allGoodText}>Her şey yolunda; bekleyen iş yok.</Text>
        </View>
      ) : null}
      <Group
        title="Onayınızı bekleyenler"
        hint="Siz yanıtlamadan ilerlemeyen işler"
        items={approvals}
        count={approvals.reduce((t, i) => t + i.n, 0)}
        strong
      />
      <Group
        title="Hatırlatmalar"
        hint="Gözden kaçmaması gerekenler"
        items={reminders}
        count={reminders.length}
      />
      {items.length > 0 ? (
        <View style={styles.note}>
          <Ionicons name="information-circle-outline" size={18} color={Colors.textSecondary} />
          <Text style={styles.noteText}>
            Bir iş tamamlanınca listeden kendiliğinden düşer; yalnızca bilgi veren maddeler (ör.
            izin yanıtı) bir kez görülünce düşer. Liste boşalınca Ana Sayfa&apos;daki şerit de
            kaybolur.
          </Text>
        </View>
      ) : null}
    </Screen>
  );
}

function Group({
  title,
  hint,
  items,
  count,
  strong = false,
}: {
  title: string;
  hint: string;
  items: InboxItem[];
  count: number;
  strong?: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <View style={styles.group}>
      <View style={styles.groupHead}>
        <Text style={styles.groupTitle}>{title}</Text>
        <View style={[styles.count, strong && { backgroundColor: Colors.warning }]}>
          <Text style={[styles.countText, strong && { color: '#FFFFFF' }]}>{count}</Text>
        </View>
      </View>
      <Text style={styles.hint}>{hint}</Text>
      <InboxList items={items} />
    </View>
  );
}

const styles = StyleSheet.create({
  allGood: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: Spacing.md },
  allGoodText: { fontSize: 15, color: Colors.textSecondary },
  group: { gap: Spacing.sm },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  groupTitle: { fontSize: 18, fontFamily: Fonts.headingSemi, color: Colors.text },
  count: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.border,
  },
  countText: {
    fontSize: 12,
    fontFamily: Fonts.bodyBold,
    color: Colors.text,
    fontVariant: ['tabular-nums'],
  },
  hint: { fontSize: 13, color: Colors.textSecondary, marginTop: -4 },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: Spacing.md,
    borderRadius: 14,
    backgroundColor: '#E6EBE9',
  },
  noteText: { flex: 1, fontSize: 13, color: Colors.textSecondary },
});
