/**
 * Ayarlar › Ekip.
 *  - Yönetim (uye.yonet): ekip listesi, kişi kartı (iş bilgileri, roller, pasife alma),
 *    "Kim ne görür" tablosu ve kendi profili.
 *  - Diğer çalışanlar: ekip rehberi, bu ayın doğum günleri ve Profilim.
 */

import { useState } from 'react';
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
  emptyProfile,
  useProfiles,
  useRolePermissions,
  useTeamDirectory,
  type TeamMember,
} from '@/features/team/team';

type Tab = 'ekip' | 'yetki' | 'profil';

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
  const [tab, setTab] = useState<Tab>('ekip');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const myProfile = profiles.data ? (profiles.data[member.id] ?? emptyProfile(member.id)) : null;
  const myCard = myProfile ? (
    <MyProfileCard key={member.id} initial={myProfile} onSaved={team.reload} />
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
          </View>
          <View style={[gridItem, { gap: Spacing.lg }]}>
            <BirthdaysThisMonth members={team.data} />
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
                }}
              />
            ) : (
              <Card>
                <Text style={styles.lead}>Bir kişi seçin.</Text>
              </Card>
            )}
          </View>
        </Grid>
      ) : tab === 'yetki' ? (
        <RoleMatrix />
      ) : (
        <View style={{ gap: Spacing.lg }}>
          {myCard}
          <BirthdaysThisMonth members={team.data} />
        </View>
      )}
    </Screen>
  );
}

function RoleMatrix() {
  const { data, error } = useRolePermissions();
  if (error) return <CenteredMessage icon="cloud-offline-outline" title={error} />;
  return <AccessMatrix permissions={data} />;
}

const styles = StyleSheet.create({
  lead: { fontSize: 14, color: Colors.textSecondary, lineHeight: 20 },
  headRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.md,
  },
});
