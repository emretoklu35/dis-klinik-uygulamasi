/**
 * Hasta listesi satırları: geniş ekranda tablo, dar ekranda kart satırı.
 * Seçim kutusu ayrı bir Pressable'dır; satır bağlantısının İÇİNDE değildir
 * (webde iç içe <button> hatası olmasın diye).
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { formatTL } from '@/lib/money';

import { PatientAvatar, PatientListItem } from './components';
import type { PatientSummary } from './types';
import { ageFrom, formatDate, formatDateTime, fullName } from './utils';

export type RowFlags = {
  /** KVKK formu imzalanmamış (yalnızca kvkk.takip yetkisiyle gösterilir) */
  kvkk?: boolean;
  today?: boolean;
  recall?: boolean;
  isNew?: boolean;
};

export function Checkbox({
  checked,
  partial,
  onPress,
  label,
}: {
  checked: boolean;
  partial?: boolean;
  onPress: () => void;
  label: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: partial ? 'mixed' : checked }}
      accessibilityLabel={label}
      style={styles.checkTarget}>
      <View style={[styles.checkBox, (checked || partial) && styles.checkBoxOn]}>
        {checked || partial ? (
          <Ionicons name={partial ? 'remove' : 'checkmark'} size={15} color="#FFFFFF" />
        ) : null}
      </View>
    </Pressable>
  );
}

function SoftTag({ label, tone }: { label: string; tone: 'danger' | 'warning' | 'primary' }) {
  const c = {
    danger: [Colors.dangerSoft, Colors.danger],
    warning: [Colors.warningSoft, Colors.warning],
    primary: [Colors.primarySoft, Colors.primaryDeep],
  }[tone];
  return (
    <View style={[styles.tag, { backgroundColor: c[0] }]}>
      <Text style={[styles.tagText, { color: c[1] }]}>{label}</Text>
    </View>
  );
}

function Tags({ patient, flags }: { patient: PatientSummary; flags: RowFlags }) {
  return (
    <>
      {patient.hasAllergyAlert ? <SoftTag label="Alerji" tone="danger" /> : null}
      {flags.today ? <SoftTag label="Bugün" tone="primary" /> : null}
      {flags.recall ? <SoftTag label="Kontrol zamanı" tone="warning" /> : null}
      {flags.isNew ? <SoftTag label="Yeni" tone="primary" /> : null}
      {flags.kvkk ? <SoftTag label="KVKK formu yok" tone="warning" /> : null}
    </>
  );
}

export function TableHeader({
  showBalance,
  selectable,
  allChecked,
  someChecked,
  onToggleAll,
}: {
  showBalance: boolean;
  selectable: boolean;
  allChecked: boolean;
  someChecked: boolean;
  onToggleAll: () => void;
}) {
  return (
    <View style={[styles.tableRow, styles.headerRow]}>
      {selectable ? (
        <Checkbox
          checked={allChecked}
          partial={!allChecked && someChecked}
          onPress={onToggleAll}
          label="Tümünü seç"
        />
      ) : null}
      <Text style={[styles.th, styles.colPatient]}>Hasta</Text>
      <Text style={[styles.th, styles.colVisit]}>Son ziyaret / Sıradaki</Text>
      <Text style={[styles.th, styles.colTags]}>Etiketler</Text>
      {showBalance ? <Text style={[styles.th, styles.colBalance]}>Bakiye</Text> : null}
      <View style={styles.colChevron} />
    </View>
  );
}

export function PatientTableRow({
  patient,
  flags,
  balance,
  showBalance,
  selectable,
  selected,
  onToggle,
}: {
  patient: PatientSummary;
  flags: RowFlags;
  balance?: number;
  showBalance: boolean;
  selectable: boolean;
  selected: boolean;
  onToggle: () => void;
}) {
  const router = useRouter();
  const age = ageFrom(patient.birthDate);
  return (
    <View style={[styles.tableRow, selected && styles.rowSelected]}>
      {selectable ? (
        <Checkbox checked={selected} onPress={onToggle} label={`${fullName(patient)} seç`} />
      ) : null}
      <Pressable
        onPress={() =>
          router.push(
            { pathname: '/hastalar/[id]', params: { id: patient.id } },
            { withAnchor: true },
          )
        }
        accessibilityRole="link"
        style={({ hovered, pressed }) => [
          styles.rowLink,
          hovered && styles.rowHover,
          pressed && { opacity: 0.7 },
        ]}>
        <View style={[styles.colPatient, styles.patientCell]}>
          <PatientAvatar patient={patient} size={36} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={styles.name} numberOfLines={1}>
              {fullName(patient)}
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {[age !== undefined ? `${age} yaş` : null, patient.phone].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>
        <View style={[styles.colVisit, { gap: 2 }]}>
          <Text style={styles.cell} numberOfLines={1}>
            {formatDate(patient.lastVisit)}
          </Text>
          <Text
            style={[styles.sub, patient.nextAppointment && { color: Colors.primary }]}
            numberOfLines={1}>
            {patient.nextAppointment ? formatDateTime(patient.nextAppointment) : 'Randevu yok'}
          </Text>
        </View>
        <View style={[styles.colTags, styles.tags]}>
          <Tags patient={patient} flags={flags} />
        </View>
        {showBalance ? (
          <Text
            style={[styles.colBalance, styles.balance, !balance && { color: Colors.textMuted }]}>
            {balance ? formatTL(balance) : '—'}
          </Text>
        ) : null}
        <View style={styles.colChevron}>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </View>
      </Pressable>
    </View>
  );
}

/** Dar ekran: mevcut kart satırı + (izin varsa) seçim kutusu ve etiketler */
export function PatientCardRow({
  patient,
  flags,
  balance,
  selectable,
  selected,
  onToggle,
}: {
  patient: PatientSummary;
  flags: RowFlags;
  balance?: number;
  selectable: boolean;
  selected: boolean;
  onToggle: () => void;
}) {
  const hasExtras = flags.today || flags.recall || flags.isNew || !!balance;
  return (
    <View style={styles.cardRow}>
      {selectable ? (
        <Checkbox checked={selected} onPress={onToggle} label={`${fullName(patient)} seç`} />
      ) : null}
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <PatientListItem patient={patient} />
        {hasExtras ? (
          <View style={[styles.tags, { paddingLeft: 52, paddingBottom: Spacing.xs }]}>
            {flags.today ? <SoftTag label="Bugün" tone="primary" /> : null}
            {flags.recall ? <SoftTag label="Kontrol zamanı" tone="warning" /> : null}
            {flags.isNew ? <SoftTag label="Yeni" tone="primary" /> : null}
            {flags.kvkk ? <SoftTag label="KVKK formu yok" tone="warning" /> : null}
            {balance ? <SoftTag label={`Borç ${formatTL(balance)}`} tone="warning" /> : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  checkTarget: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  checkBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#B8C3C0',
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    borderRadius: Radius.sm,
  },
  headerRow: { minHeight: 40, borderBottomWidth: 1, borderBottomColor: Colors.border },
  rowSelected: { backgroundColor: '#F1F8F7' },
  rowLink: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
    paddingRight: Spacing.sm,
    borderRadius: Radius.sm,
  },
  rowHover: { backgroundColor: '#F6F8F7' },
  th: {
    fontSize: 12,
    fontFamily: Fonts.bodySemi,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  colPatient: { flex: 3, minWidth: 0 },
  colVisit: { flex: 2, minWidth: 0 },
  colTags: { flex: 2, minWidth: 0 },
  colBalance: { width: 110, textAlign: 'right' },
  colChevron: { width: 20, alignItems: 'flex-end' },
  patientCell: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  name: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  sub: { fontSize: 13, color: Colors.textSecondary, fontVariant: ['tabular-nums'] },
  cell: { fontSize: 14, color: Colors.text, fontVariant: ['tabular-nums'] },
  balance: {
    fontSize: 14,
    fontFamily: Fonts.bodySemi,
    color: Colors.warning,
    fontVariant: ['tabular-nums'],
  },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  tagText: { fontSize: 12, fontWeight: '600' },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.xs },
});
