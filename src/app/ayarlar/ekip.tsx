/**
 * Ayarlar › Ekip.
 *  - Yönetim (uye.yonet): paket ve doluluk, kişi davet et, ekip listesi, kişi kartı
 *    (iş bilgileri, roller, pasife alma), "Kim ne görür" tablosu ve kendi profili.
 *  - Diğer çalışanlar: ekip rehberi, bu ayın doğum günleri ve Profilim.
 * İzinler (bakiye, talep, onay, çizelge) tek yerde: İzinler ekranı.
 */

import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Card, CenteredMessage, Grid, gridItem, Screen, Segmented } from '@/components/ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { useClinicSession } from '@/features/session/session-context';
import { InviteSheet, PlanUsageCard } from '@/features/subscription/components';
import { useSubscription } from '@/features/subscription/subscription';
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

/** İzinler artık ayrı ekranda; Ekip'ten oraya kısa yol */
function LeavesLink() {
  return (
    <Pressable
      onPress={() => router.push('/izinler')}
      accessibilityRole="link"
      style={({ pressed }) => [styles.leaveLink, pressed && { opacity: 0.8 }]}>
      <Ionicons name="airplane-outline" size={20} color={Colors.primaryDeep} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.leaveLinkTitle}>İzinler</Text>
        <Text style={styles.lead}>Bakiye, izin iste, onaylar ve ekibin izin çizelgesi</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
    </Pressable>
  );
}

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
  const plan = useSubscription();
  const [inviting, setInviting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const myProfile = profiles.data ? (profiles.data[member.id] ?? emptyProfile(member.id)) : null;
  const myCard = myProfile ? (
    <MyProfileCard key={member.id} initial={myProfile} onSaved={() => team.reload()} />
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
            <LeavesLink />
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
          label="Kişi davet et"
          icon="person-add-outline"
          onPress={() => {
            setNotice(null);
            setInviting(true);
          }}
        />
      </View>
      {notice ? (
        <View style={styles.notice} accessibilityRole="alert">
          <Ionicons name="checkmark-circle" size={18} color={Colors.success} />
          <Text style={[styles.lead, { flex: 1, color: Colors.text }]}>{notice}</Text>
          <Pressable onPress={() => setNotice(null)} accessibilityLabel="Kapat" hitSlop={8}>
            <Ionicons name="close" size={18} color={Colors.textSecondary} />
          </Pressable>
        </View>
      ) : null}
      {plan.data ? <PlanUsageCard sub={plan.data} onChanged={plan.reload} /> : null}
      {inviting ? (
        <InviteSheet
          sub={plan.data}
          onClose={() => setInviting(false)}
          onDone={(text) => {
            setInviting(false);
            setNotice(text);
            team.reload();
            profiles.reload();
            plan.reload();
          }}
        />
      ) : null}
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
                  plan.reload();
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
        <Grid>
          <View style={[gridItem, { gap: Spacing.lg }]}>
            <LeavesLink />
            <BirthdaysThisMonth members={team.data} />
          </View>
          <View style={gridItem}>{myCard}</View>
        </Grid>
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
  leaveLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  leaveLinkTitle: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: 12,
    backgroundColor: Colors.successSoft,
  },
  headRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.md,
  },
});
