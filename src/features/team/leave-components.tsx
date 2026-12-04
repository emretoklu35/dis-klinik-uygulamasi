/**
 * İzinler ekranının parçaları (tüm ekip, hekimler dahil).
 *  - İzinlerim: bakiye, yıllara göre hak, izin iste, izin geçmişim
 *  - Hekim: saat aralığı (kapalı saat) seçeneği ve izne denk gelen randevular
 *  - Yönetim: onay bekleyen talepler, aylık çizelge, bakiye listesi, kişinin izin hesabı
 * Ekip arkadaşları yalnızca "izinli" görür; tür (ör. rapor) ve bakiye kişiye ve yönetime özeldir.
 */

import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { BottomSheet, SheetOption } from '@/components/bottom-sheet';
import { Badge, Button, Card, Chip, Divider, TextField } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { useAppointmentsRange } from '@/features/appointments/hooks';
import {
  appointmentHitsLeave,
  fetchTeamLeaves,
  formatDays,
  LEAVE_REASONS,
  leaveHalfLabels,
  leaveRangeLabel,
  leaveReasonLabels,
  leaveRepository,
  leaveStatusLabels,
  type LeaveHalf,
  type LeaveKind,
  type LeaveReason,
  type StaffLeave,
} from '@/features/appointments/leaves';
import type { Appointment } from '@/features/appointments/types';
import { roleLabels, useClinicSession, type ClinicRole } from '@/features/session/session-context';
import {
  addDays,
  formatDateInput,
  formatDayShort,
  isoWeekday,
  minutesToTime,
  parseDateInput,
  todayKey,
  weekDayShort,
} from '@/lib/dates';
import { useFocusLoad } from '@/lib/use-focus-load';

import {
  formatLongDate,
  leaveDayCount,
  leaveSettingsRepository,
  useHolidays,
  useLeaveHistory,
  type Holiday,
  type LeaveBalance,
} from './annual-leave';
import { Avatar, SwitchRow } from './components';
import { monthNames, type TeamMember } from './team';

type Msg = { ok: boolean; text: string } | null;
type Span = 'gun' | 'yarim' | 'saat';

const statusTone = { bekliyor: 'warning', onaylandi: 'success', reddedildi: 'danger' } as const;

/** Çizelge ve rozet renkleri (tür) */
const kindColor: Record<LeaveKind, [string, string]> = {
  yillik: [Colors.primarySoft, Colors.primaryDeep],
  izin: [Colors.primarySoft, Colors.primaryDeep],
  mazeret: [Colors.warningSoft, Colors.warning],
  rapor: [Colors.dangerSoft, Colors.danger],
  ucretsiz: ['#ECEFF1', '#455A64'],
  kongre: ['#E5ECFB', '#2F4FB3'],
  diger: ['#F1E9FA', '#6B3FA0'],
};

const d = (n: number) => `${formatDays(n)} gün`;

/** Yarım günün sınırı: açılış ile kapanışın ortası, 30 dakikaya yuvarlanır (veritabanıyla aynı) */
const midday = (open: number, close: number) => open + Math.floor((close - open) / 2 / 30) * 30;

/** Randevu bu izne denk geliyor mu? (iptal/gelmedi/tamamlanan hariç) */
function hitsLeave(leave: StaffLeave, a: Appointment) {
  if (a.status !== 'bekliyor' && a.status !== 'onaylandi') return false;
  return !!appointmentHitsLeave(
    [{ ...leave, status: 'onaylandi' }],
    leave.memberId,
    a.start,
    a.durationMin,
  );
}

const apptLine = (a: Appointment) =>
  `${formatDayShort(a.start.slice(0, 10))} ${a.start.slice(11, 16)} · ${a.patientName}`;

/** Hekimin izin aralığına denk gelen randevular (yalnızca hekim için çizilir) */
function useAffected(leave: StaffLeave) {
  const { data } = useAppointmentsRange(leave.firstDay, leave.lastDay);
  return data.filter((a) => a.doctorMemberId === leave.memberId && hitsLeave(leave, a));
}

function AffectedNotice({ leave, admin }: { leave: StaffLeave; admin: boolean }) {
  const list = useAffected(leave);
  if (list.length === 0) return null;
  return (
    <View style={styles.warn}>
      <Text style={styles.warnText}>
        Bu aralıkta {list.length} randevu var ({list.slice(0, 3).map(apptLine).join(', ')}
        {list.length > 3 ? '…' : ''}).{' '}
        {admin
          ? 'Kaydedince resepsiyonun iş kutusuna “yeni saat verilecek” olarak düşer.'
          : 'Onaylanırsa resepsiyon hastaları arayıp yeni saat verir.'}
      </Text>
    </View>
  );
}

function PendingAffected({ leave }: { leave: StaffLeave }) {
  const list = useAffected(leave);
  return (
    <Text style={styles.small}>
      {list.length === 0
        ? 'Bu aralıkta randevusu yok.'
        : `Etkilenecek randevular (${list.length}): ${list.map(apptLine).join(', ')}`}
    </Text>
  );
}

function Message({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return (
    <Text style={[styles.small, { color: msg.ok ? Colors.success : Colors.danger }]}>
      {msg.text}
    </Text>
  );
}

// ----------------------------------------------------------------------------
// Bakiye
// ----------------------------------------------------------------------------
export function BalanceStats({ b }: { b: LeaveBalance }) {
  const items: { label: string; value: string; strong?: boolean }[] = [
    { label: 'Hak edilen', value: formatDays(b.entitled) },
    { label: 'Kullanılan', value: formatDays(b.opening + b.used) },
    { label: 'Onay bekleyen', value: formatDays(b.pending) },
    { label: 'Kalan', value: formatDays(b.remaining), strong: true },
  ];
  return (
    <View style={styles.stats}>
      {items.map((i) => (
        <View key={i.label} style={[styles.stat, i.strong && styles.statStrong]}>
          <Text style={[styles.statValue, i.strong && { color: Colors.primaryDeep }]}>
            {i.value}
          </Text>
          <Text style={styles.statLabel}>{i.label}</Text>
        </View>
      ))}
    </View>
  );
}

/** "İşe başlama 1 Şubat 2022 · 4 yıl · Sonraki hak ediş 1 Şubat 2027: +14 gün" */
function balanceExplain(b: LeaveBalance) {
  if (!b.startedOn) return 'İşe başlama tarihi girilmemiş; yönetim girince hak hesaplanır.';
  const parts = [`İşe başlama ${formatLongDate(b.startedOn)}`];
  if (b.years.length) parts.push(`${b.years.length} yıl`);
  if (b.opening) parts.push(`sistemden önce ${d(b.opening)} kullanılmış`);
  if (b.nextOn && b.nextDays)
    parts.push(`sonraki hak ediş ${formatLongDate(b.nextOn)}: +${b.nextDays}`);
  else if (!b.years.length && b.nextOn)
    parts.push(`ilk hak ${formatLongDate(b.nextOn)} tarihinde doğar`);
  return parts.join(' · ');
}

export function YearsTable({ b }: { b: LeaveBalance }) {
  if (b.years.length === 0) {
    return <Text style={styles.hint}>Henüz hak edilmiş izin yılı yok (ilk yıl dolmadı).</Text>;
  }
  return (
    <View style={{ gap: Spacing.sm }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.table}>
          <View style={[styles.tr, styles.th]}>
            <Text style={[styles.tdText, styles.thText, { width: 108 }]}>İzin yılı</Text>
            <Text style={[styles.tdText, styles.thText, { width: 52 }]}>Kıdem</Text>
            <Text style={[styles.tdText, styles.thText, styles.num]}>Hak</Text>
            <Text style={[styles.tdText, styles.thText, { width: 150 }]}>Kural</Text>
            <Text style={[styles.tdText, styles.thText, styles.num]}>Kullanılan</Text>
            <Text style={[styles.tdText, styles.thText, styles.num]}>Kalan</Text>
          </View>
          {b.years.map((y) => (
            <View key={y.start} style={styles.tr}>
              <Text style={[styles.tdText, { width: 108 }]}>{formatDateInput(y.start)}</Text>
              <Text style={[styles.tdText, { width: 52 }]}>{y.year}. yıl</Text>
              <Text style={[styles.tdText, styles.num]}>{formatDays(y.days)}</Text>
              <Text style={[styles.tdText, styles.muted, { width: 150 }]} numberOfLines={1}>
                {y.rule}
              </Text>
              <Text style={[styles.tdText, styles.num]}>{formatDays(y.used)}</Text>
              <Text
                style={[
                  styles.tdText,
                  styles.num,
                  { fontFamily: Fonts.bodySemi },
                  y.left > 0 && y !== b.years[b.years.length - 1] && { color: Colors.warning },
                ]}>
                {formatDays(y.left)}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>
      {b.unusedOld > 0 ? (
        <View style={styles.warn}>
          <Text style={styles.warnText}>
            Önceki yıllardan {d(b.unusedOld)} kullanılmamış. Kullanılan izin önce en eski yılın
            hakkından düşülür.
          </Text>
        </View>
      ) : null}
      {b.pending > 0 ? (
        <Text style={styles.small}>
          Onay bekleyen {d(b.pending)} onaylanınca kalan {formatDays(b.remaining - b.pending)} olur.
        </Text>
      ) : null}
    </View>
  );
}

// ----------------------------------------------------------------------------
// İzin iste / adına izin gir
// ----------------------------------------------------------------------------
export function LeaveRequestForm({
  memberId,
  memberName,
  admin,
  balance,
  holidays,
  onSaved,
  onCancel,
}: {
  memberId: string;
  /** Yönetim başkası adına girerken */
  memberName?: string;
  admin: boolean;
  balance: LeaveBalance | null;
  holidays: Map<string, Holiday>;
  onSaved: (text: string) => void;
  onCancel?: () => void;
}) {
  const { clinic, doctors } = useClinicSession();
  // Hekim randevu takvimi için gün içinde kapalı saat de girebilir (ör. 14:00–18:00)
  const isDoctor = doctors.some((x) => x.id === memberId);
  const today = todayKey();
  const [reason, setReason] = useState<LeaveReason>('yillik');
  const [span, setSpan] = useState<Span>('gun');
  const [half, setHalf] = useState<LeaveHalf>('sabah');
  const [start, setStart] = useState(14 * 60);
  const [end, setEnd] = useState(clinic.closeMin);
  const [picker, setPicker] = useState<'start' | 'end' | null>(null);
  const [firstText, setFirstText] = useState('');
  const [lastText, setLastText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mid = midday(clinic.openMin, clinic.closeMin);
  const halfDay = span === 'yarim';
  const hourly = span === 'saat';
  const oneDay = span !== 'gun';
  const first = parseDateInput(firstText);
  const lastRaw = oneDay ? first : lastText.trim() ? parseDateInput(lastText) : first;
  const last = lastRaw && first && lastRaw >= first ? lastRaw : null;
  const count =
    first && last && !hourly
      ? leaveDayCount(first, last, halfDay ? half : null, clinic.workingDays, holidays)
      : null;
  const annual = reason === 'yillik';
  const tracked = !!balance?.tracked;
  // Çalışanın talebi bekleyenlerle birlikte bakiyeyi aşamaz; yönetim aşabilir
  const available = balance ? balance.remaining - (admin ? 0 : balance.pending) : 0;
  const after = count != null ? available - count : null;
  const over = annual && tracked && after != null && after < 0;

  const range: [number, number] | null = halfDay
    ? half === 'sabah'
      ? [clinic.openMin, mid]
      : [mid, clinic.closeMin]
    : hourly
      ? [start, end]
      : null;
  const draft: StaffLeave | null =
    isDoctor && first && last && first >= today && (!hourly || start < end)
      ? {
          id: 'yeni',
          memberId,
          firstDay: first,
          lastDay: last,
          start: range ? range[0] : null,
          end: range ? range[1] : null,
          half: halfDay ? half : null,
          dayCount: null,
          reason,
          note: null,
          status: 'onaylandi',
          decisionNote: null,
          requestedBy: memberId,
          decidedBy: null,
          decidedAt: null,
          seenAt: null,
          createdAt: '',
        }
      : null;

  const step = Math.min(30, clinic.slotMin || 30);
  const times: number[] = [];
  for (let m = clinic.openMin; m <= clinic.closeMin; m += step) times.push(m);

  const save = async () => {
    setError(null);
    if (!first) return setError('İlk günü GG.AA.YYYY biçiminde yazın.');
    if (first < today) return setError('Geçmiş bir gün için izin girilemez.');
    if (!last) return setError('Son gün geçersiz ya da ilk günden önce.');
    if (hourly && start >= end) return setError('Başlangıç saati bitişten önce olmalı.');
    if (hourly && annual)
      return setError(
        'Yıllık izin tüm gün ya da yarım gün girilir; saatli izin için başka tür seçin.',
      );
    if (annual && count === 0)
      return setError('Seçilen günler çalışma günü değil (Pazar ya da resmi tatil).');
    if (over && !admin)
      return setError(`Kalan yıllık izniniz yetmiyor (kullanılabilir ${d(available)}).`);
    setBusy(true);
    try {
      await leaveRepository.request(clinic.id, {
        memberId,
        firstDay: first,
        lastDay: last,
        half: halfDay ? half : null,
        start: hourly ? start : null,
        end: hourly ? end : null,
        reason,
        note,
      });
      onSaved(
        admin
          ? `${memberName ? `${memberName} · ` : ''}izin onaylı olarak kaydedildi.`
          : 'Talebiniz gönderildi; yönetim onaylayınca kesinleşir.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kaydedilemedi.');
      setBusy(false);
    }
  };

  return (
    <View style={styles.form}>
      <Text style={styles.label}>İzin türü</Text>
      <View style={styles.chips}>
        {LEAVE_REASONS.map((r) => (
          <Chip
            key={r}
            label={leaveReasonLabels[r]}
            selected={reason === r}
            disabled={hourly && r === 'yillik'}
            onPress={() => setReason(r)}
          />
        ))}
      </View>
      <Text style={styles.small}>
        {annual
          ? 'Yıllık izin bakiyeden düşer.'
          : 'Bu tür yıllık izin bakiyesinden düşmez. Türü yalnızca siz ve yönetim görür; ekip yalnızca “izinli” görür.'}
      </Text>

      <View style={styles.chips}>
        <Chip label="Tüm gün" selected={span === 'gun'} onPress={() => setSpan('gun')} />
        <Chip label="Yarım gün" selected={halfDay} onPress={() => setSpan('yarim')} />
        {isDoctor ? (
          <Chip
            label="Saat aralığı"
            selected={hourly}
            onPress={() => {
              setSpan('saat');
              if (annual) setReason('kongre');
            }}
          />
        ) : null}
      </View>
      {halfDay ? (
        <View style={styles.chips}>
          {(['sabah', 'ogle'] as const).map((h) => (
            <Chip
              key={h}
              label={`${leaveHalfLabels[h]} · ${minutesToTime(h === 'sabah' ? clinic.openMin : mid)}–${minutesToTime(h === 'sabah' ? mid : clinic.closeMin)}`}
              selected={half === h}
              onPress={() => setHalf(h)}
            />
          ))}
        </View>
      ) : null}
      {hourly ? (
        <View style={styles.chips}>
          <Text style={styles.small}>Takvimde kapalı saat:</Text>
          <Chip label={minutesToTime(start)} onPress={() => setPicker('start')} />
          <Text style={styles.small}>–</Text>
          <Chip label={minutesToTime(end)} onPress={() => setPicker('end')} />
        </View>
      ) : null}

      <View style={styles.row}>
        <View style={styles.grow}>
          <TextField
            label={oneDay ? 'Gün' : 'İlk gün'}
            value={firstText}
            onChangeText={(t) => {
              setFirstText(t);
              setError(null);
            }}
            placeholder="GG.AA.YYYY"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
          />
        </View>
        {!oneDay ? (
          <View style={styles.grow}>
            <TextField
              label="Son gün"
              value={lastText}
              onChangeText={(t) => {
                setLastText(t);
                setError(null);
              }}
              placeholder="Tek günse boş bırakın"
              keyboardType="numbers-and-punctuation"
              maxLength={10}
            />
          </View>
        ) : null}
      </View>

      {count != null ? (
        <View style={[styles.deduct, over && styles.deductOver]}>
          <View style={styles.deductRow}>
            <Text style={styles.deductLabel}>{annual ? 'Bakiyeden düşecek' : 'İş günü'}</Text>
            <Text style={styles.deductValue}>{d(count)}</Text>
          </View>
          {annual && tracked && after != null ? (
            <View style={styles.deductRow}>
              <Text style={styles.deductLabel}>
                {admin ? 'Kaydedince kalan' : 'Onaylanınca kalan'}
              </Text>
              <Text style={[styles.deductValue, over && { color: Colors.danger }]}>
                {formatDays(after)} gün
              </Text>
            </View>
          ) : null}
          <Text style={styles.small}>
            Pazar ve resmi tatiller sayılmaz; arife günleri yarım gün sayılır.
            {over && admin
              ? ' Bakiye eksiye düşecek; yönetim olarak yine de kaydedebilirsiniz.'
              : ''}
          </Text>
        </View>
      ) : null}

      {draft ? (
        <AffectedNotice
          key={`${draft.firstDay}:${draft.lastDay}:${draft.start}:${draft.end}`}
          leave={draft}
          admin={admin}
        />
      ) : null}

      <TextField
        label="Not (isteğe bağlı)"
        value={note}
        onChangeText={setNote}
        maxLength={300}
        placeholder={isDoctor ? 'Ör. İzmir’deki implantoloji kongresi' : 'Ör. Aile ziyareti'}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        {onCancel ? <Button label="Vazgeç" variant="secondary" onPress={onCancel} /> : null}
        <Button
          label={busy ? 'Kaydediliyor…' : admin ? 'İzni kaydet' : 'Talep gönder'}
          icon={admin ? 'checkmark' : 'paper-plane-outline'}
          onPress={save}
          disabled={busy || (over && !admin)}
        />
      </View>

      {picker ? (
        <BottomSheet
          title={picker === 'start' ? 'Başlangıç saati' : 'Bitiş saati'}
          onClose={() => setPicker(null)}>
          {times.map((m) => (
            <SheetOption
              key={m}
              label={minutesToTime(m)}
              selected={(picker === 'start' ? start : end) === m}
              onPress={() => {
                if (picker === 'start') setStart(m);
                else setEnd(m);
                setPicker(null);
              }}
            />
          ))}
        </BottomSheet>
      ) : null}
    </View>
  );
}

// ----------------------------------------------------------------------------
// İzin geçmişi
// ----------------------------------------------------------------------------
function HistoryRow({
  leave,
  canRemove,
  onChanged,
}: {
  leave: StaffLeave;
  canRemove: 'geri çek' | 'sil' | null;
  onChanged: (text: string) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bg, fg] = kindColor[leave.reason];
  const remove = async () => {
    setBusy(true);
    try {
      await leaveRepository.remove(leave.id);
      onChanged(leave.status === 'bekliyor' ? 'Talep geri çekildi.' : 'İzin silindi.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Silinemedi.');
      setBusy(false);
    }
  };
  return (
    <View style={styles.historyRow}>
      <View style={[styles.kindDot, { backgroundColor: bg, borderColor: fg }]} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={styles.label}>{leaveRangeLabel(leave)}</Text>
        <Text style={styles.hint}>
          {leaveReasonLabels[leave.reason]}
          {leave.reason === 'yillik' && leave.dayCount
            ? ` · ${leave.status === 'reddedildi' ? '' : '−'}${d(leave.dayCount)}`
            : ''}
          {leave.note ? ` · ${leave.note}` : ''}
        </Text>
        {leave.status === 'reddedildi' && leave.decisionNote ? (
          <Text style={[styles.small, { color: Colors.danger }]}>
            Ret nedeni: {leave.decisionNote}
          </Text>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 6 }}>
        <Badge label={leaveStatusLabels[leave.status]} tone={statusTone[leave.status]} />
        {canRemove ? (
          confirm ? (
            <View style={styles.inline}>
              <Pressable onPress={() => setConfirm(false)} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.link}>Vazgeç</Text>
              </Pressable>
              <Pressable onPress={remove} disabled={busy} accessibilityRole="button" hitSlop={8}>
                <Text style={[styles.link, { color: Colors.danger }]}>Evet, {canRemove}</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable onPress={() => setConfirm(true)} accessibilityRole="button" hitSlop={8}>
              <Text style={[styles.link, { color: Colors.danger }]}>{canRemove}</Text>
            </Pressable>
          )
        ) : null}
      </View>
    </View>
  );
}

function LeaveHistory({
  items,
  admin,
  meId,
  onChanged,
}: {
  items: StaffLeave[];
  admin: boolean;
  meId: string;
  onChanged: (text: string) => void;
}) {
  if (items.length === 0) return <Text style={styles.hint}>Kayıtlı izin yok.</Text>;
  return (
    <View>
      {items.map((l, i) => (
        <View key={l.id}>
          {i > 0 ? <Divider /> : null}
          <HistoryRow
            leave={l}
            canRemove={
              admin ? 'sil' : l.status === 'bekliyor' && l.memberId === meId ? 'geri çek' : null
            }
            onChanged={onChanged}
          />
        </View>
      ))}
    </View>
  );
}

// ----------------------------------------------------------------------------
// İzinlerim (çalışan)
// ----------------------------------------------------------------------------
export function MyLeaveCard({
  balance,
  reload,
}: {
  balance: LeaveBalance | null;
  reload: () => void;
}) {
  const { member } = useClinicSession();
  const history = useLeaveHistory(member.id);
  const holidays = useHolidays();
  const [asking, setAsking] = useState(false);
  const [showYears, setShowYears] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  const changed = (text: string) => {
    setMsg({ ok: true, text });
    setAsking(false);
    history.reload();
    reload();
  };

  return (
    <Card title="İzinlerim">
      {balance && balance.tracked ? (
        <>
          <BalanceStats b={balance} />
          <Text style={styles.hint}>{balanceExplain(balance)}</Text>
          {balance.years.length ? (
            <Pressable
              onPress={() => setShowYears((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showYears }}
              hitSlop={6}>
              <Text style={styles.link}>
                {showYears ? 'Yıllara göre ▴' : 'Hangi yıldan ne kadar kaldı ▾'}
              </Text>
            </Pressable>
          ) : null}
          {showYears ? <YearsTable b={balance} /> : null}
          {!showYears && balance.unusedOld > 0 ? (
            <Text style={[styles.small, { color: Colors.warning }]}>
              Önceki yıllardan {d(balance.unusedOld)} kullanılmamış.
            </Text>
          ) : null}
        </>
      ) : balance ? (
        <Text style={styles.hint}>
          Yıllık izin takibiniz kapalı. Yine de izin girebilirsiniz; bakiye hesaplanmaz.
        </Text>
      ) : (
        <Text style={styles.hint}>Yükleniyor…</Text>
      )}

      <Message msg={msg} />
      {asking ? (
        <LeaveRequestForm
          memberId={member.id}
          admin={false}
          balance={balance}
          holidays={holidays.data}
          onSaved={changed}
          onCancel={() => setAsking(false)}
        />
      ) : (
        <View style={styles.actions}>
          <Button
            label="İzin iste"
            icon="calendar-outline"
            onPress={() => {
              setMsg(null);
              setAsking(true);
            }}
          />
        </View>
      )}

      <Divider />
      <Text style={styles.section}>İzin geçmişim</Text>
      <LeaveHistory items={history.data} admin={false} meId={member.id} onChanged={changed} />
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Yönetim: onay bekleyen talepler
// ----------------------------------------------------------------------------
const COVER_ROLES: ClinicRole[] = ['hekim', 'yonetici', 'resepsiyonist', 'asistan', 'muhasebe'];

/** Talep edilen günlerde aynı rolden başka kimse kalmıyorsa uyarı */
function coverageWarning(
  leave: StaffLeave,
  members: TeamMember[],
  leaves: StaffLeave[],
  workingDays: number[],
) {
  const person = members.find((m) => m.id === leave.memberId);
  if (!person) return null;
  for (const role of COVER_ROLES.filter((r) => person.roles.includes(r))) {
    const label = roleLabels[role].toLocaleLowerCase('tr-TR');
    const mates = members.filter(
      (m) => m.status === 'aktif' && m.id !== person.id && m.roles.includes(role),
    );
    if (mates.length === 0) return `Klinikte başka ${label} yok; bu günlerde yerine bakan olmaz.`;
    const empty: string[] = [];
    for (let day = leave.firstDay; day <= leave.lastDay; day = addDays(day, 1)) {
      if (!workingDays.includes(isoWeekday(day))) continue;
      const allAway = mates.every((m) =>
        leaves.some(
          (l) =>
            l.memberId === m.id &&
            l.status === 'onaylandi' &&
            l.firstDay <= day &&
            l.lastDay >= day,
        ),
      );
      if (allAway) empty.push(formatDayShort(day));
    }
    if (empty.length) {
      return `${empty.slice(0, 3).join(', ')}${empty.length > 3 ? '…' : ''}: başka ${label} izinli; kimse kalmıyor.`;
    }
  }
  return null;
}

function PendingItem({
  leave,
  name,
  balance,
  warning,
  onDone,
}: {
  leave: StaffLeave;
  name: string;
  balance: LeaveBalance | undefined;
  warning: string | null;
  onDone: (text: string) => void;
}) {
  const { doctors } = useClinicSession();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const annual = leave.reason === 'yillik';
  const isDoctor = doctors.some((x) => x.id === leave.memberId);

  const decide = async (approve: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await leaveRepository.decide(leave.id, approve, approve ? '' : note);
      onDone(approve ? `${name} · izin onaylandı.` : `${name} · talep reddedildi.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Yanıtlanamadı.');
      setBusy(false);
    }
  };

  return (
    <View style={styles.pending}>
      <View style={styles.inline}>
        <Avatar name={name} size={32} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.label}>{name}</Text>
          <Text style={styles.hint}>
            {leaveRangeLabel(leave)} · {leaveReasonLabels[leave.reason]}
            {annual && leave.dayCount ? ` · ${d(leave.dayCount)}` : ''}
          </Text>
        </View>
      </View>
      {leave.note ? <Text style={styles.hint}>“{leave.note}”</Text> : null}
      {isDoctor ? <PendingAffected leave={leave} /> : null}
      {annual && balance?.tracked ? (
        <Text style={styles.small}>
          Kalan {formatDays(balance.remaining)} gün · onaylanırsa{' '}
          {formatDays(balance.remaining - (leave.dayCount ?? 0))} gün kalır.
        </Text>
      ) : null}
      {warning ? (
        <View style={styles.warn}>
          <Text style={styles.warnText}>{warning}</Text>
        </View>
      ) : null}
      {rejecting ? (
        <TextInput
          value={note}
          onChangeText={setNote}
          maxLength={300}
          placeholder="Ret nedeni (kişiye gösterilir)"
          placeholderTextColor={Colors.textMuted}
          accessibilityLabel="Ret nedeni"
          style={styles.input}
        />
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <Button
          label={rejecting ? 'Reddi gönder' : 'Reddet'}
          variant="secondary"
          onPress={() => (rejecting ? decide(false) : setRejecting(true))}
          disabled={busy}
        />
        <Button label="Onayla" icon="checkmark" onPress={() => decide(true)} disabled={busy} />
      </View>
    </View>
  );
}

export function PendingLeaves({
  leaves,
  members,
  balances,
  onDone,
}: {
  leaves: StaffLeave[];
  members: TeamMember[];
  balances: LeaveBalance[];
  onDone: (text: string) => void;
}) {
  const { clinic } = useClinicSession();
  const pending = leaves.filter((l) => l.status === 'bekliyor');
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? 'Çalışan';
  return (
    <Card title={`Onay bekleyen talepler${pending.length ? ` (${pending.length})` : ''}`}>
      {pending.length === 0 ? (
        <Text style={styles.hint}>Bekleyen izin talebi yok.</Text>
      ) : (
        pending.map((l) => (
          <PendingItem
            key={l.id}
            leave={l}
            name={nameOf(l.memberId)}
            balance={balances.find((b) => b.memberId === l.memberId)}
            warning={coverageWarning(l, members, leaves, clinic.workingDays)}
            onDone={onDone}
          />
        ))
      )}
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Yönetim: aylık çizelge
// ----------------------------------------------------------------------------
const pad2 = (n: number) => String(n).padStart(2, '0');

export function LeaveCalendar({
  members,
  holidays,
  version,
}: {
  members: TeamMember[];
  holidays: Map<string, Holiday>;
  /** Talep onaylanınca/eklenince yeniden yüklemek için */
  version: number;
}) {
  const { clinic } = useClinicSession();
  const [month, setMonth] = useState(todayKey().slice(0, 7));
  const [y, m] = month.split('-').map(Number);
  const daysIn = new Date(y, m, 0).getDate();
  const days = Array.from({ length: daysIn }, (_, i) => `${month}-${pad2(i + 1)}`);
  const load = useCallback(
    () => fetchTeamLeaves(clinic.id, days[0], days[days.length - 1]),
    // version: dışarıdaki değişiklikten sonra yeniden yükle
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clinic.id, month, version],
  );
  const { data: leaves } = useFocusLoad<StaffLeave[]>(load, [], 'İzinler yüklenemedi.');
  const people = members.filter((p) => p.status === 'aktif');
  const today = todayKey();
  const shift = (n: number) => {
    const dt = new Date(y, m - 1 + n, 1);
    setMonth(`${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}`);
  };
  const usedKinds = [...new Set(leaves.map((l) => l.reason))];

  return (
    <Card
      title="İzin çizelgesi"
      action={
        <View style={styles.inline}>
          <Pressable
            onPress={() => shift(-1)}
            accessibilityRole="button"
            accessibilityLabel="Önceki ay"
            hitSlop={8}>
            <Text style={styles.monthNav}>‹</Text>
          </Pressable>
          <Text style={styles.label}>
            {monthNames[m - 1]} {y}
          </Text>
          <Pressable
            onPress={() => shift(1)}
            accessibilityRole="button"
            accessibilityLabel="Sonraki ay"
            hitSlop={8}>
            <Text style={styles.monthNav}>›</Text>
          </Pressable>
        </View>
      }>
      <View style={styles.calWrap}>
        {/* İsimler sabit; günler yatay kayar */}
        <View>
          <View style={styles.calHeadSpacer} />
          {people.map((p) => (
            <Text key={p.id} style={[styles.calName, styles.calNameText]} numberOfLines={1}>
              {p.name}
            </Text>
          ))}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator style={{ flex: 1 }}>
          <View>
            <View style={styles.calRow}>
              {days.map((day) => {
                const wd = isoWeekday(day);
                const h = holidays.get(day);
                const off = !clinic.workingDays.includes(wd) || (h && !h.half);
                return (
                  <View key={day} style={[styles.calHead, off && styles.calOff]}>
                    <Text style={[styles.calHeadDay, day === today && { color: Colors.primary }]}>
                      {Number(day.slice(8))}
                    </Text>
                    <Text style={styles.calHeadWd}>{weekDayShort[wd - 1].slice(0, 2)}</Text>
                  </View>
                );
              })}
            </View>
            {people.map((p) => (
              <View key={p.id} style={styles.calRow}>
                {days.map((day) => {
                  const wd = isoWeekday(day);
                  const h = holidays.get(day);
                  const off = !clinic.workingDays.includes(wd) || (h && !h.half);
                  const l = leaves.find(
                    (x) => x.memberId === p.id && x.firstDay <= day && x.lastDay >= day,
                  );
                  const fg = l ? kindColor[l.reason][1] : Colors.text;
                  const pending = l?.status === 'bekliyor';
                  const show = l && !off;
                  return (
                    <View
                      key={day}
                      accessibilityLabel={
                        l
                          ? `${p.name} ${formatDayShort(day)} ${leaveReasonLabels[l.reason]}${pending ? ', onay bekliyor' : ''}`
                          : undefined
                      }
                      style={[
                        styles.calCell,
                        off && styles.calOff,
                        show && { backgroundColor: `${fg}${pending ? '1F' : '59'}` },
                        show && pending && styles.calPending,
                        show && pending && { borderColor: fg },
                      ]}>
                      {show && (l.half || l.start != null) ? (
                        <Text style={[styles.calHalf, { color: fg }]}>½</Text>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
        </ScrollView>
      </View>
      <View style={styles.legend}>
        {(usedKinds.length ? usedKinds : (['yillik'] as LeaveKind[])).map((k) => (
          <View key={k} style={styles.inline}>
            <View
              style={[
                styles.legendSwatch,
                { backgroundColor: `${kindColor[k][1]}59`, borderColor: kindColor[k][1] },
              ]}
            />
            <Text style={styles.small}>{leaveReasonLabels[k]}</Text>
          </View>
        ))}
        <View style={styles.inline}>
          <View
            style={[styles.legendSwatch, styles.calPending, { borderColor: Colors.textMuted }]}
          />
          <Text style={styles.small}>Onay bekliyor</Text>
        </View>
        <View style={styles.inline}>
          <View style={[styles.legendSwatch, styles.calOff]} />
          <Text style={styles.small}>Pazar / resmi tatil</Text>
        </View>
      </View>
      {days.some((day) => holidays.has(day)) ? (
        <Text style={styles.small}>
          {days
            .filter((day) => holidays.has(day))
            .map(
              (day) =>
                `${Number(day.slice(8))} ${monthNames[m - 1]} ${holidays.get(day)!.name}${holidays.get(day)!.half ? ' (yarım gün)' : ''}`,
            )
            .join(' · ')}
        </Text>
      ) : null}
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Yönetim: bakiye listesi
// ----------------------------------------------------------------------------
export function BalanceList({
  balances,
  pendingByMember,
  selectedId,
  onSelect,
}: {
  balances: LeaveBalance[];
  pendingByMember: Map<string, number>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const list = balances.filter((b) => b.active);
  return (
    <Card title="Yıllık izin bakiyeleri">
      {list.map((b) => {
        const selected = b.memberId === selectedId;
        const pending = pendingByMember.get(b.memberId) ?? 0;
        return (
          <Pressable
            key={b.memberId}
            onPress={() => onSelect(b.memberId)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            style={({ pressed }) => [
              styles.listRow,
              selected && styles.listRowSelected,
              pressed && { opacity: 0.8 },
            ]}>
            <Avatar name={b.name} size={36} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.label} numberOfLines={1}>
                {b.name}
              </Text>
              <Text style={styles.hint} numberOfLines={1}>
                {!b.tracked
                  ? 'Takip kapalı'
                  : !b.startedOn
                    ? 'İşe başlama girilmemiş'
                    : `Hak ${formatDays(b.entitled)} · kullanılan ${formatDays(b.opening + b.used)}`}
              </Text>
            </View>
            {pending > 0 ? <Badge label={`${pending} talep`} tone="warning" /> : null}
            {b.tracked && b.startedOn ? (
              <View style={styles.remain}>
                <Text style={[styles.remainValue, b.remaining < 0 && { color: Colors.danger }]}>
                  {formatDays(b.remaining)}
                </Text>
                <Text style={styles.small}>kalan</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Yönetim: kişinin izin hesabı
// ----------------------------------------------------------------------------
export function PersonLeave({
  balance,
  holidays,
  onChanged,
}: {
  balance: LeaveBalance;
  holidays: Map<string, Holiday>;
  /** Kart yeniden açılır; mesaj üstte gösterilir */
  onChanged: (text: string) => void;
}) {
  const { clinic, member } = useClinicSession();
  const history = useLeaveHistory(balance.memberId);
  const [tracked, setTracked] = useState(balance.tracked);
  const [openingText, setOpeningText] = useState(
    balance.opening ? formatDays(balance.opening) : '',
  );
  const [overrideText, setOverrideText] = useState(
    balance.override ? String(balance.override) : '',
  );
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  const changed = (text: string) => {
    setMsg({ ok: true, text });
    setAdding(false);
    history.reload();
    onChanged(text);
  };

  const saveSettings = async () => {
    const opening = openingText.trim() ? Number(openingText.replace(',', '.')) : 0;
    const override = overrideText.trim() ? Number(overrideText) : null;
    if (!Number.isFinite(opening) || opening < 0 || (opening * 2) % 1 !== 0) {
      setMsg({ ok: false, text: 'Açılış kullanımı gün sayısı olmalı (yarım gün için 0,5).' });
      return;
    }
    if (override != null && (!Number.isInteger(override) || override < 1 || override > 60)) {
      setMsg({ ok: false, text: 'Klinik kararı 1–60 gün arasında tam sayı olmalı.' });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await leaveSettingsRepository.save(clinic.id, balance.memberId, {
        tracked,
        opening,
        override,
      });
      onChanged(`${balance.name} · izin ayarları kaydedildi.`);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Kaydedilemedi.' });
    } finally {
      setBusy(false);
    }
  };

  const lawRule =
    balance.age != null && (balance.age >= 50 || balance.age <= 18)
      ? `${balance.age} yaş: kıdemden bağımsız en az 20 gün (otomatik).`
      : balance.age != null
        ? `${balance.age} yaş: kıdeme göre 14 / 20 / 26 gün.`
        : 'Doğum tarihi girilmemiş: 18 yaş ve altı, 50 yaş ve üstü kuralı uygulanamıyor.';

  return (
    <Card>
      <View style={styles.inline}>
        <Avatar name={balance.name} size={44} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.personName}>{balance.name}</Text>
          <Text style={styles.hint}>{balanceExplain(balance)}</Text>
        </View>
      </View>

      {balance.tracked ? (
        <>
          <BalanceStats b={balance} />
          <Text style={styles.section}>Hak ediş · yıllara göre</Text>
          <YearsTable b={balance} />
        </>
      ) : (
        <Text style={styles.hint}>Yıllık izin takibi kapalı; bakiye hesaplanmıyor.</Text>
      )}

      <Divider />
      <Text style={styles.section}>Hesap ayarları</Text>
      <SwitchRow
        label="Yıllık izin takibi"
        hint={
          tracked ? 'Bakiye hesaplanır; talep kalan izni aşamaz.' : 'Kapalı: ör. klinik sahibi.'
        }
        value={tracked}
        onChange={(v) => {
          setTracked(v);
          setMsg(null);
        }}
      />
      <TextField
        label="Açılış kullanımı (gün)"
        value={openingText}
        onChangeText={(t) => {
          setOpeningText(t);
          setMsg(null);
        }}
        keyboardType="decimal-pad"
        placeholder="0"
        maxLength={5}
        hint="Sistemi kullanmaya başlamadan önce kullandığı toplam yıllık izin."
      />
      <View style={styles.ruleBox}>
        <Text style={styles.label}>Yıllık hak</Text>
        <Text style={styles.small}>{lawRule}</Text>
      </View>
      <TextField
        label="Klinik daha fazla veriyorsa (gün/yıl)"
        value={overrideText}
        onChangeText={(t) => {
          setOverrideText(t.replace(/[^0-9]/g, ''));
          setMsg(null);
        }}
        keyboardType="number-pad"
        placeholder="Kanuni hak"
        maxLength={2}
        hint="Boş bırakılırsa kanuni hak. Kanuni haktan azsa dikkate alınmaz."
      />
      <Message msg={msg} />
      <View style={styles.actions}>
        <Button
          label={busy ? 'Kaydediliyor…' : 'Ayarları kaydet'}
          icon="checkmark"
          variant="secondary"
          onPress={saveSettings}
          disabled={busy}
        />
      </View>

      <Divider />
      <View style={styles.inline}>
        <Text style={[styles.section, { flex: 1 }]}>İzin geçmişi</Text>
        {!adding ? (
          <Pressable onPress={() => setAdding(true)} accessibilityRole="button" hitSlop={6}>
            <Text style={styles.link}>+ Adına izin gir</Text>
          </Pressable>
        ) : null}
      </View>
      {adding ? (
        <LeaveRequestForm
          memberId={balance.memberId}
          memberName={balance.name}
          admin
          balance={balance}
          holidays={holidays}
          onSaved={changed}
          onCancel={() => setAdding(false)}
        />
      ) : null}
      <LeaveHistory items={history.data} admin meId={member.id} onChanged={changed} />
    </Card>
  );
}

const CELL = 26;

const styles = StyleSheet.create({
  hint: { fontSize: 13, color: Colors.textSecondary, lineHeight: 19 },
  small: { fontSize: 12, color: Colors.textSecondary, lineHeight: 18 },
  label: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  section: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.textSecondary },
  personName: { fontSize: 20, fontFamily: Fonts.heading, color: Colors.text },
  muted: { color: Colors.textSecondary },
  error: { fontSize: 13, color: Colors.danger },
  link: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.primary },
  inline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  grow: { flexGrow: 1, flexBasis: 150 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, flexWrap: 'wrap' },
  form: {
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.background,
  },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  stat: {
    flexGrow: 1,
    flexBasis: 104,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: Radius.md,
    backgroundColor: Colors.background,
    gap: 2,
  },
  statStrong: { backgroundColor: Colors.primarySoft },
  statValue: {
    fontSize: 22,
    fontFamily: Fonts.heading,
    color: Colors.text,
    fontVariant: ['tabular-nums'],
  },
  statLabel: { fontSize: 12, color: Colors.textSecondary },
  table: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    overflow: 'hidden',
  },
  tr: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingHorizontal: 8,
    paddingVertical: 7,
    gap: 8,
  },
  th: { borderTopWidth: 0, backgroundColor: Colors.background },
  tdText: { fontSize: 13, color: Colors.text, fontVariant: ['tabular-nums'] },
  thText: { fontFamily: Fonts.bodySemi, color: Colors.textSecondary, fontSize: 12 },
  num: { width: 64, textAlign: 'right' },
  warn: { backgroundColor: Colors.warningSoft, borderRadius: Radius.md, padding: 10 },
  warnText: { fontSize: 13, color: '#8A3A06', lineHeight: 19 },
  deduct: {
    gap: 6,
    padding: 12,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  deductOver: { borderColor: Colors.danger, backgroundColor: Colors.dangerSoft },
  deductRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  deductLabel: { fontSize: 14, color: Colors.textSecondary },
  deductValue: { fontSize: 18, fontFamily: Fonts.heading, color: Colors.text },
  historyRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    paddingVertical: 10,
    alignItems: 'flex-start',
  },
  kindDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, marginTop: 5 },
  pending: {
    gap: 8,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#F3D3AE',
    backgroundColor: '#FFFBF5',
  },
  input: {
    minHeight: 44,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    fontSize: 15,
    color: Colors.text,
    backgroundColor: Colors.surface,
  },
  monthNav: { fontSize: 22, color: Colors.primary, paddingHorizontal: 6 },
  calWrap: { flexDirection: 'row' },
  calHeadSpacer: { height: 36 },
  calRow: { flexDirection: 'row', alignItems: 'center' },
  calName: { width: 116, height: CELL, paddingRight: 8, lineHeight: CELL },
  calNameText: { fontSize: 13, color: Colors.text },
  calHead: { width: CELL, height: 36, alignItems: 'center', justifyContent: 'center' },
  calHeadDay: { fontSize: 11, fontFamily: Fonts.bodySemi, color: Colors.text },
  calHeadWd: { fontSize: 9, color: Colors.textMuted },
  calCell: {
    width: CELL,
    height: CELL,
    borderWidth: 1,
    borderColor: '#EEF1F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calOff: { backgroundColor: '#EEF1F0' },
  calPending: { borderStyle: 'dashed', borderWidth: 1.5 },
  calHalf: { fontSize: 12, fontFamily: Fonts.bodyBold },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  legendSwatch: {
    width: 14,
    height: 14,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: 8,
    borderRadius: Radius.md,
  },
  listRowSelected: { backgroundColor: Colors.primarySoft },
  remain: { alignItems: 'flex-end', minWidth: 44 },
  remainValue: { fontSize: 18, fontFamily: Fonts.heading, color: Colors.primaryDeep },
  ruleBox: { gap: 4, padding: 12, borderRadius: Radius.md, backgroundColor: Colors.background },
});
