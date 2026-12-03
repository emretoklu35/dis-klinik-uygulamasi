/**
 * Ayarlar › Ekip.
 *  - Yönetim (uye.yonet): ekip listesi, kişi kartı (iş bilgileri, roller, pasife alma),
 *    izinler (onay bekleyenler, bakiyeler, kişinin izin hesabı, aylık çizelge),
 *    "Kim ne görür" tablosu ve kendi profili.
 *  - Diğer çalışanlar: ekip rehberi, bu ayın doğum günleri, Profilim ve İzinlerim.
 */

import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { useLeaves } from '@/features/appointments/leaves';
import { useHolidays, useLeaveBalances } from '@/features/team/annual-leave';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card, CenteredMessage, Grid, gridItem, Screen, Segmented } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { useClinicSession } from '@/features/session/session-context';
import {
  AccessMatrix,
  BirthdaysThisMonth,
  DirectoryList,
  groupMembers,
  MyProfileCard,
  PersonCard,
  TeamList,
} from '@/features/team/components';
import {
  BalanceList,
  LeaveCalendar,
  MyLeaveCard,
  PendingLeaves,
  PersonLeave,
} from '@/features/team/leave-components';
import {
  emptyProfile,
  useProfiles,
  useRolePermissions,
  useTeamDirectory,
  type TeamMember,
} from '@/features/team/team';
import type { LeaveBalance } from '@/features/team/annual-leave';

type Tab = 'ekip' | 'izin' | 'yetki' | 'profil';

function summary(members: TeamMember[]) {
  const active = members.filter((m) => m.status === 'aktif');
  const doctors = active.filter((m) => m.roles.includes('hekim')).length;
  const onLeave = active.filter((m) => m.today === 'izinli').length;
  const passive = members.length - active.length;
  return [
    `${active.length} kişi`,
    `${doctors} hekim`,
    onLeave ? `bugün ${onLeave} kişi izinli` : null,
    passive ? `${passive} pasif` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export default function TeamScreen() {
  const { can, member } = useClinicSession();
  const admin = can('uye.yonet');
  const team = useTeamDirectory();
  const profiles = useProfiles();
  const balances = useLeaveBalances();
  const { bolum } = useLocalSearchParams<{ bolum?: string }>();
  const [tab, setTab] = useState<Tab>(bolum === 'izin' ? 'izin' : 'ekip');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const myProfile = profiles.data ? (profiles.data[member.id] ?? emptyProfile(member.id)) : null;
  const myCard = myProfile ? (
    <MyProfileCard
      key={member.id}
      initial={myProfile}
      onSaved={() => {
        team.reload();
        balances.reload();
      }}
    />
  ) : null;
  const myBalance = balances.data?.find((b) => b.memberId === member.id) ?? null;
  const myLeave = balances.data ? (
    <MyLeaveCard balance={myBalance} reload={balances.reload} />
  ) : null;

  if (team.error) {
    return (
      <Screen inStack>
        <CenteredMessage icon="cloud-offline-outline" title={team.error} />
      </Screen>
    );
  }

  if (!admin) {
    return (
      <Screen inStack>
        <Text style={styles.lead}>
          Kim hangi görevde, bugün klinikte mi, iş telefonu ne; buradan görebilirsiniz.
        </Text>
        <Grid>
          <View style={[gridItem, { gap: Spacing.lg }]}>
            <DirectoryList members={team.data.filter((m) => m.status === 'aktif')} />
            <BirthdaysThisMonth members={team.data} />
          </View>
          <View style={[gridItem, { gap: Spacing.lg }]}>
            {myLeave}
            {myCard}
          </View>
        </Grid>
      </Screen>
    );
  }

  const selected =
    team.data.find((m) => m.id === selectedId) ?? groupMembers(team.data)[0]?.list[0] ?? null;
  const selectedProfile =
    selected && profiles.data ? (profiles.data[selected.id] ?? emptyProfile(selected.id)) : null;

  return (
    <Screen inStack>
      <View style={styles.headRow}>
        <Text style={[styles.lead, { flex: 1 }]}>{summary(team.data)}</Text>
        <Button
          label="Kişi davet et · yakında"
          icon="person-add-outline"
          variant="secondary"
          disabled
          onPress={() => {}}
        />
      </View>
      <Segmented
        label="Bölüm"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'ekip', label: 'Ekip' },
          { value: 'izin', label: 'İzinler' },
          { value: 'yetki', label: 'Kim ne görür' },
          { value: 'profil', label: 'Profilim' },
        ]}
      />
      {tab === 'ekip' ? (
        <Grid>
          <View style={gridItem}>
            <TeamList
              members={team.data}
              selectedId={selected?.id ?? null}
              onSelect={setSelectedId}
            />
          </View>
          <View style={[gridItem, { flexBasis: 420 }]}>
            {selected && selectedProfile ? (
              <PersonCard
                key={selected.id}
                person={selected}
                profile={selectedProfile}
                onChanged={() => {
                  team.reload();
                  profiles.reload();
                  balances.reload();
                }}
              />
            ) : (
              <Card>
                <Text style={styles.lead}>Bir kişi seçin.</Text>
              </Card>
            )}
          </View>
        </Grid>
      ) : tab === 'izin' ? (
        <LeaveAdmin
          members={team.data}
          balances={balances.data ?? []}
          reloadBalances={() => {
            balances.reload();
            team.reload();
          }}
        />
      ) : tab === 'yetki' ? (
        <RoleMatrix />
      ) : (
        <Grid>
          <View style={[gridItem, { gap: Spacing.lg }]}>
            {myLeave}
            <BirthdaysThisMonth members={team.data} />
          </View>
          <View style={gridItem}>{myCard}</View>
        </Grid>
      )}
    </Screen>
  );
}

function LeaveAdmin({
  members,
  balances,
  reloadBalances,
}: {
  members: TeamMember[];
  balances: LeaveBalance[];
  reloadBalances: () => void;
}) {
  const leaves = useLeaves();
  const holidays = useHolidays();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const active = balances.filter((b) => b.active);
  const selected = active.find((b) => b.memberId === selectedId) ?? active[0] ?? null;
  const pendingByMember = new Map<string, number>();
  for (const l of leaves.data) {
    if (l.status === 'bekliyor') {
      pendingByMember.set(l.memberId, (pendingByMember.get(l.memberId) ?? 0) + 1);
    }
  }
  const changed = (text?: string) => {
    if (text) setFlash(text);
    leaves.reload();
    reloadBalances();
    setVersion((v) => v + 1);
  };

  return (
    <View style={{ gap: Spacing.lg }}>
      {flash ? <Text style={styles.flash}>{flash}</Text> : null}
      <PendingLeaves leaves={leaves.data} members={members} balances={balances} onDone={changed} />
      <Grid>
        <View style={gridItem}>
          <BalanceList
            balances={balances}
            pendingByMember={pendingByMember}
            selectedId={selected?.memberId ?? null}
            onSelect={setSelectedId}
          />
        </View>
        <View style={[gridItem, { flexBasis: 420 }]}>
          {selected ? (
            <PersonLeave
              // Talep onaylanınca geçmiş ve ayarlar güncel bakiyeyle yeniden açılır
              key={`${selected.memberId}:${version}`}
              balance={selected}
              holidays={holidays.data}
              onChanged={changed}
            />
          ) : null}
        </View>
      </Grid>
      <LeaveCalendar members={members} holidays={holidays.data} version={version} />
    </View>
  );
}

function RoleMatrix() {
  const { data, error } = useRolePermissions();
  if (error) return <CenteredMessage icon="cloud-offline-outline" title={error} />;
  return <AccessMatrix permissions={data} />;
}

const styles = StyleSheet.create({
  lead: { fontSize: 14, color: Colors.textSecondary, lineHeight: 20 },
  flash: {
    fontSize: 14,
    color: '#FFFFFF',
    backgroundColor: Colors.ink,
    borderRadius: 12,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
  },
  headRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.md,
  },
});
