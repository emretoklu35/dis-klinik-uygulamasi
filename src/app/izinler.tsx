/**
 * Hekim izinleri ve kapalı saatler: hekim kendi için izin talep eder; sahip/yönetici talepleri
 * onaylar ya da reddeder, talep beklemeden de doğrudan izin girer. Onaylı izinleri randevu veren
 * herkes görür (türü yalnızca hekim ve yönetim görür). Ekibin yıllık izin bakiyesi Ayarlar › Ekip'te.
 */

import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { BottomSheet, SheetOption } from '@/components/bottom-sheet';
import { Badge, Button, Card, CenteredMessage, Chip, Screen, TextField } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { useAppointmentsRange } from '@/features/appointments/hooks';
import {
  appointmentHitsLeave,
  formatDays,
  LEAVE_REASONS,
  leaveHalfLabels,
  leaveRangeLabel,
  leaveReasonLabels,
  leaveRepository,
  leaveStatusLabels,
  useLeaves,
  type DoctorLeave,
  type LeaveHalf,
  type LeaveReason,
} from '@/features/appointments/leaves';
import type { Appointment } from '@/features/appointments/types';
import { useClinicSession, type StaffRef } from '@/features/session/session-context';
import { useIsWideLayout } from '@/hooks/use-is-wide-layout';
import {
  addDays,
  formatDateInput,
  formatDayShort,
  minutesToTime,
  parseDateInput,
  todayKey,
} from '@/lib/dates';

type Span = 'gun' | 'yarim' | 'saat';
const statusTone = { bekliyor: 'warning', onaylandi: 'success', reddedildi: 'danger' } as const;

/** Randevu bu izne denk geliyor mu? (iptal/gelmedi/tamamlanan hariç) */
function hits(leave: DoctorLeave, a: Appointment) {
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

// ----------------------------------------------------------------------------
// İzin formu: hekim için talep, yönetim için doğrudan (onaylı) kayıt
// ----------------------------------------------------------------------------
function LeaveForm({
  admin,
  doctors,
  me,
  onSaved,
}: {
  admin: boolean;
  doctors: StaffRef[];
  me: StaffRef;
  onSaved: (text: string) => void;
}) {
  const { clinic } = useClinicSession();
  const today = todayKey();
  const iAmDoctor = doctors.some((d) => d.id === me.id);
  const [doctorId, setDoctorId] = useState(iAmDoctor ? me.id : (doctors[0]?.id ?? ''));
  const [firstText, setFirstText] = useState(formatDateInput(addDays(today, 1)));
  const [lastText, setLastText] = useState(formatDateInput(addDays(today, 1)));
  const [span, setSpan] = useState<Span>('gun');
  const [half, setHalf] = useState<LeaveHalf>('sabah');
  const [start, setStart] = useState(14 * 60);
  const [end, setEnd] = useState(clinic.closeMin);
  const [picker, setPicker] = useState<'start' | 'end' | null>(null);
  const [reason, setReason] = useState<LeaveReason>('yillik');
  const hourly = span === 'saat';
  // Yarım gün: açılış–gün ortası / gün ortası–kapanış (veritabanıyla aynı yuvarlama)
  const mid = clinic.openMin + Math.floor((clinic.closeMin - clinic.openMin) / 2 / 30) * 30;
  const range =
    span === 'yarim'
      ? half === 'sabah'
        ? [clinic.openMin, mid]
        : [mid, clinic.closeMin]
      : hourly
        ? [start, end]
        : null;
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const first = parseDateInput(firstText);
  const lastParsed = span !== 'gun' ? first : parseDateInput(lastText);
  const last = lastParsed && first && lastParsed < first ? null : lastParsed;
  const valid = !!first && !!last && first >= today && (!hourly || start < end);
  const { data: appts } = useAppointmentsRange(first ?? today, last ?? first ?? today);
  const draft: DoctorLeave = {
    id: 'yeni',
    memberId: doctorId,
    firstDay: first ?? today,
    lastDay: last ?? first ?? today,
    start: range ? range[0] : null,
    end: range ? range[1] : null,
    half: span === 'yarim' ? half : null,
    dayCount: null,
    reason,
    note: null,
    status: 'onaylandi',
    decisionNote: null,
    requestedBy: me.id,
    decidedBy: null,
    decidedAt: null,
    createdAt: '',
  };
  const affected = valid
    ? appts.filter((a) => a.doctorMemberId === doctorId && hits(draft, a))
    : [];

  const step = Math.min(30, clinic.slotMin || 30);
  const times: number[] = [];
  for (let m = clinic.openMin; m <= clinic.closeMin; m += step) times.push(m);

  const save = async () => {
    setError(null);
    if (!first) return setError('Başlangıç gününü GG.AA.YYYY biçiminde yazın.');
    if (first < today) return setError('Geçmiş bir gün için izin girilemez.');
    if (!last) return setError('Bitiş günü geçersiz ya da başlangıçtan önce.');
    if (hourly && start >= end) return setError('Başlangıç saati bitişten önce olmalı.');
    if (!doctorId) return setError('Hekim seçin.');
    if (hourly && reason === 'yillik')
      return setError(
        'Yıllık izin tüm gün ya da yarım gün girilir; saatli izin için başka tür seçin.',
      );
    setBusy(true);
    try {
      await leaveRepository.request(clinic.id, {
        memberId: doctorId,
        firstDay: first,
        lastDay: last,
        half: span === 'yarim' ? half : null,
        start: hourly ? start : null,
        end: hourly ? end : null,
        reason,
        note,
      });
      setNote('');
      onSaved(
        admin
          ? 'İzin kaydedildi ve takvime işlendi.'
          : 'Talebiniz gönderildi; yönetici onaylayınca takvime işlenir.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={admin ? 'İzin ya da kapalı saat ekle' : 'İzin talep et'}>
      <Text style={styles.hint}>
        {admin
          ? 'Yönetimin girdiği izin onay beklemeden takvime işlenir.'
          : 'Talebiniz yöneticinin iş kutusuna düşer. Onaylanana kadar takvim değişmez.'}
      </Text>

      {admin ? (
        <View style={styles.field}>
          <Text style={styles.label}>Hekim</Text>
          <View style={styles.chips}>
            {doctors.map((d) => (
              <Chip
                key={d.id}
                label={d.name}
                selected={doctorId === d.id}
                onPress={() => setDoctorId(d.id)}
              />
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.field}>
        <Text style={styles.label}>Süre</Text>
        <View style={styles.chips}>
          <Chip label="Tüm gün" selected={span === 'gun'} onPress={() => setSpan('gun')} />
          <Chip label="Yarım gün" selected={span === 'yarim'} onPress={() => setSpan('yarim')} />
          <Chip
            label="Saat aralığı"
            selected={hourly}
            onPress={() => {
              setSpan('saat');
              if (reason === 'yillik') setReason('kongre');
            }}
          />
        </View>
      </View>

      <View style={styles.row}>
        <View style={styles.grow}>
          <TextField
            label={span !== 'gun' ? 'Gün' : 'İlk gün'}
            value={firstText}
            onChangeText={setFirstText}
            placeholder="GG.AA.YYYY"
            keyboardType="numbers-and-punctuation"
          />
        </View>
        {span === 'yarim' ? (
          <View style={[styles.grow, styles.field]}>
            <Text style={styles.label}>Hangi yarım</Text>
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
          </View>
        ) : !hourly ? (
          <View style={styles.grow}>
            <TextField
              label="Son gün"
              value={lastText}
              onChangeText={setLastText}
              placeholder="GG.AA.YYYY"
              keyboardType="numbers-and-punctuation"
            />
          </View>
        ) : (
          <View style={[styles.grow, styles.field]}>
            <Text style={styles.label}>Saat</Text>
            <View style={styles.chips}>
              <Chip label={minutesToTime(start)} onPress={() => setPicker('start')} />
              <Text style={styles.dash}>–</Text>
              <Chip label={minutesToTime(end)} onPress={() => setPicker('end')} />
            </View>
          </View>
        )}
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Neden</Text>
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
        {reason === 'yillik' ? (
          <Text style={styles.small}>
            Yıllık izin bakiyeden düşer; Pazar ve resmi tatiller sayılmaz.
          </Text>
        ) : null}
      </View>

      <TextField
        label="Not (isteğe bağlı)"
        value={note}
        onChangeText={setNote}
        maxLength={300}
        placeholder="Ör. İzmir'deki implantoloji kongresi"
      />

      {valid && affected.length > 0 ? (
        <View style={styles.warn}>
          <Text style={styles.warnText}>
            Bu aralıkta {affected.length} randevu var (
            {affected.slice(0, 3).map(apptLine).join(', ')}
            {affected.length > 3 ? '…' : ''}).{' '}
            {admin
              ? 'Kaydedince resepsiyonun iş kutusuna “yeni saat verilecek” olarak düşer.'
              : 'Onaylanırsa resepsiyon hastaları arayıp yeni saat verir.'}
          </Text>
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <Button
          label={busy ? 'Kaydediliyor…' : admin ? 'İzni kaydet' : 'Talep gönder'}
          icon={admin ? 'checkmark' : 'paper-plane-outline'}
          onPress={save}
          disabled={busy}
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
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Yönetim: bekleyen talepler
// ----------------------------------------------------------------------------
function PendingRequest({
  leave,
  doctorName,
  affected,
  onDone,
}: {
  leave: DoctorLeave;
  doctorName: string;
  affected: Appointment[];
  onDone: (text: string) => void;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const decide = async (approve: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await leaveRepository.decide(leave.id, approve, approve ? '' : note);
      onDone(
        approve
          ? `${doctorName} · izin onaylandı ve takvime işlendi.`
          : `${doctorName} · talep reddedildi.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Yanıtlanamadı.');
      setBusy(false);
    }
  };

  return (
    <View style={styles.pending}>
      <View style={styles.itemHead}>
        <Text style={styles.itemTitle}>
          {doctorName} · {leaveRangeLabel(leave)}
        </Text>
        <Badge
          label={`${leaveReasonLabels[leave.reason]}${leave.dayCount ? ` · ${formatDays(leave.dayCount)} gün` : ''}`}
          tone="warning"
        />
      </View>
      {leave.note ? <Text style={styles.hint}>“{leave.note}”</Text> : null}
      <Text style={styles.small}>
        {affected.length === 0
          ? 'Bu aralıkta randevusu yok.'
          : `Etkilenecek randevular (${affected.length}): ${affected.map(apptLine).join(', ')}`}
      </Text>
      {rejecting ? (
        <View style={styles.field}>
          <Text style={styles.label}>Ret nedeni (hekime gösterilir)</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            maxLength={300}
            placeholder="Ör. O gün iki cerrahi var, başka bir gün olabilir mi?"
            placeholderTextColor={Colors.textMuted}
            accessibilityLabel="Ret nedeni"
            style={styles.input}
          />
        </View>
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

// ----------------------------------------------------------------------------
// Liste satırı (taleplerim / yaklaşan izinler)
// ----------------------------------------------------------------------------
function LeaveRow({
  leave,
  title,
  showStatus,
  removeLabel,
  onRemoved,
}: {
  leave: DoctorLeave;
  title: string;
  showStatus: boolean;
  /** Boşsa silme düğmesi gösterilmez */
  removeLabel?: string;
  onRemoved: (text: string) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await leaveRepository.remove(leave.id);
      onRemoved(leave.status === 'bekliyor' ? 'Talep geri çekildi.' : 'İzin silindi.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Silinemedi.');
      setBusy(false);
    }
  };
  return (
    <View style={styles.item}>
      <View style={styles.itemHead}>
        <View style={{ flex: 1, minWidth: 180, gap: 2 }}>
          <Text style={styles.itemTitle}>{title}</Text>
          <Text style={styles.hint}>
            {leaveReasonLabels[leave.reason]}
            {leave.note ? ` · ${leave.note}` : ''}
          </Text>
          {leave.status === 'reddedildi' && leave.decisionNote ? (
            <Text style={[styles.small, { color: Colors.danger }]}>
              Ret nedeni: {leave.decisionNote}
            </Text>
          ) : null}
        </View>
        {showStatus ? (
          <Badge label={leaveStatusLabels[leave.status]} tone={statusTone[leave.status]} />
        ) : null}
        {removeLabel ? (
          confirm ? (
            <View style={styles.inline}>
              <Pressable onPress={() => setConfirm(false)} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.link}>Vazgeç</Text>
              </Pressable>
              <Pressable onPress={remove} disabled={busy} accessibilityRole="button" hitSlop={8}>
                <Text style={[styles.link, { color: Colors.danger }]}>Evet, {removeLabel}</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable onPress={() => setConfirm(true)} accessibilityRole="button" hitSlop={8}>
              <Text style={[styles.link, { color: Colors.danger }]}>{removeLabel}</Text>
            </Pressable>
          )
        ) : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

// ----------------------------------------------------------------------------
// Ekran
// ----------------------------------------------------------------------------
export default function LeavesScreen() {
  const { member, doctors, can } = useClinicSession();
  const isWide = useIsWideLayout();
  const admin = can('klinik.yonet');
  const isDoctor = doctors.some((d) => d.id === member.id);
  const { data: all, loading, error, reload } = useLeaves();
  // Bu ekran hekim izinleri ve takvim içindir; ekibin diğer izinleri Ayarlar › Ekip › İzinler'de
  const leaves = all.filter((l) => doctors.some((d) => d.id === l.memberId));
  const [flash, setFlash] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);
  const today = todayKey();
  const nameOf = (id: string) => doctors.find((d) => d.id === id)?.name ?? 'Hekim';

  const pending = admin ? leaves.filter((l) => l.status === 'bekliyor') : [];
  const mine = leaves.filter(
    (l) => l.memberId === member.id && (l.status !== 'onaylandi' || l.lastDay >= today),
  );
  const upcoming = leaves.filter((l) => l.status === 'onaylandi' && l.lastDay >= today);

  // Bekleyen taleplerin etkileyeceği randevular tek sorguda
  const pFrom = pending.reduce((m, l) => (l.firstDay < m ? l.firstDay : m), today);
  const pTo = pending.reduce((m, l) => (l.lastDay > m ? l.lastDay : m), today);
  const { data: pendingAppts } = useAppointmentsRange(pFrom, pTo);

  const done = (text: string) => {
    setFlash(text);
    setFormKey((k) => k + 1);
    reload();
  };

  const canRequest = admin ? doctors.length > 0 : isDoctor;

  return (
    <Screen
      title="İzinler"
      subtitle={
        admin
          ? 'Hekim izinleri ve kapalı saatler · talepleri onaylayın ya da doğrudan ekleyin'
          : isDoctor
            ? 'İzin talep edin; yönetici onaylayınca takvime işlenir'
            : 'Onaylı hekim izinleri'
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
          <CenteredMessage icon="alert-circle-outline" title={error} />
        </Card>
      ) : null}

      <View style={[styles.columns, isWide && styles.columnsWide]}>
        <View style={[styles.col, isWide && { flex: 3 }]}>
          {admin ? (
            <Card title={`Onay bekleyen talepler${pending.length ? ` (${pending.length})` : ''}`}>
              {pending.length === 0 ? (
                <Text style={styles.hint}>
                  {loading ? 'Yükleniyor…' : 'Bekleyen izin talebi yok.'}
                </Text>
              ) : (
                pending.map((l) => (
                  <PendingRequest
                    key={l.id}
                    leave={l}
                    doctorName={nameOf(l.memberId)}
                    affected={pendingAppts.filter(
                      (a) => a.doctorMemberId === l.memberId && hits(l, a),
                    )}
                    onDone={done}
                  />
                ))
              )}
            </Card>
          ) : null}
          {canRequest ? (
            <LeaveForm key={formKey} admin={admin} doctors={doctors} me={member} onSaved={done} />
          ) : null}
        </View>

        <View style={[styles.col, isWide && { flex: 2 }]}>
          {isDoctor && !admin ? (
            <Card title="Taleplerim">
              {mine.length === 0 ? (
                <Text style={styles.hint}>Henüz izin talebiniz yok.</Text>
              ) : (
                mine.map((l) => (
                  <LeaveRow
                    key={l.id}
                    leave={l}
                    title={leaveRangeLabel(l)}
                    showStatus
                    removeLabel={l.status === 'bekliyor' ? 'geri çek' : undefined}
                    onRemoved={done}
                  />
                ))
              )}
            </Card>
          ) : null}
          <Card title="Yaklaşan izinler">
            {upcoming.length === 0 ? (
              <Text style={styles.hint}>{loading ? 'Yükleniyor…' : 'Yaklaşan izin yok.'}</Text>
            ) : (
              upcoming.map((l) => (
                <LeaveRow
                  key={l.id}
                  leave={l}
                  title={`${nameOf(l.memberId)} · ${leaveRangeLabel(l)}`}
                  showStatus={false}
                  removeLabel={admin ? 'sil' : undefined}
                  onRemoved={done}
                />
              ))
            )}
            {!admin ? (
              <Text style={styles.small}>
                İzinleri yalnızca sahip ve yönetici ekler ya da siler.
              </Text>
            ) : null}
          </Card>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  columns: { gap: Spacing.lg },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  col: { gap: Spacing.lg, minWidth: 0 },
  hint: { fontSize: 13, color: Colors.textSecondary, lineHeight: 19 },
  small: { fontSize: 12, color: Colors.textSecondary, lineHeight: 18 },
  field: { gap: 6 },
  label: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  grow: { flexGrow: 1, flexBasis: 200 },
  dash: { fontSize: 16, color: Colors.textSecondary },
  warn: { backgroundColor: Colors.warningSoft, borderRadius: Radius.md, padding: 12 },
  warnText: { fontSize: 13, color: '#8A3A06', lineHeight: 19 },
  error: { fontSize: 13, color: Colors.danger },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' },
  pending: {
    gap: 8,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#F3D3AE',
    backgroundColor: '#FFFBF5',
  },
  item: {
    gap: 6,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#F0F3F2',
  },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  itemTitle: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text, flexShrink: 1 },
  inline: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  link: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.primary },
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
