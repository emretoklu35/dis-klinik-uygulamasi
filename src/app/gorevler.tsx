import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, Card, CenteredMessage, Screen } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTabRootBack } from '@/hooks/use-home-back';
import { LabJobsBoard } from '@/features/lab/lab-board';
import { useClinicSession } from '@/features/session/session-context';
import { CallsTab } from '@/features/tasks/calls-tab';
import { ManagerTab } from '@/features/tasks/manager-tab';
import { NewTaskSheet } from '@/features/tasks/new-task-sheet';
import { TaskRow } from '@/features/tasks/task-row';
import { GroupedTasks, TodayTab, useTaskToggle } from '@/features/tasks/today-tab';
import { useTasks } from '@/features/tasks/tasks';

type IconName = ComponentProps<typeof Ionicons>['name'];
type TabKey = 'gunum' | 'aranacaklar' | 'verdiklerim' | 'tumu' | 'laboratuvar' | 'takip';

const TAB_INFO: Record<TabKey, { label: string; icon: IconName }> = {
  gunum: { label: 'Günüm', icon: 'sunny-outline' },
  aranacaklar: { label: 'Aranacaklar', icon: 'call-outline' },
  verdiklerim: { label: 'Verdiklerim', icon: 'paper-plane-outline' },
  tumu: { label: 'Tüm görevler', icon: 'list-outline' },
  laboratuvar: { label: 'Laboratuvar', icon: 'flask-outline' },
  takip: { label: 'Takip', icon: 'analytics-outline' },
};

export default function TasksScreen() {
  const onBack = useTabRootBack();
  const router = useRouter();
  const params = useLocalSearchParams<{ sekme?: string }>();
  const { roles, can } = useClinicSession();
  const isManager = roles.includes('sahip') || roles.includes('yonetici');
  const isDoctor = roles.includes('hekim');
  const isFront = roles.includes('resepsiyonist');

  const tabs: TabKey[] = ['gunum'];
  if ((isFront || isManager) && can('randevu.yaz') && can('hasta.temel.oku'))
    tabs.push('aranacaklar');
  if (isDoctor || isManager) tabs.push('verdiklerim');
  tabs.push('tumu');
  if (can('lab.takip')) tabs.push('laboratuvar');
  if (can('denetim.oku')) tabs.push('takip');

  const fallback: TabKey = isFront && !isManager ? 'aranacaklar' : 'gunum';
  const requested = params.sekme as TabKey | undefined;
  const tab: TabKey =
    requested && tabs.includes(requested)
      ? requested
      : tabs.includes(fallback)
        ? fallback
        : 'gunum';

  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const pick = (t: TabKey) => router.setParams({ sekme: t });

  return (
    <Screen
      title="Görevler"
      onBack={onBack}
      subtitle="Herkes kendi işini görür; yönetim tüm kliniği"
      headerRight={
        can('gorev.yaz') ? (
          <Button label="Yeni görev" icon="add" onPress={() => setAdding(true)} />
        ) : undefined
      }>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabs}
        accessibilityRole="tablist">
        {tabs.map((t) => {
          const on = t === tab;
          return (
            <Pressable
              key={t}
              onPress={() => pick(t)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={[styles.tab, on && styles.tabOn]}>
              <Ionicons
                name={TAB_INFO[t].icon}
                size={17}
                color={on ? '#FFFFFF' : Colors.textSecondary}
              />
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{TAB_INFO[t].label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {notice ? (
        <View style={styles.notice} accessibilityRole="alert">
          <Ionicons name="checkmark-circle" size={18} color={Colors.success} />
          <Text style={styles.noticeText}>{notice}</Text>
          <Pressable onPress={() => setNotice(null)} accessibilityLabel="Kapat" hitSlop={8}>
            <Ionicons name="close" size={18} color={Colors.textSecondary} />
          </Pressable>
        </View>
      ) : null}

      <View key={`${tab}-${version}`}>
        {tab === 'gunum' ? <TodayTab /> : null}
        {tab === 'aranacaklar' ? <CallsTab /> : null}
        {tab === 'verdiklerim' ? <GivenTab /> : null}
        {tab === 'tumu' ? <AllTab /> : null}
        {tab === 'laboratuvar' ? <LabJobsBoard /> : null}
        {tab === 'takip' ? <ManagerTab /> : null}
      </View>

      {adding ? (
        <NewTaskSheet
          onClose={() => setAdding(false)}
          onCreated={(name) => {
            setAdding(false);
            setNotice(
              name ? `Görev verildi: ${name} listesinde görecek.` : 'Görev listenize eklendi.',
            );
            setVersion((v) => v + 1);
          }}
        />
      ) : null}
    </Screen>
  );
}

/** Hekim ve yönetimin başkalarına verdiği görevler */
function GivenTab() {
  const { member } = useClinicSession();
  const { data, loading, error, reload } = useTasks();
  const { toggle, apply, error: actionError } = useTaskToggle(reload);
  const given = apply(data).filter(
    (t) => t.assignedById === member.id && t.assigneeId !== member.id,
  );
  const open = given.filter((t) => !t.done);
  const done = given.filter((t) => t.done).slice(0, 15);

  if (error) return <CenteredMessage icon="alert-circle-outline" title={error} />;
  if (loading && data.length === 0) return <ActivityIndicator color={Colors.primary} />;
  return (
    <View style={styles.stack}>
      <Card title={`Bekleyen · ${open.length}`}>
        <GroupedTasks
          tasks={open}
          onToggle={toggle}
          show="assignee"
          empty="Verdiğiniz ve bekleyen görev yok. Hastanın sayfasındaki “Hızlı görev” ile tek dokunuşta görev verebilirsiniz."
        />
        {actionError ? <Text style={styles.error}>{actionError}</Text> : null}
      </Card>
      {done.length ? (
        <Card title="Son tamamlananlar">
          {done.map((t) => (
            <TaskRow key={t.id} task={t} onToggle={toggle} canComplete={false} show="assignee" />
          ))}
        </Card>
      ) : null}
    </View>
  );
}

/** Klinikteki tüm açık görevler (yalnızca yetkisi olan tamamlayabilir) */
function AllTab() {
  const { data, loading, error, reload } = useTasks();
  const { toggle, apply, error: actionError } = useTaskToggle(reload);
  const open = apply(data).filter((t) => !t.done);
  if (error) return <CenteredMessage icon="alert-circle-outline" title={error} />;
  if (loading && data.length === 0) return <ActivityIndicator color={Colors.primary} />;
  return (
    <Card title={`Açık görevler · ${open.length}`}>
      <GroupedTasks tasks={open} onToggle={toggle} show="assignee" empty="Açık görev yok." />
      {actionError ? <Text style={styles.error}>{actionError}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  tabs: { gap: Spacing.sm, paddingBottom: 2 },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 40,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  tabOn: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  tabText: { fontSize: 14, fontFamily: Fonts.bodyMedium, color: Colors.textSecondary },
  tabTextOn: { color: '#FFFFFF', fontFamily: Fonts.bodySemi },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.successSoft,
  },
  noticeText: { flex: 1, fontSize: 14, color: Colors.text },
  stack: { gap: Spacing.lg },
  error: { fontSize: 13, color: Colors.danger, marginTop: 4 },
});
