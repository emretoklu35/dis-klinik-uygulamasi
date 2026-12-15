/**
 * İzinler: tüm ekibin izinleri tek ekranda.
 *  - Herkes: İzinlerim (bakiye, izin iste, geçmiş), yaklaşan izinler ve aylık çizelge.
 *    Ekip arkadaşının izin türü görünmez; yalnızca "izinli" yazar.
 *  - Hekim: izin isterken "Saat aralığı" (kapalı saat) seçebilir; izne denk gelen randevuları görür.
 *  - Yönetim: onay bekleyen talepler (hekim talebinde etkilenecek randevular), bakiyeler,
 *    kişinin izin hesabı ve "Adına izin gir".
 */

import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Card, CenteredMessage, Grid, gridItem, Screen, Segmented } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTabRootBack } from '@/hooks/use-home-back';
import { leaveRangeLabel, leaveReasonLabels, useLeaves } from '@/features/appointments/leaves';
import { useClinicSession } from '@/features/session/session-context';
import { useHolidays, useLeaveBalances } from '@/features/team/annual-leave';
import { Avatar } from '@/features/team/components';
import {
  BalanceList,
  LeaveCalendar,
  MyLeaveCard,
  PendingLeaves,
  PersonLeave,
} from '@/features/team/leave-components';
import { useTeamDirectory } from '@/features/team/team';
import { todayKey } from '@/lib/dates';

type Tab = 'onay' | 'bakiye' | 'cizelge' | 'benim';

export default function LeavesScreen() {
  const onBack = useTabRootBack(true);
  const { member, can } = useClinicSession();
  const approver = can('klinik.yonet');
  const manager = can('uye.yonet');
  const admin = approver || manager;
  const team = useTeamDirectory();
  const balances = useLeaveBalances();
  const leaves = useLeaves();
  const holidays = useHolidays();
  const [tab, setTab] = useState<Tab>(approver ? 'onay' : manager ? 'bakiye' : 'benim');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  // Onay/kayıt sonrası kişi kartı ve çizelge güncel veriyle yeniden açılır
  const [version, setVersion] = useState(0);

  const changed = (text?: string) => {
    if (text) setFlash(text);
    leaves.reload();
    balances.reload();
    setVersion((v) => v + 1);
  };

  const today = todayKey();
  const members = team.data;
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? 'Çalışan';
  const myBalance = balances.data?.find((b) => b.memberId === member.id) ?? null;
  const upcoming = leaves.data.filter((l) => l.status === 'onaylandi' && l.lastDay >= today);
  const pendingCount = leaves.data.filter((l) => l.status === 'bekliyor').length;

  const myLeave = balances.data ? (
    <MyLeaveCard balance={myBalance} reload={() => changed()} />
  ) : (
    <Card title="İzinlerim">
      <Text style={styles.hint}>Yükleniyor…</Text>
    </Card>
  );
  const upcomingCard = (
    <Card title="Yaklaşan izinler">
      {upcoming.length === 0 ? (
        <Text style={styles.hint}>{leaves.loading ? 'Yükleniyor…' : 'Yaklaşan izin yok.'}</Text>
      ) : (
        upcoming.slice(0, 12).map((l) => (
          <View key={l.id} style={styles.upRow}>
            <Avatar name={nameOf(l.memberId)} size={32} memberId={l.memberId} zoomable />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.label} numberOfLines={1}>
                {l.memberId === member.id ? 'Siz' : nameOf(l.memberId)}
              </Text>
              <Text style={styles.hint}>
                {leaveRangeLabel(l)} · {leaveReasonLabels[l.reason]}
              </Text>
            </View>
          </View>
        ))
      )}
    </Card>
  );
  const calendar = <LeaveCalendar members={members} holidays={holidays.data} version={version} />;

  const error = team.error ?? leaves.error;

  return (
    <Screen
      title="İzinler"
      onBack={onBack}
      subtitle={
        admin
          ? 'Talepleri yanıtlayın, bakiyeleri ve izin çizelgesini görün'
          : 'İzin isteyin, bakiyenizi ve ekibin izin çizelgesini görün'
      }>
      {flash ? (
        <View style={styles.flash}>
          <Text style={styles.flashText}>{flash}</Text>
          <Pressable onPress={() => setFlash(null)} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.flashClose}>Kapat</Text>
          </Pressable>
        </View>
      ) : null}
      {error ? (
        <Card>
          <CenteredMessage icon="cloud-offline-outline" title={error} />
        </Card>
      ) : null}

      {!admin ? (
        <>
          <Grid>
            <View style={gridItem}>{myLeave}</View>
            <View style={gridItem}>{upcomingCard}</View>
          </Grid>
          {calendar}
        </>
      ) : (
        <>
          <Segmented
            label="Bölüm"
            value={tab}
            onChange={setTab}
            options={[
              ...(approver
                ? [
                    {
                      value: 'onay' as const,
                      label: pendingCount ? `Talepler (${pendingCount})` : 'Talepler',
                    },
                  ]
                : []),
              ...(manager ? [{ value: 'bakiye' as const, label: 'Bakiyeler' }] : []),
              { value: 'cizelge', label: 'Çizelge' },
              { value: 'benim', label: 'İzinlerim' },
            ]}
          />
          {tab === 'onay' ? (
            <Grid>
              <View style={[gridItem, { flexBasis: 420 }]}>
                <PendingLeaves
                  leaves={leaves.data}
                  members={members}
                  balances={balances.data ?? []}
                  onDone={changed}
                />
              </View>
              <View style={gridItem}>{upcomingCard}</View>
            </Grid>
          ) : tab === 'bakiye' ? (
            <BalanceTab
              balances={balances.data ?? []}
              leaves={leaves.data}
              selectedId={selectedId}
              onSelect={setSelectedId}
              holidays={holidays.data}
              version={version}
              onChanged={changed}
            />
          ) : tab === 'cizelge' ? (
            calendar
          ) : (
            <Grid>
              <View style={gridItem}>{myLeave}</View>
              <View style={gridItem}>{upcomingCard}</View>
            </Grid>
          )}
        </>
      )}
    </Screen>
  );
}

function BalanceTab({
  balances,
  leaves,
  selectedId,
  onSelect,
  holidays,
  version,
  onChanged,
}: {
  balances: NonNullable<ReturnType<typeof useLeaveBalances>['data']>;
  leaves: ReturnType<typeof useLeaves>['data'];
  selectedId: string | null;
  onSelect: (id: string) => void;
  holidays: ReturnType<typeof useHolidays>['data'];
  version: number;
  onChanged: (text?: string) => void;
}) {
  const active = balances.filter((b) => b.active);
  const selected = active.find((b) => b.memberId === selectedId) ?? active[0] ?? null;
  const pendingByMember = new Map<string, number>();
  for (const l of leaves) {
    if (l.status === 'bekliyor') {
      pendingByMember.set(l.memberId, (pendingByMember.get(l.memberId) ?? 0) + 1);
    }
  }
  return (
    <Grid>
      <View style={gridItem}>
        <BalanceList
          balances={balances}
          pendingByMember={pendingByMember}
          selectedId={selected?.memberId ?? null}
          onSelect={onSelect}
        />
      </View>
      <View style={[gridItem, { flexBasis: 420 }]}>
        {selected ? (
          <PersonLeave
            key={`${selected.memberId}:${version}`}
            balance={selected}
            holidays={holidays}
            onChanged={onChanged}
          />
        ) : null}
      </View>
    </Grid>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 13, color: Colors.textSecondary, lineHeight: 19 },
  label: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  upRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#F0F3F2',
  },
  flash: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.ink,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
  },
  flashText: { flex: 1, fontSize: 14, color: '#FFFFFF' },
  flashClose: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.mint },
});
