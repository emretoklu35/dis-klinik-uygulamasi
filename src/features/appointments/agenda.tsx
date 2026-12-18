/**
 * Takvimin "Ajanda" görünümü: üstte haftanın günleri (büyük gün numarası, altında o gün
 * randevusu olan hekimlerin renkli noktaları), altında seçili günün randevuları geniş kartlar
 * hâlinde. Kartın solundaki şerit hekimin renginde.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Badge } from '@/components/ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import type { ClinicInfo } from '@/features/session/session-context';
import { addDays, fromDateKey, startOfWeek, todayKey } from '@/lib/dates';

import { isWorkingDay } from './clinic';
import { DoctorBadge } from './day-board';
import { useDoctorColors } from './doctor-colors';
import type { Appointment } from './types';
import { appointmentTitle, statusLabels, statusTone, timeRange } from './utils';

const dayShort = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const monthNames = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

/** "Aralık 2026" (hafta iki aya yayılıyorsa "Aralık 2026 – Ocak 2027") */
export function weekMonthLabel(weekStart: string) {
  const a = fromDateKey(weekStart);
  const b = fromDateKey(addDays(weekStart, 6));
  const fa = `${monthNames[a.getMonth()]} ${a.getFullYear()}`;
  const fb = `${monthNames[b.getMonth()]} ${b.getFullYear()}`;
  return fa === fb ? fa : `${monthNames[a.getMonth()]} – ${fb}`;
}

/** Haftanın 7 günü; seçili gün dolu yuvarlak, altında hekim noktaları */
export function WeekStrip({
  weekStart,
  selected,
  byDay,
  clinic,
  onSelect,
  range = [],
}: {
  weekStart: string;
  selected: string;
  /** 3 Gün'de seçili günle birlikte gösterilen diğer günler (açık zeminle) */
  range?: string[];
  byDay: Map<string, Appointment[]>;
  clinic: ClinicInfo;
  onSelect: (day: string) => void;
}) {
  const colorOf = useDoctorColors();
  const today = todayKey();
  return (
    <View style={styles.strip}>
      {dayShort.map((label, i) => {
        const d = addDays(weekStart, i);
        const on = d === selected;
        const inRange = !on && range.includes(d);
        const open = isWorkingDay(d, clinic);
        const items = (byDay.get(d) ?? []).filter((a) => a.status !== 'iptal');
        const docs = [...new Set(items.map((a) => a.doctorMemberId))].slice(0, 4);
        return (
          <Pressable
            key={d}
            onPress={() => onSelect(d)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${label} ${fromDateKey(d).getDate()}, ${open ? `${items.length} randevu` : 'kapalı'}`}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              styles.stripDay,
              (pressed || hovered) && !on && styles.stripDayHover,
            ]}>
            <Text style={styles.stripLabel}>{label}</Text>
            <View
              style={[
                styles.stripNum,
                on && styles.stripNumOn,
                inRange && styles.stripNumRange,
                !on && d === today && styles.stripNumToday,
              ]}>
              <Text
                style={[
                  styles.stripNumText,
                  !open && { color: Colors.textMuted, fontFamily: Fonts.body },
                  on && { color: '#FFFFFF' },
                ]}>
                {fromDateKey(d).getDate()}
              </Text>
            </View>
            <View style={styles.dots}>
              {docs.map((id) => (
                <View key={id} style={[styles.dot, { backgroundColor: colorOf(id).fg }]} />
              ))}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** "Aralık 2026" */
export function monthLabel(key: string) {
  const d = fromDateKey(key);
  return `${monthNames[d.getMonth()]} ${d.getFullYear()}`;
}

/** Ayın ilk günü ('YYYY-AA-01') */
export function monthStart(key: string) {
  return `${key.slice(0, 7)}-01`;
}

/** Ay kaydırma: monthStart'tan ±n ay */
export function addMonths(first: string, n: number) {
  const d = fromDateKey(first);
  const m = new Date(d.getFullYear(), d.getMonth() + n, 1);
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-01`;
}

/** Ay ızgarasının ilk (pazartesi) ve son (pazar) günü */
export function monthGrid(first: string) {
  const start = startOfWeek(first);
  const d = fromDateKey(first);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const end = addDays(startOfWeek(`${first.slice(0, 8)}${String(last).padStart(2, '0')}`), 6);
  return { start, end };
}

/** Küçük ay takvimi: her güne dokunulur; randevulu günlerin altında nokta */
export function MiniMonth({
  month,
  selected,
  byDay,
  clinic,
  onSelect,
  onMonthChange,
}: {
  /** Gösterilen ayın ilk günü */
  month: string;
  selected: string;
  byDay: Map<string, Appointment[]>;
  clinic: ClinicInfo;
  onSelect: (day: string) => void;
  onMonthChange: (first: string) => void;
}) {
  const today = todayKey();
  const { start, end } = monthGrid(month);
  const weeks: string[][] = [];
  for (let d = start; d <= end; d = addDays(d, 7)) {
    weeks.push([0, 1, 2, 3, 4, 5, 6].map((i) => addDays(d, i)));
  }
  return (
    <View style={styles.mini}>
      <View style={styles.miniHead}>
        <Text style={styles.miniTitle}>{monthLabel(month)}</Text>
        <Pressable
          onPress={() => onMonthChange(addMonths(month, -1))}
          accessibilityRole="button"
          accessibilityLabel="Önceki ay"
          style={styles.miniArrow}>
          <Ionicons name="chevron-back" size={16} color={Colors.textSecondary} />
        </Pressable>
        <Pressable
          onPress={() => onMonthChange(addMonths(month, 1))}
          accessibilityRole="button"
          accessibilityLabel="Sonraki ay"
          style={styles.miniArrow}>
          <Ionicons name="chevron-forward" size={16} color={Colors.textSecondary} />
        </Pressable>
      </View>
      <View style={styles.miniRow}>
        {dayShort.map((l) => (
          <Text key={l} style={styles.miniDow}>
            {l}
          </Text>
        ))}
      </View>
      {weeks.map((w) => (
        <View key={w[0]} style={styles.miniRow}>
          {w.map((d) => {
            const on = d === selected;
            const inMonth = d.slice(0, 7) === month.slice(0, 7);
            const open = isWorkingDay(d, clinic);
            const has = (byDay.get(d) ?? []).some((a) => a.status !== 'iptal');
            return (
              <Pressable
                key={d}
                onPress={() => onSelect(d)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${fromDateKey(d).getDate()} ${monthLabel(d)}`}
                style={styles.miniCell}>
                {({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => (
                  <View
                    style={[
                      styles.miniCircle,
                      on && styles.miniCellOn,
                      !on && d === today && styles.miniCellToday,
                      !on && (pressed || hovered) && { backgroundColor: Colors.background },
                    ]}>
                    <Text
                      style={[
                        styles.miniNum,
                        (!inMonth || !open) && { color: Colors.textMuted, fontFamily: Fonts.body },
                        on && { color: '#FFFFFF', fontFamily: Fonts.bodyBold },
                      ]}>
                      {fromDateKey(d).getDate()}
                    </Text>
                    {has ? (
                      <View
                        style={[
                          styles.miniDot,
                          { backgroundColor: on ? '#FFFFFF' : Colors.primary },
                        ]}
                      />
                    ) : null}
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Ajanda listesinde bir randevu satırı: solda saat, hekim renginde çizgi, durum etiketi */
export function AgendaRow({ appointment: a }: { appointment: Appointment }) {
  const colorOf = useDoctorColors();
  const c = colorOf(a.doctorMemberId);
  const cancelled = a.status === 'iptal';
  return (
    <Link href={{ pathname: '/takvim/[id]', params: { id: a.id } }} withAnchor asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${timeRange(a)} ${a.patientName}, ${a.doctorName}, ${statusLabels[a.status]}`}>
        {({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => (
          <View
            style={[styles.row, (pressed || hovered) && { backgroundColor: Colors.background }]}>
            <View style={styles.rowTime}>
              <Text style={[styles.rowStart, cancelled && { color: Colors.textMuted }]}>
                {a.start.slice(11, 16)}
              </Text>
              <Text style={styles.rowEnd}>{timeRange(a).split('–')[1]?.trim() ?? ''}</Text>
            </View>
            <View
              style={[styles.rowStripe, { backgroundColor: cancelled ? Colors.border : c.fg }]}
            />
            <View style={styles.cardBody}>
              <View style={styles.cardTop}>
                <Text
                  style={[
                    styles.rowName,
                    cancelled && { color: Colors.textMuted, textDecorationLine: 'line-through' },
                  ]}
                  numberOfLines={1}>
                  {a.patientName}
                </Text>
                <Badge label={statusLabels[a.status]} tone={statusTone[a.status]} />
              </View>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {appointmentTitle(a)}
              </Text>
              <View style={styles.cardRow}>
                <DoctorBadge name={a.doctorName} color={c} size={18} />
                <Text style={styles.rowMeta} numberOfLines={1}>
                  {a.doctorName} · {a.chairName}
                </Text>
              </View>
              {a.deskNote ? (
                <View style={styles.cardRow}>
                  <Ionicons name="document-text-outline" size={13} color={Colors.textSecondary} />
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {a.deskNote}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        )}
      </Pressable>
    </Link>
  );
}

/** Ajanda listesindeki geniş randevu kartı */
export function AgendaCard({ appointment: a }: { appointment: Appointment }) {
  const colorOf = useDoctorColors();
  const c = colorOf(a.doctorMemberId);
  const cancelled = a.status === 'iptal';
  return (
    <Link href={{ pathname: '/takvim/[id]', params: { id: a.id } }} withAnchor asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${timeRange(a)} ${a.patientName}, ${a.doctorName}, ${statusLabels[a.status]}`}>
        {({ pressed }) => (
          <View style={[styles.card, pressed && { opacity: 0.7 }]}>
            <View style={[styles.stripe, { backgroundColor: cancelled ? Colors.border : c.fg }]} />
            <View style={styles.cardBody}>
              <View style={styles.cardTop}>
                <Text style={styles.cardTime}>{timeRange(a)}</Text>
                <Badge label={statusLabels[a.status]} tone={statusTone[a.status]} />
              </View>
              <Text
                style={[
                  styles.cardName,
                  cancelled && { color: Colors.textMuted, textDecorationLine: 'line-through' },
                ]}
                numberOfLines={1}>
                {a.patientName}
              </Text>
              <View style={styles.cardRow}>
                <DoctorBadge name={a.doctorName} color={c} size={20} />
                <Text style={styles.cardMeta} numberOfLines={1}>
                  {a.doctorName} · {a.chairName}
                </Text>
              </View>
              <Text style={styles.cardMeta} numberOfLines={1}>
                {appointmentTitle(a)}
              </Text>
              {a.deskNote ? (
                <View style={styles.cardRow}>
                  <Ionicons name="document-text-outline" size={14} color={Colors.textSecondary} />
                  <Text style={styles.cardNote} numberOfLines={2}>
                    {a.deskNote}
                  </Text>
                </View>
              ) : null}
            </View>
            <Ionicons name="chevron-forward" size={20} color={Colors.textSecondary} />
          </View>
        )}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  mini: { gap: 2 },
  miniHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  miniTitle: { flex: 1, fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  miniArrow: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniRow: { flexDirection: 'row' },
  miniDow: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    color: Colors.textMuted,
    paddingBottom: 4,
  },
  miniCell: { flex: 1, height: 36, alignItems: 'center', justifyContent: 'center' },
  miniCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniCellOn: { backgroundColor: Colors.primary },
  miniCellToday: { borderWidth: 1.5, borderColor: Colors.primary },
  miniNum: {
    fontSize: 12,
    fontFamily: Fonts.bodyMedium,
    color: Colors.text,
    fontVariant: ['tabular-nums'],
  },
  miniDot: { position: 'absolute', bottom: 2, width: 4, height: 4, borderRadius: 2 },
  row: {
    flexDirection: 'row',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: '#EEF1F0',
  },
  rowTime: { width: 44, alignItems: 'flex-end', paddingTop: 1 },
  rowStart: {
    fontSize: 14,
    fontFamily: Fonts.bodySemi,
    color: Colors.text,
    fontVariant: ['tabular-nums'],
  },
  rowEnd: { fontSize: 12, color: Colors.textSecondary, fontVariant: ['tabular-nums'] },
  rowStripe: { width: 4, borderRadius: 2 },
  rowName: { flex: 1, fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  rowTitle: { fontSize: 13, color: Colors.text },
  rowMeta: { fontSize: 12, color: Colors.textSecondary, flexShrink: 1 },
  strip: { flexDirection: 'row', paddingHorizontal: 4, paddingBottom: Spacing.sm },
  stripDay: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    minHeight: 44,
    borderRadius: 12,
  },
  stripDayHover: { backgroundColor: Colors.background },
  stripLabel: { fontSize: 13, fontFamily: Fonts.body, color: Colors.textSecondary },
  stripNum: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stripNumOn: { backgroundColor: Colors.primary },
  stripNumRange: { backgroundColor: Colors.primarySoft },
  stripNumToday: { borderWidth: 1.5, borderColor: Colors.primary },
  stripNumText: { fontSize: 17, fontFamily: Fonts.bodySemi, color: Colors.text },
  dots: { flexDirection: 'row', gap: 3, height: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    paddingLeft: Spacing.md,
    paddingRight: Spacing.sm,
    backgroundColor: Colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  stripe: { alignSelf: 'stretch', width: 4, borderRadius: 2 },
  cardBody: { flex: 1, minWidth: 0, gap: 4 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTime: {
    fontSize: 13,
    color: Colors.textSecondary,
    fontFamily: Fonts.bodyMedium,
    fontVariant: ['tabular-nums'],
  },
  cardName: { fontSize: 18, fontFamily: Fonts.bodySemi, color: Colors.text },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  cardMeta: { fontSize: 14, color: Colors.textSecondary, flexShrink: 1 },
  cardNote: { fontSize: 13, color: Colors.textSecondary, flexShrink: 1 },
});
