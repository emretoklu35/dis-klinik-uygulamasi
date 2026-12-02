/**
 * Ekip ekranının parçaları: rehber kartları, doğum günleri, Profilim, kişi kartı, kim ne görür.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { Badge, Button, Card, Chip, Divider, TextField, type BadgeTone } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { roleLabels, useClinicSession, type ClinicRole } from '@/features/session/session-context';
import { formatDateInput, parseDateInput, todayKey } from '@/lib/dates';

import {
  accessLabels,
  accessOf,
  CAPABILITIES,
  daysInMonth,
  initialsOf,
  monthNames,
  teamRepository,
  TEAM_ROLES,
  todayStateLabels,
  type Access,
  type MemberProfile,
  type TeamMember,
  type TodayState,
} from './team';

const stateTone: Record<TodayState, BadgeTone> = {
  calisiyor: 'success',
  izinli: 'warning',
  calismiyor: 'muted',
  pasif: 'danger',
};

export function Avatar({
  name,
  size = 40,
  muted,
}: {
  name: string;
  size?: number;
  muted?: boolean;
}) {
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2 },
        muted && { backgroundColor: Colors.background },
      ]}>
      <Text
        style={[
          styles.avatarText,
          { fontSize: size * 0.36 },
          muted && { color: Colors.textMuted },
        ]}>
        {initialsOf(name)}
      </Text>
    </View>
  );
}

export function StatusBadge({ state }: { state: TodayState }) {
  return <Badge label={todayStateLabels[state]} tone={stateTone[state]} />;
}

export function rolesLabel(roles: ClinicRole[]) {
  return TEAM_ROLES.filter((r) => roles.includes(r))
    .map((r) => roleLabels[r])
    .join(' · ');
}

function SwitchRow({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.switchRow}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.hint}>{hint}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={label}
        trackColor={{ true: Colors.primary, false: Colors.border }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoLine}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} selectable>
        {value}
      </Text>
    </View>
  );
}

function Message({ msg }: { msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null;
  return (
    <Text style={[styles.msg, { color: msg.ok ? Colors.success : Colors.danger }]}>{msg.text}</Text>
  );
}

// ----------------------------------------------------------------------------
// Rehber (çalışan gözünden)
// ----------------------------------------------------------------------------
export function DirectoryList({ members }: { members: TeamMember[] }) {
  const atWork = members.filter((m) => m.today === 'calisiyor').length;
  return (
    <Card title="Ekip">
      <Text style={styles.hint}>
        {members.length} kişi · bugün {atWork} kişi klinikte. Cep telefonu yalnızca paylaşmayı
        seçenlerde görünür.
      </Text>
      {members.map((m, i) => (
        <View key={m.id}>
          {i > 0 ? <Divider /> : null}
          <View style={styles.personRow}>
            <Avatar name={m.name} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={styles.label} numberOfLines={1}>
                {m.name}
                {m.isMe ? <Text style={styles.me}> · siz</Text> : null}
              </Text>
              <Text style={styles.hint} numberOfLines={2}>
                {[rolesLabel(m.roles), m.title].filter(Boolean).join(' · ')}
              </Text>
              {m.workPhone || m.mobile ? (
                <Text style={styles.phone} selectable>
                  {[m.workPhone, m.mobile ? `Cep ${m.mobile}` : null].filter(Boolean).join('   ')}
                </Text>
              ) : null}
            </View>
            <StatusBadge state={m.today} />
          </View>
        </View>
      ))}
    </Card>
  );
}

export function BirthdaysThisMonth({ members }: { members: TeamMember[] }) {
  const month = Number(todayKey().slice(5, 7));
  const list = members
    .filter((m) => m.status === 'aktif' && m.birthday?.month === month)
    .sort((a, b) => a.birthday!.day - b.birthday!.day);
  return (
    <Card title="Bu ay doğum günü olanlar">
      {list.length === 0 ? (
        <Text style={styles.hint}>Bu ay paylaşılmış bir doğum günü yok.</Text>
      ) : (
        list.map((m) => (
          <View key={m.id} style={styles.personRow}>
            <Avatar name={m.name} size={32} />
            <Text style={[styles.label, { flex: 1 }]} numberOfLines={1}>
              {m.name}
            </Text>
            <Text style={styles.bday}>
              {m.birthday!.day} {monthNames[month - 1]}
            </Text>
          </View>
        ))
      )}
      <Text style={styles.hint}>
        Yalnızca doğum gününü paylaşmayı seçenler görünür; yaş gösterilmez.
      </Text>
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Profilim: kişi kendi telefonlarını ve paylaşım tercihlerini düzenler
// ----------------------------------------------------------------------------
export function MyProfileCard({
  initial,
  onSaved,
}: {
  initial: MemberProfile;
  onSaved: () => void;
}) {
  const { clinic } = useClinicSession();
  const [p, setP] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (patch: Partial<MemberProfile>) => {
    setP((v) => ({ ...v, ...patch }));
    setMsg(null);
  };
  const hasMobile = p.mobile.trim().length > 0;
  const month = p.birthdayMonth ?? Number(todayKey().slice(5, 7));
  const day = p.birthdayDay ?? 1;

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await teamRepository.saveMine(clinic.id, {
        ...p,
        mobileShared: p.mobileShared && hasMobile,
      });
      setMsg({ ok: true, text: 'Kaydedildi.' });
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Kaydedilemedi.' });
    } finally {
      setBusy(false);
    }
  };

  const setBirthday = (d: number, m: number) =>
    set({ birthdayDay: Math.min(d, daysInMonth(m)), birthdayMonth: m });

  return (
    <Card title="Profilim">
      <Text style={styles.hint}>Bu bilgileri yalnızca siz ve yönetim değiştirebilir.</Text>
      <TextField
        label="İş telefonu / dahili (ekip görür)"
        value={p.workPhone}
        onChangeText={(t) => set({ workPhone: t })}
        maxLength={40}
        placeholder="Dahili 101"
      />
      <TextField
        label="Cep telefonu"
        value={p.mobile}
        onChangeText={(t) => set({ mobile: t })}
        maxLength={30}
        keyboardType="phone-pad"
        placeholder="05xx xxx xx xx"
      />
      <SwitchRow
        label="Cep telefonum ekipte görünsün"
        hint={
          !hasMobile
            ? 'Önce cep telefonu yazın.'
            : p.mobileShared
              ? 'Ekip arkadaşlarınız rehberde cebinizi görür.'
              : 'Kapalı: cebinizi yalnızca yönetim görür.'
        }
        value={p.mobileShared && hasMobile}
        onChange={(v) => set({ mobileShared: v })}
        disabled={!hasMobile}
      />
      <TextField
        label="Acil durumda aranacak kişi"
        value={p.emergency}
        onChangeText={(t) => set({ emergency: t })}
        maxLength={120}
        placeholder="Ad Soyad · telefon"
        hint="Yalnızca yönetim görür."
      />
      <Divider />
      <SwitchRow
        label="Doğum günüm ekipte görünsün"
        hint="Yalnızca gün ve ay. İstediğiniz an kapatabilirsiniz."
        value={p.birthdayShared}
        onChange={(v) =>
          set(
            v
              ? { birthdayShared: true, birthdayDay: day, birthdayMonth: month }
              : { birthdayShared: false },
          )
        }
      />
      {p.birthdayShared ? (
        <View style={{ gap: Spacing.sm }}>
          <Text style={styles.fieldLabel}>Ay</Text>
          <View style={styles.chips}>
            {monthNames.map((name, i) => (
              <Chip
                key={name}
                label={name.slice(0, 3)}
                selected={month === i + 1}
                onPress={() => setBirthday(day, i + 1)}
              />
            ))}
          </View>
          <Text style={styles.fieldLabel}>Gün</Text>
          <View style={styles.dayStepper}>
            <Pressable
              onPress={() => setBirthday(day <= 1 ? daysInMonth(month) : day - 1, month)}
              accessibilityRole="button"
              accessibilityLabel="Önceki gün"
              style={styles.stepBtn}>
              <Ionicons name="remove" size={18} color={Colors.text} />
            </Pressable>
            <Text style={styles.dayValue}>
              {day} {monthNames[month - 1]}
            </Text>
            <Pressable
              onPress={() => setBirthday(day >= daysInMonth(month) ? 1 : day + 1, month)}
              accessibilityRole="button"
              accessibilityLabel="Sonraki gün"
              style={styles.stepBtn}>
              <Ionicons name="add" size={18} color={Colors.text} />
            </Pressable>
          </View>
        </View>
      ) : null}
      <Message msg={msg} />
      <View style={styles.actions}>
        <Button
          label={busy ? 'Kaydediliyor…' : 'Kaydet'}
          icon="checkmark"
          onPress={save}
          disabled={busy}
        />
      </View>
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Yönetim: ekip listesi
// ----------------------------------------------------------------------------
const GROUPS: { label: string; roles: ClinicRole[] }[] = [
  { label: 'Hekimler', roles: ['hekim'] },
  { label: 'Yönetim', roles: ['sahip', 'yonetici'] },
  { label: 'Resepsiyon', roles: ['resepsiyonist'] },
  { label: 'Asistanlar', roles: ['asistan'] },
  { label: 'Muhasebe', roles: ['muhasebe'] },
];

/** Kişi ilk eşleşen grupta listelenir (sahip + hekim → Hekimler) */
export function groupMembers(members: TeamMember[]) {
  const active = members.filter((m) => m.status === 'aktif');
  const used = new Set<string>();
  const groups = GROUPS.map((g) => {
    const list = active.filter((m) => !used.has(m.id) && g.roles.some((r) => m.roles.includes(r)));
    list.forEach((m) => used.add(m.id));
    return { label: g.label, list };
  });
  const other = active.filter((m) => !used.has(m.id));
  if (other.length) groups.push({ label: 'Diğer', list: other });
  const passive = members.filter((m) => m.status === 'pasif');
  if (passive.length) groups.push({ label: 'Pasif', list: passive });
  return groups.filter((g) => g.list.length > 0);
}

export function TeamList({
  members,
  selectedId,
  onSelect,
}: {
  members: TeamMember[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <Card title="Ekip">
      {groupMembers(members).map((g) => (
        <View key={g.label} style={{ gap: 4 }}>
          <Text style={styles.groupTitle}>
            {g.label} · {g.list.length}
          </Text>
          {g.list.map((m) => {
            const selected = m.id === selectedId;
            return (
              <Pressable
                key={m.id}
                onPress={() => onSelect(m.id)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.listRow,
                  selected && styles.listRowSelected,
                  pressed && { opacity: 0.8 },
                ]}>
                <Avatar name={m.name} size={36} muted={m.status === 'pasif'} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.label} numberOfLines={1}>
                    {m.name}
                  </Text>
                  <Text style={styles.hint} numberOfLines={1}>
                    {m.title || rolesLabel(m.roles)}
                  </Text>
                </View>
                <StatusBadge state={m.today} />
              </Pressable>
            );
          })}
        </View>
      ))}
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Yönetim: kişi kartı
// ----------------------------------------------------------------------------
type Msg = { ok: boolean; text: string } | null;

export function PersonCard({
  person,
  profile,
  onChanged,
}: {
  person: TeamMember;
  profile: MemberProfile;
  onChanged: () => void;
}) {
  const router = useRouter();
  const { clinic, can } = useClinicSession();
  const [p, setP] = useState(profile);
  const [startText, setStartText] = useState(
    profile.startedOn ? formatDateInput(profile.startedOn) : '',
  );
  const [editingRoles, setEditingRoles] = useState(false);
  const [confirmPassive, setConfirmPassive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const set = (patch: Partial<MemberProfile>) => {
    setP((v) => ({ ...v, ...patch }));
    setMsg(null);
  };
  const isDoctor = person.roles.includes('hekim');
  const passive = person.status === 'pasif';

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: ok });
      onChanged();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'İşlem tamamlanamadı.' });
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    const started = startText.trim() ? parseDateInput(startText) : '';
    if (started === null) {
      setMsg({ ok: false, text: 'İşe başlama tarihini GG.AA.YYYY biçiminde yazın.' });
      return;
    }
    void run(
      () => teamRepository.saveMember(clinic.id, { ...p, startedOn: started }),
      'Bilgiler kaydedildi.',
    );
  };

  const canManageRole = (r: ClinicRole) =>
    r === 'sahip' ? can('sahip.ata') : r === 'hekim' ? can('hekim.ata') : can('uye.yonet');

  const toggleRole = (r: ClinicRole) => {
    const has = person.roles.includes(r);
    if (has && person.roles.length === 1) {
      setMsg({ ok: false, text: 'Kişinin en az bir rolü olmalı. Ayrılan kişiyi pasife alın.' });
      return;
    }
    void run(
      () =>
        has
          ? teamRepository.removeRole(person.id, r)
          : teamRepository.addRole(clinic.id, person.id, r),
      has ? `${roleLabels[r]} rolü geri alındı.` : `${roleLabels[r]} rolü verildi.`,
    );
  };

  const bday =
    profile.birthdayDay && profile.birthdayMonth
      ? `${profile.birthdayDay} ${monthNames[profile.birthdayMonth - 1]}${profile.birthdayShared ? ' · ekipte görünüyor' : ' · paylaşılmıyor'}`
      : 'Girilmemiş';

  return (
    <Card>
      <View style={styles.personHead}>
        <Avatar name={person.name} size={52} muted={passive} />
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text style={styles.personName}>{person.name}</Text>
          <View style={styles.chips}>
            {TEAM_ROLES.filter((r) => person.roles.includes(r)).map((r) => (
              <Badge key={r} label={roleLabels[r]} tone="primary" />
            ))}
            <StatusBadge state={person.today} />
          </View>
        </View>
      </View>

      {editingRoles ? (
        <View style={{ gap: Spacing.sm }}>
          <Text style={styles.fieldLabel}>Roller</Text>
          <View style={styles.chips}>
            {TEAM_ROLES.map((r) => (
              <Chip
                key={r}
                label={roleLabels[r]}
                selected={person.roles.includes(r)}
                disabled={busy || !canManageRole(r)}
                onPress={() => toggleRole(r)}
                accessibilityHint={
                  canManageRole(r) ? undefined : 'Bu rolü yalnızca sahip değiştirebilir'
                }
              />
            ))}
          </View>
          <Text style={styles.hint}>
            Sahip ve hekim rolünü yalnızca sahip verir. Rol neyi görür, &quot;Kim ne görür&quot;
            sekmesinde.
          </Text>
        </View>
      ) : null}

      <Divider />
      <Text style={styles.section}>İletişim ve iş bilgileri</Text>
      <TextField
        label="Ünvan / görev"
        value={p.title}
        onChangeText={(t) => set({ title: t })}
        maxLength={80}
        placeholder="Ör. Baş asistan"
      />
      <TextField
        label="İş telefonu / dahili"
        value={p.workPhone}
        onChangeText={(t) => set({ workPhone: t })}
        maxLength={40}
      />
      <TextField
        label="Cep telefonu"
        value={p.mobile}
        onChangeText={(t) => set({ mobile: t })}
        maxLength={30}
        keyboardType="phone-pad"
        hint={
          profile.mobileShared
            ? 'Kişi cebini ekiple paylaşıyor.'
            : 'Ekipte görünmüyor; paylaşmayı yalnızca kişi kendisi açar.'
        }
      />
      <TextField
        label="Acil durumda"
        value={p.emergency}
        onChangeText={(t) => set({ emergency: t })}
        maxLength={120}
      />
      <TextField
        label="İşe başlama"
        value={startText}
        onChangeText={(t) => {
          setStartText(t);
          setMsg(null);
        }}
        placeholder="GG.AA.YYYY"
        maxLength={10}
      />
      <InfoLine label="Doğum günü" value={bday} />
      {isDoctor ? (
        <View style={styles.links}>
          <Pressable
            onPress={() => router.push('/ayarlar/hekim-plani')}
            accessibilityRole="link"
            hitSlop={6}>
            <Text style={styles.link}>Çalışma planı ›</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/izinler')} accessibilityRole="link" hitSlop={6}>
            <Text style={styles.link}>İzinler ›</Text>
          </Pressable>
        </View>
      ) : null}

      <Message msg={msg} />

      {confirmPassive ? (
        <View style={styles.confirm}>
          <Text style={styles.confirmText}>
            {person.name} artık giriş yapamaz. Eski randevu, not ve ödemelerde adı kalır;
            istediğiniz an yeniden aktif edebilirsiniz.
          </Text>
          <View style={styles.actions}>
            <Button label="Vazgeç" variant="secondary" onPress={() => setConfirmPassive(false)} />
            <Button
              label="Pasife al"
              variant="danger"
              disabled={busy}
              onPress={() => {
                setConfirmPassive(false);
                void run(() => teamRepository.setStatus(person.id, 'pasif'), 'Pasife alındı.');
              }}
            />
          </View>
        </View>
      ) : (
        <View style={styles.actionsWrap}>
          <Button
            label={busy ? 'Kaydediliyor…' : 'Kaydet'}
            icon="checkmark"
            onPress={save}
            disabled={busy}
          />
          <Button
            label={editingRoles ? 'Rolleri kapat' : 'Rolleri düzenle'}
            icon="shield-checkmark-outline"
            variant="secondary"
            onPress={() => setEditingRoles((v) => !v)}
          />
          {person.isMe ? null : passive ? (
            <Button
              label="Yeniden aktif et"
              icon="refresh"
              variant="secondary"
              disabled={busy}
              onPress={() =>
                void run(() => teamRepository.setStatus(person.id, 'aktif'), 'Yeniden aktif.')
              }
            />
          ) : (
            <Button
              label="Pasife al"
              icon="pause-circle-outline"
              variant="secondary"
              disabled={busy}
              onPress={() => setConfirmPassive(true)}
            />
          )}
        </View>
      )}
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Kim ne görür
// ----------------------------------------------------------------------------
const accessColors: Record<Access, [string, string]> = {
  tam: [Colors.primarySoft, Colors.primaryDeep],
  gorur: [Colors.background, Colors.text],
  kendi: [Colors.warningSoft, Colors.warning],
  yok: ['transparent', Colors.textMuted],
};

export function AccessMatrix({
  permissions,
}: {
  permissions: Partial<Record<ClinicRole, Set<string>>>;
}) {
  return (
    <Card title="Kim ne görür, ne yapar">
      <Text style={styles.hint}>
        Veritabanındaki gerçek yetkilerden okunur; buradan değiştirilmez. Bir kişiye rol verirken
        neleri göreceğini buradan kontrol edin.
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator>
        <View>
          <View style={[styles.mRow, styles.mHead]}>
            <Text style={[styles.mFirst, styles.mHeadText]}>İş</Text>
            {TEAM_ROLES.map((r) => (
              <Text key={r} style={[styles.mCell, styles.mHeadText]}>
                {roleLabels[r]}
              </Text>
            ))}
          </View>
          {CAPABILITIES.map((row) => (
            <View key={row.label} style={styles.mRow}>
              <Text style={styles.mFirst}>{row.label}</Text>
              {TEAM_ROLES.map((r) => {
                const a = accessOf(permissions[r], row);
                return (
                  <View key={r} style={styles.mCellBox}>
                    <Text
                      style={[
                        styles.mPill,
                        { backgroundColor: accessColors[a][0], color: accessColors[a][1] },
                      ]}
                      accessibilityLabel={`${roleLabels[r]}, ${row.label}: ${accessLabels[a]}`}>
                      {accessLabels[a]}
                    </Text>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>
      <Text style={styles.hint}>
        Tam: görür ve değiştirir · Görür: yalnızca okur · Kendi: yalnızca kendi kayıtları · —:
        göremez
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  avatar: {
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: Fonts.bodyBold, color: Colors.primaryDeep },
  label: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  me: { fontFamily: Fonts.body, color: Colors.textSecondary },
  hint: { fontSize: 13, color: Colors.textSecondary, lineHeight: 19 },
  phone: { fontSize: 13, color: Colors.text, fontVariant: ['tabular-nums'] },
  bday: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.primary },
  msg: { fontSize: 13 },
  section: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.textSecondary },
  fieldLabel: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.text },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  dayStepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
  },
  dayValue: {
    minWidth: 110,
    textAlign: 'center',
    fontSize: 15,
    fontFamily: Fonts.bodySemi,
    color: Colors.text,
  },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
  actionsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  groupTitle: {
    fontSize: 12,
    fontFamily: Fonts.bodySemi,
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: Spacing.sm,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: 8,
    borderRadius: Radius.md,
  },
  listRowSelected: { backgroundColor: Colors.primarySoft },
  personHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  personName: { fontSize: 20, fontFamily: Fonts.heading, color: Colors.text },
  infoLine: { flexDirection: 'row', gap: Spacing.md, paddingVertical: 4 },
  infoLabel: { width: 110, fontSize: 13, color: Colors.textSecondary },
  infoValue: { flex: 1, fontSize: 14, color: Colors.text },
  links: { flexDirection: 'row', gap: Spacing.lg },
  link: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.primary },
  confirm: {
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.dangerSoft,
  },
  confirmText: { fontSize: 13, color: Colors.text, lineHeight: 19 },
  mRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
    paddingVertical: 6,
  },
  mHead: { borderBottomWidth: 1 },
  mHeadText: { fontSize: 12, fontFamily: Fonts.bodySemi, color: Colors.textSecondary },
  mFirst: { width: 210, fontSize: 13, color: Colors.text, paddingRight: Spacing.sm },
  mCell: { width: 92, textAlign: 'center' },
  mCellBox: { width: 92, alignItems: 'center' },
  mPill: {
    fontSize: 12,
    fontFamily: Fonts.bodySemi,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: 'hidden',
  },
});
