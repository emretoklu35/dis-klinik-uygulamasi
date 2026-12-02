/**
 * Randevu formu (yeni ve düzenleme). Tam ekran çalışır: içerik kayar, altta İptal/Kaydet
 * sabit kalır. Randevu hekime göre verilir: gün ve saat hekimin mesaisinden seçilir, koltuk
 * kendiliğinden atanır (önce hekimin koltuğu). Hasta, hekim ve tür alttan açılan pencereyle seçilir.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet, SheetOption } from '@/components/bottom-sheet';
import { Card, Chip } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { PatientAvatar } from '@/features/patients/components';
import { usePatientList } from '@/features/patients/hooks';
import { fullName } from '@/features/patients/utils';
import {
  useClinicSession,
  type ClinicInfo,
  type StaffRef,
} from '@/features/session/session-context';
import { useIsWideLayout } from '@/hooks/use-is-wide-layout';
import {
  addDays,
  formatDateInput,
  formatDayLong,
  formatDayShort,
  fromDateKey,
  isoWeekday,
  localDateTime,
  parseDateInput,
  timeToMinutes,
  todayKey,
  weekDayShort,
} from '@/lib/dates';

import { checkSlot, closedReason, doctorDay, doctorDayLabel, insideShift } from './availability';

import {
  durationOptions,
  isWorkingDay,
  nextWorkingDay,
  nextWorkingDays,
  NO_PATIENT_LABEL,
  timeSlots,
  visitTypeColors,
  visitTypeLabels,
  VISIT_TYPE_ORDER,
} from './clinic';
import { procedureDuration, typeDuration } from './durations';
import { useAppointmentsRange } from './hooks';
import { fetchApprovedLeaves, useApprovedLeaves } from './leaves';
import { appointmentRepository } from './repository';
import type { AppointmentInput, VisitType } from './types';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type AppointmentFormValues = {
  patient: { id: string; name: string; phone?: string } | null;
  /** Hasta seçmeden devam (hasta sonra bağlanır) */
  noPatient: boolean;
  date: string; // gün anahtarı
  time: string | null;
  durationMin: number;
  visitType: VisitType;
  doctorMemberId: string;
  /** Elle seçilen koltuk ('' = otomatik: önce hekimin koltuğu, yoksa boş olan ilk koltuk) */
  chairId: string;
  deskNote: string;
  /** Yalnızca hekim */
  procedure: string;
  /** Yalnızca hekim */
  clinicalNote: string;
};

export function emptyAppointmentForm(
  ctx: { clinic: ClinicInfo; doctors: StaffRef[]; chairs: StaffRef[]; member: StaffRef },
  overrides: Partial<AppointmentFormValues> = {},
): AppointmentFormValues {
  // Formu açan kişi hekimse varsayılan hekim kendisi olsun.
  const me = ctx.doctors.find((d) => d.id === ctx.member.id);
  const visitType = overrides.visitType ?? 'muayene';
  return {
    patient: null,
    noPatient: false,
    date: nextWorkingDay(todayKey(), ctx.clinic),
    time: null,
    // Süre türün varsayılanından gelir (Ayarlar → Randevu Süreleri)
    durationMin: typeDuration(ctx.clinic.durations, visitType) ?? 30,
    visitType,
    doctorMemberId: (me ?? ctx.doctors[0])?.id ?? '',
    chairId: '',
    deskNote: '',
    procedure: '',
    clinicalNote: '',
    ...overrides,
  };
}

type Errors = Partial<Record<'patient' | 'date' | 'time' | 'doctor' | 'form', string>>;
type Sheet = 'patient' | 'doctor' | 'chair' | 'date' | 'type' | null;

const MIN_DURATION = 10;
const MAX_DURATION = 240;
/** Tarih şeridindeki gün sayısı */
const STRIP_DAYS = 6;
/** "İlk boş saat" bu kadar gün ileriye bakar */
const SEARCH_DAYS = 42;

/** Uygunluk gerekçesinin saat düğmesi altındaki kısa hali */
function shortReason(reason: string) {
  if (reason === 'Bu saatte boş koltuk yok.') return 'Koltuk yok';
  if (reason.includes('meşgul')) return 'Dolu';
  if (reason.includes('Geçmiş')) return 'Geçti';
  if (reason.includes('sığmıyor') || reason.includes('Öğle')) return 'Sığmıyor';
  return 'Uygun değil';
}

/** "0500 000 00 01" → "0500 *** ** 01" (ekranda tam numara gösterilmez) */
function maskPhone(phone: string) {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return phone;
  return `${digits.slice(0, 4)} *** ** ${digits.slice(-2)}`;
}

function initialsOf(name: string) {
  return name
    .replace(/^(Dr\.|Dt\.)\s*/i, '')
    .split(/\s+/)
    .filter((w) => /^\p{L}/u.test(w))
    .slice(0, 2)
    .map((w) => w[0].toLocaleUpperCase('tr-TR'))
    .join('');
}

// ----------------------------------------------------------------------------
// Küçük yapı taşları
// ----------------------------------------------------------------------------
function FieldLabel({
  icon,
  label,
  required,
}: {
  icon?: IconName;
  label: string;
  required?: boolean;
}) {
  return (
    <View style={styles.fieldLabel}>
      {icon ? <Ionicons name={icon} size={18} color={Colors.textSecondary} /> : null}
      <Text style={styles.fieldLabelText}>
        {label}
        {required ? <Text style={{ color: Colors.danger }}> *</Text> : null}
      </Text>
    </View>
  );
}

function SelectBox({
  children,
  onPress,
  accessibilityLabel,
  error,
  style,
}: {
  children: ReactNode;
  onPress: () => void;
  accessibilityLabel: string;
  error?: boolean;
  style?: object;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.selectBox,
        error && { borderColor: Colors.danger },
        pressed && { opacity: 0.7 },
        style,
      ]}>
      {children}
    </Pressable>
  );
}

function Initials({ name, size = 44 }: { name: string; size?: number }) {
  return (
    <View style={[styles.initials, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={styles.initialsText}>{initialsOf(name) || '·'}</Text>
    </View>
  );
}

function Section({
  icon,
  title,
  open,
  onToggle,
  children,
}: {
  icon: IconName;
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.sectionHead}>
        <View style={styles.sectionIcon}>
          <Ionicons name={icon} size={20} color={Colors.primary} />
        </View>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={Colors.primary} />
      </Pressable>
      {open ? <View style={styles.sectionBody}>{children}</View> : null}
    </View>
  );
}

// ----------------------------------------------------------------------------
// Hasta seçme penceresi
// ----------------------------------------------------------------------------
export function PatientSheet({
  onPick,
  onClose,
}: {
  onPick: (p: { id: string; name: string; phone?: string }) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const { data, loading } = usePatientList(query);
  return (
    <BottomSheet
      title="Hasta Seçin"
      onClose={onClose}
      header={
        <View style={styles.search}>
          <Ionicons name="search" size={20} color={Colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="İsim veya telefon ile ara"
            placeholderTextColor={Colors.textMuted}
            style={styles.searchInput}
            autoCorrect={false}
            autoFocus
            accessibilityLabel="Hasta ara"
          />
        </View>
      }>
      {data.slice(0, 40).map((p) => (
        <Pressable
          key={p.id}
          onPress={() => onPick({ id: p.id, name: fullName(p), phone: p.phone })}
          accessibilityRole="button"
          accessibilityLabel={fullName(p)}
          style={({ pressed }) => [styles.patientCard, pressed && { opacity: 0.7 }]}>
          <PatientAvatar patient={p} size={48} />
          <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
            <Text style={styles.patientName} numberOfLines={1}>
              {fullName(p)}
            </Text>
            <View style={styles.phoneRow}>
              <Ionicons name="call-outline" size={14} color={Colors.textMuted} />
              <Text style={styles.phone}>{maskPhone(p.phone)}</Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={20} color={Colors.textMuted} />
        </Pressable>
      ))}
      {!loading && data.length === 0 ? (
        <Text style={styles.hint}>
          Eşleşen hasta yok. Yeni hastayı Hastalar sekmesinden ekleyin.
        </Text>
      ) : null}
    </BottomSheet>
  );
}

// ----------------------------------------------------------------------------
// Form
// ----------------------------------------------------------------------------
export function AppointmentForm({
  initial,
  editingId,
  originalStart,
  submitLabel = 'Kaydet',
  onSubmit,
  onCancel,
  /** Düzenlemede hasta değiştirilemez (bağlanmışsa) */
  lockPatient = false,
}: {
  initial: AppointmentFormValues;
  /** Düzenlenen randevu (kendi saatiyle çakışmasın diye). */
  editingId?: string;
  /** Düzenlemede eski başlangıç; aynı kalırsa geçmiş saat kontrolü yapılmaz. */
  originalStart?: string;
  submitLabel?: string;
  onSubmit: (input: AppointmentInput) => Promise<void>;
  onCancel: () => void;
  lockPatient?: boolean;
}) {
  const { clinic, doctors, chairs, doctorPlans, can } = useClinicSession();
  const insets = useSafeAreaInsets();
  const isWide = useIsWideLayout();
  const isClinician = can('tedavi.yaz');
  const [v, setV] = useState(initial);
  const [dateText, setDateText] = useState(formatDateInput(initial.date));
  const [durationText, setDurationText] = useState(String(initial.durationMin));
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [openBasics, setOpenBasics] = useState(true);
  const [openClinical, setOpenClinical] = useState(!!(initial.procedure || initial.clinicalNote));
  const slots = useMemo(() => timeSlots(clinic), [clinic]);
  const stripDays = useMemo(() => nextWorkingDays(STRIP_DAYS, clinic), [clinic]);
  // Şeritteki günlerin boş saat sayısı için şerit aralığı (+ seçili gün) birlikte yüklenir.
  const stripStart = stripDays[0] ?? v.date;
  const stripEnd = stripDays[stripDays.length - 1] ?? v.date;
  const rangeFrom = v.date < stripStart ? v.date : stripStart;
  const rangeTo = v.date > stripEnd ? v.date : stripEnd;
  const { data: appointments } = useAppointmentsRange(rangeFrom, rangeTo);
  const { data: leaves } = useApprovedLeaves(rangeFrom, rangeTo);
  const today = todayKey();

  const plan = doctorPlans[v.doctorMemberId];
  const doctor = doctors.find((d) => d.id === v.doctorMemberId);
  const chairName = (id: string | null | undefined) => chairs.find((c) => c.id === id)?.name;

  const set = <K extends keyof AppointmentFormValues>(key: K, value: AppointmentFormValues[K]) => {
    setV((prev) => ({ ...prev, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined, form: undefined }));
  };
  const setDuration = (m: number) => {
    const clamped = Math.min(MAX_DURATION, Math.max(MIN_DURATION, m));
    set('durationMin', clamped);
    setDurationText(String(clamped));
  };
  // Süre: önce yazılan işlemin süresi (hekim), yoksa randevu türünün süresi
  const procMin = isClinician ? procedureDuration(clinic.durations, v.procedure) : undefined;
  const suggestedMin = procMin ?? typeDuration(clinic.durations, v.visitType);
  const suggestedFrom = procMin ? v.procedure.trim() : visitTypeLabels[v.visitType];
  const pickType = (t: VisitType) => {
    set('visitType', t);
    if (!procMin) setDuration(typeDuration(clinic.durations, t));
  };
  const pickProcedure = (text: string) => {
    set('procedure', text);
    const m = procedureDuration(clinic.durations, text);
    if (m) setDuration(m);
  };
  const procedureChips = clinic.durations.procedures;

  // "İlk boş saat": hekimin planı, izinleri, randevuları ve koltuklara göre en yakın uygun saat
  const [finding, setFinding] = useState(false);
  const [found, setFound] = useState<{
    text: string;
    error?: boolean;
    date?: string;
    time?: string;
  } | null>(null);
  // Bulunan saat hâlâ seçiliyse "Sonraki boş saat" ondan sonrasını arar
  const foundActive = !!found && !found.error && found.date === v.date && found.time === v.time;
  const findFree = async (after?: { date: string; time: string }) => {
    if (!v.doctorMemberId) {
      setErrors((e) => ({ ...e, doctor: 'Önce hekim seçin.' }));
      return;
    }
    setFinding(true);
    setFound(null);
    try {
      const from = after?.date ?? today;
      const to = addDays(from, SEARCH_DAYS);
      const [appts, lvs] = await Promise.all([
        appointmentRepository.listRange(clinic.id, from, to),
        fetchApprovedLeaves(clinic.id, from, to),
      ]);
      for (let i = 0; i <= SEARCH_DAYS; i++) {
        const d = addDays(from, i);
        const dd = doctorDay(d, clinic, plan, lvs, v.doctorMemberId);
        if (!dd.working) continue;
        for (const t of slots) {
          if (after && d === after.date && t <= after.time) continue;
          if (!insideShift(dd, timeToMinutes(t))) continue;
          const r = checkSlot({
            dayKey: d,
            startMin: timeToMinutes(t),
            durationMin: v.durationMin,
            doctorId: v.doctorMemberId,
            clinic,
            plan,
            leaves: lvs,
            chairs,
            dayAppointments: appts,
            ignoreId: editingId,
            preferredChairId: null,
          });
          if (!r.ok) continue;
          setV((prev) => ({ ...prev, date: d, time: t, chairId: '' }));
          setDateText(formatDateInput(d));
          setErrors((e) => ({ ...e, date: undefined, time: undefined, form: undefined }));
          setFound({
            date: d,
            time: t,
            text: `${d === today ? 'Bugün' : formatDayLong(d)} ${t} · ${doctor?.name ?? ''} · ${chairName(r.chairId) ?? ''}`,
          });
          return;
        }
      }
      setFound({
        text: `${doctor?.name ?? 'Hekim'} için önümüzdeki ${SEARCH_DAYS} günde ${v.durationMin} dakikalık boş saat bulunamadı.`,
        error: true,
      });
    } catch (e) {
      setFound({ text: e instanceof Error ? e.message : 'Boş saat aranamadı.', error: true });
    } finally {
      setFinding(false);
    }
  };

  // Hekim ya da gün değişince saat ve elle seçilen koltuk sıfırlanır.
  const pickDoctor = (id: string) => {
    setV((prev) => ({ ...prev, doctorMemberId: id, time: null, chairId: '' }));
    setErrors((e) => ({ ...e, doctor: undefined, time: undefined, form: undefined }));
  };
  const pickDate = (key: string) => {
    setV((prev) => ({ ...prev, date: key, time: null, chairId: '' }));
    setDateText(formatDateInput(key));
    setErrors((e) => ({ ...e, date: undefined, time: undefined, form: undefined }));
  };

  const check = (dayKey: string, time: string, doctorId = v.doctorMemberId) =>
    checkSlot({
      dayKey,
      startMin: timeToMinutes(time),
      durationMin: v.durationMin,
      doctorId,
      clinic,
      plan: doctorPlans[doctorId],
      leaves,
      chairs,
      dayAppointments: appointments,
      ignoreId: editingId,
      preferredChairId: v.chairId || null,
      allowPast: localDateTime(dayKey, time) === originalStart,
    });

  // Şerit: her gün için hekimin durumu ve boş saat sayısı
  const stripInfo = stripDays.map((d) => {
    const day = doctorDay(d, clinic, plan, leaves, v.doctorMemberId);
    const free = day.working
      ? slots.filter((t) => insideShift(day, timeToMinutes(t)) && check(d, t).ok).length
      : 0;
    return { key: d, working: day.working, onLeave: !day.working && day.reason === 'izin', free };
  });

  // Seçili gün: yalnızca hekimin mesaisindeki saatler gösterilir
  const day = doctorDay(v.date, clinic, plan, leaves, v.doctorMemberId);
  const visibleSlots = slots
    .filter((t) => insideShift(day, timeToMinutes(t)))
    .map((t) => ({ time: t, result: check(v.date, t) }));
  const freeCount = visibleSlots.filter((s) => s.result.ok).length;
  const selected = v.time ? check(v.date, v.time) : null;
  const selectedProblem = selected && !selected.ok ? selected.reason : undefined;
  const firstWorkingDay =
    stripDays.find(
      (d) => d > v.date && doctorDay(d, clinic, plan, leaves, v.doctorMemberId).working,
    ) ??
    stripDays.find(
      (d) => d !== v.date && doctorDay(d, clinic, plan, leaves, v.doctorMemberId).working,
    );
  const dayName = (key: string) => (key === today ? 'Bugün' : formatDayShort(key));

  const submit = async () => {
    const e: Errors = {};
    if (!v.patient && !v.noPatient)
      e.patient = 'Hasta seçin ya da “Hasta seçmeden devam et”e basın.';
    if (!v.doctorMemberId) e.doctor = 'Hekim seçin.';
    else if (!day.working) e.date = closedReason(day)!;
    if (!v.time) e.time = 'Saat seçin.';
    else if (selectedProblem && !e.date) e.time = selectedProblem;
    setErrors(e);
    if (Object.keys(e).length > 0 || !v.time || !selected?.ok) {
      setOpenBasics(true);
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        patientId: v.patient?.id ?? null,
        start: localDateTime(v.date, v.time),
        durationMin: v.durationMin,
        visitType: v.visitType,
        doctorMemberId: v.doctorMemberId,
        chairId: selected.chairId,
        deskNote: v.deskNote.trim() || undefined,
        clinical: isClinician
          ? {
              procedure: v.procedure.trim() || undefined,
              clinicalNote: v.clinicalNote.trim() || undefined,
            }
          : undefined,
      });
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Randevu kaydedilemedi.' });
      setSaving(false);
    }
  };

  if (doctors.length === 0 || chairs.length === 0) {
    return (
      <View style={{ padding: Spacing.lg }}>
        <Card>
          <Text style={styles.error}>
            Randevu verebilmek için klinikte en az bir aktif hekim ve bir koltuk tanımlı olmalı.
          </Text>
        </Card>
      </View>
    );
  }

  // Atanan koltuk satırı
  const defaultChairName = chairName(plan?.defaultChairId);
  let chairRow: { title: string; sub: string } | null = null;
  if (selected?.ok) {
    const manual = !!v.chairId && v.chairId === selected.chairId;
    chairRow = {
      title: `${chairName(selected.chairId) ?? 'Koltuk'} · ${manual ? 'elle seçildi' : 'otomatik'}`,
      sub:
        selected.chairId === plan?.defaultChairId
          ? 'Hekimin her zamanki koltuğu.'
          : manual
            ? 'Siz seçtiniz.'
            : defaultChairName
              ? `${defaultChairName} o saatte dolu olduğu için boş olan verildi.`
              : 'Boş olan ilk koltuk verildi.',
    };
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.scroll, isWide && styles.scrollWide]}
        keyboardShouldPersistTaps="handled">
        <View style={styles.inner}>
          <Section
            icon="calendar-outline"
            title="Temel Bilgiler"
            open={openBasics}
            onToggle={() => setOpenBasics((o) => !o)}>
            {/* -------------------------- Hasta -------------------------- */}
            <View style={styles.field}>
              <FieldLabel icon="person-outline" label="Hasta" required />
              {v.patient ? (
                <View style={styles.selectBox}>
                  <PatientAvatar
                    patient={{
                      firstName: v.patient.name.split(' ')[0],
                      lastName: v.patient.name.split(' ').slice(1).join(' '),
                    }}
                    size={48}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.boxTitle}>{v.patient.name}</Text>
                    {v.patient.phone ? (
                      <Text style={styles.boxSub}>{maskPhone(v.patient.phone)}</Text>
                    ) : null}
                  </View>
                  {!lockPatient ? (
                    <Pressable
                      onPress={() => set('patient', null)}
                      accessibilityRole="button"
                      accessibilityLabel="Hastayı değiştir"
                      hitSlop={8}
                      style={styles.smallBtn}>
                      <Ionicons name="swap-horizontal" size={20} color={Colors.primary} />
                    </Pressable>
                  ) : null}
                </View>
              ) : v.noPatient ? (
                <View style={styles.selectBox}>
                  <View style={styles.noPatientIcon}>
                    <Ionicons name="remove" size={24} color={Colors.textSecondary} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.boxTitle}>{NO_PATIENT_LABEL}</Text>
                    <Text style={styles.boxSub}>Hasta sonra eklenebilir.</Text>
                  </View>
                  <Pressable
                    onPress={() => setSheet('patient')}
                    accessibilityRole="button"
                    accessibilityLabel="Hasta seç"
                    hitSlop={8}
                    style={styles.smallBtn}>
                    <Ionicons name="person-add-outline" size={20} color={Colors.primary} />
                  </Pressable>
                </View>
              ) : (
                <View
                  style={[
                    styles.patientChoice,
                    !!errors.patient && { borderColor: Colors.danger },
                  ]}>
                  <Pressable
                    onPress={() => setSheet('patient')}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.choiceBtn, pressed && { opacity: 0.6 }]}>
                    <Ionicons name="person-add-outline" size={24} color={Colors.primary} />
                    <Text style={styles.choicePrimary}>Hasta Seçin</Text>
                  </Pressable>
                  <View style={styles.or}>
                    <View style={styles.orLine} />
                    <Text style={styles.orText}>veya</Text>
                    <View style={styles.orLine} />
                  </View>
                  <Pressable
                    onPress={() => set('noPatient', true)}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.choiceBtn, pressed && { opacity: 0.6 }]}>
                    <Ionicons name="calendar-outline" size={22} color={Colors.textSecondary} />
                    <Text style={styles.choiceSecondary}>Hasta Seçmeden Devam Et</Text>
                  </Pressable>
                </View>
              )}
              {errors.patient ? <Text style={styles.error}>{errors.patient}</Text> : null}
            </View>

            {/* -------------------------- Hekim -------------------------- */}
            <View style={styles.field}>
              <FieldLabel icon="medkit-outline" label="Doktor" required />
              <SelectBox
                onPress={() => setSheet('doctor')}
                accessibilityLabel={`Doktor: ${doctor?.name ?? 'seçilmedi'}`}
                error={!!errors.doctor}>
                {doctor ? <Initials name={doctor.name} /> : null}
                <Text style={[styles.boxTitle, { flex: 1 }]}>{doctor?.name ?? 'Hekim seçin'}</Text>
                <Ionicons name="chevron-down" size={20} color={Colors.textSecondary} />
              </SelectBox>
              {errors.doctor ? (
                <Text style={styles.error}>{errors.doctor}</Text>
              ) : doctor ? (
                <Text style={styles.hint}>
                  {dayName(v.date)}: {doctorDayLabel(day)}
                  {defaultChairName && chairs.length > 1 ? ` · ${defaultChairName}` : ''}
                </Text>
              ) : null}
            </View>

            {/* -------------------------- Tür -------------------------- */}
            <View style={styles.field}>
              <FieldLabel label="Tür" required />
              <SelectBox
                onPress={() => setSheet('type')}
                accessibilityLabel={`Tür: ${visitTypeLabels[v.visitType]}`}>
                <View style={[styles.dot, { backgroundColor: visitTypeColors[v.visitType] }]} />
                <Text style={[styles.boxTitle, { flex: 1 }]}>{visitTypeLabels[v.visitType]}</Text>
                <Text style={styles.boxSub}>{typeDuration(clinic.durations, v.visitType)} dk</Text>
                <Ionicons name="chevron-down" size={20} color={Colors.primary} />
              </SelectBox>
            </View>

            {/* -------------------------- Süre -------------------------- */}
            <View style={styles.field}>
              <FieldLabel icon="time-outline" label="Süre" />
              <View style={styles.stepper}>
                <Pressable
                  onPress={() => setDuration(v.durationMin - 15)}
                  disabled={v.durationMin <= MIN_DURATION}
                  accessibilityRole="button"
                  accessibilityLabel="Süreyi 15 dakika azalt"
                  style={[styles.stepBtn, v.durationMin <= MIN_DURATION && { opacity: 0.4 }]}>
                  <Ionicons name="remove" size={24} color={Colors.primary} />
                </Pressable>
                <View style={styles.stepValue}>
                  <TextInput
                    value={durationText}
                    onChangeText={(t) => setDurationText(t.replace(/\D/g, '').slice(0, 3))}
                    onBlur={() => setDuration(Number(durationText) || v.durationMin)}
                    keyboardType="number-pad"
                    accessibilityLabel="Süre (dakika)"
                    style={styles.stepInput}
                  />
                  <Text style={styles.stepUnit}>dk</Text>
                </View>
                <Pressable
                  onPress={() => setDuration(v.durationMin + 15)}
                  disabled={v.durationMin >= MAX_DURATION}
                  accessibilityRole="button"
                  accessibilityLabel="Süreyi 15 dakika artır"
                  style={[styles.stepBtn, v.durationMin >= MAX_DURATION && { opacity: 0.4 }]}>
                  <Ionicons name="add" size={24} color={Colors.primary} />
                </Pressable>
              </View>
              <View style={styles.durationChips}>
                {durationOptions.map((m) => {
                  const on = v.durationMin === m;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => setDuration(m)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      style={[styles.durationChip, on && styles.durationChipOn]}>
                      <Text style={[styles.durationText, on && { color: '#FFFFFF' }]}>{m} dk</Text>
                    </Pressable>
                  );
                })}
              </View>
              {v.durationMin !== suggestedMin ? (
                <Pressable
                  onPress={() => setDuration(suggestedMin)}
                  accessibilityRole="button"
                  hitSlop={8}>
                  <Text style={styles.link}>
                    {suggestedFrom} için önerilen {suggestedMin} dk · Uygula
                  </Text>
                </Pressable>
              ) : (
                <Text style={styles.hint}>{suggestedFrom} için önerilen süre.</Text>
              )}
            </View>

            {/* -------------------------- Tarih -------------------------- */}
            <View style={styles.field}>
              <FieldLabel icon="calendar-number-outline" label="Tarih" required />
              <View style={styles.days}>
                {stripInfo.map((d) => {
                  const on = v.date === d.key;
                  const sub = d.onLeave
                    ? 'İzinli'
                    : !d.working
                      ? 'Çalışmıyor'
                      : d.free > 0
                        ? `${d.free} boş`
                        : 'Dolu';
                  return (
                    <Pressable
                      key={d.key}
                      onPress={() => pickDate(d.key)}
                      accessibilityRole="button"
                      accessibilityLabel={`${formatDayLong(d.key)}, ${sub}`}
                      accessibilityState={{ selected: on }}
                      style={({ pressed }) => [
                        styles.dayCard,
                        !d.working && styles.dayCardOff,
                        on && styles.dayCardOn,
                        pressed && { opacity: 0.7 },
                      ]}>
                      <Text style={[styles.dayWeek, on && { color: '#FFFFFF' }]}>
                        {d.key === today ? 'Bugün' : weekDayShort[isoWeekday(d.key) - 1]}
                      </Text>
                      <Text style={[styles.dayNum, on && { color: '#FFFFFF' }]}>
                        {fromDateKey(d.key).getDate()}
                      </Text>
                      <Text
                        style={[
                          styles.daySub,
                          d.working && d.free > 0 && { color: Colors.primary },
                          on && { color: '#FFFFFF' },
                        ]}
                        numberOfLines={1}>
                        {sub}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.dateFoot}>
                <Text style={[styles.hint, { flex: 1 }]} numberOfLines={1}>
                  {stripDays.includes(v.date) ? '' : `Seçili gün: ${formatDayLong(v.date)}`}
                </Text>
                <Pressable onPress={() => setSheet('date')} accessibilityRole="button" hitSlop={8}>
                  <Text style={styles.link}>Başka gün…</Text>
                </Pressable>
              </View>
              {errors.date ? <Text style={styles.error}>{errors.date}</Text> : null}
            </View>

            {/* -------------------------- Saat -------------------------- */}
            <View style={styles.field}>
              <View style={styles.timeHead}>
                <FieldLabel icon="time-outline" label="Saat" required />
                <Pressable
                  onPress={() =>
                    findFree(foundActive && v.time ? { date: v.date, time: v.time } : undefined)
                  }
                  disabled={finding}
                  accessibilityRole="button"
                  accessibilityHint="Hekimin planına, izinlerine ve boş koltuklara göre en yakın saati seçer"
                  style={({ pressed }) => [
                    styles.findBtn,
                    (pressed || finding) && { opacity: 0.7 },
                  ]}>
                  <Ionicons name="flash-outline" size={16} color={Colors.primary} />
                  <Text style={styles.findText}>
                    {finding ? 'Aranıyor…' : foundActive ? 'Sonraki boş saat' : 'İlk boş saat'}
                  </Text>
                </Pressable>
              </View>
              {found && (found.error || foundActive) ? (
                <View
                  style={[styles.foundBox, found.error && { backgroundColor: Colors.warningSoft }]}>
                  <Ionicons
                    name={found.error ? 'alert-circle-outline' : 'checkmark-circle'}
                    size={18}
                    color={found.error ? Colors.warning : Colors.primary}
                  />
                  <Text style={styles.foundText}>
                    {found.error ? found.text : `Önerilen saat: ${found.text}`}
                  </Text>
                </View>
              ) : null}
              {day.working ? (
                <>
                  <Text style={styles.hint}>
                    {formatDayLong(v.date)} · {doctor?.name ?? ''} {doctorDayLabel(day)} ·{' '}
                    {freeCount} boş saat · {v.durationMin} dk
                  </Text>
                  <View style={styles.slots}>
                    {visibleSlots.map(({ time: t, result }) => {
                      const on = v.time === t;
                      const off = !result.ok && !on;
                      return (
                        <Pressable
                          key={t}
                          onPress={() => {
                            if (!result.ok) return;
                            set('time', t);
                          }}
                          disabled={off}
                          accessibilityRole="button"
                          accessibilityLabel={`Saat ${t}`}
                          accessibilityState={{ selected: on, disabled: !result.ok }}
                          accessibilityHint={result.ok ? undefined : result.reason}
                          style={[styles.slot, on && styles.slotOn, off && styles.slotOff]}>
                          <Text
                            style={[
                              styles.slotText,
                              on && { color: '#FFFFFF' },
                              off && styles.slotTextOff,
                            ]}>
                            {t}
                          </Text>
                          {!result.ok ? (
                            <Text
                              style={[styles.slotReason, on && { color: '#FFFFFF' }]}
                              numberOfLines={1}>
                              {shortReason(result.reason)}
                            </Text>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : (
                <View style={styles.offBox}>
                  <Text style={styles.offTitle}>{closedReason(day, doctor?.name)}</Text>
                  {firstWorkingDay ? (
                    <Pressable
                      onPress={() => pickDate(firstWorkingDay)}
                      accessibilityRole="button"
                      hitSlop={8}>
                      <Text style={styles.link}>
                        {firstWorkingDay > v.date ? 'İlk çalıştığı gün' : 'En yakın çalıştığı gün'}:{' '}
                        {formatDayLong(firstWorkingDay)}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              )}
              {errors.time || selectedProblem ? (
                <Text style={styles.error}>{errors.time ?? selectedProblem}</Text>
              ) : null}
            </View>

            {/* -------------------------- Koltuk (otomatik) -------------------------- */}
            {chairs.length > 1 ? (
              chairRow && selected?.ok ? (
                <View style={styles.chairRow}>
                  <Ionicons name="easel-outline" size={22} color={Colors.primary} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.boxTitle}>{chairRow.title}</Text>
                    <Text style={styles.boxSub}>{chairRow.sub}</Text>
                  </View>
                  {selected.freeChairIds.length > 1 ? (
                    <Pressable
                      onPress={() => setSheet('chair')}
                      accessibilityRole="button"
                      accessibilityLabel="Koltuğu değiştir"
                      hitSlop={8}
                      style={styles.changeBtn}>
                      <Text style={styles.link}>Değiştir</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : (
                <Text style={styles.hint}>Koltuk, saat seçilince kendiliğinden atanır.</Text>
              )
            ) : null}

            {/* -------------------------- Açıklama -------------------------- */}
            <View style={styles.field}>
              <FieldLabel icon="reorder-three-outline" label="Açıklama" />
              <TextInput
                value={v.deskNote}
                onChangeText={(t) => set('deskNote', t)}
                placeholder="Açıklama Ekle"
                placeholderTextColor={Colors.textMuted}
                multiline
                textAlignVertical="top"
                accessibilityLabel="Açıklama"
                style={styles.textarea}
              />
              <Text style={styles.hint}>Tüm personel görür. Sağlıkla ilgili bilgi yazmayın.</Text>
            </View>

            {/* -------------------------- SMS (henüz bağlı değil) -------------------------- */}
            <View style={styles.smsBox}>
              <Ionicons name="chatbubble-outline" size={24} color={Colors.textMuted} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.boxTitle, { color: Colors.textSecondary }]}>
                  Randevu SMS&apos;i Gönder
                </Text>
                <Text style={styles.boxSub}>
                  Yakında: SMS servisi bağlandığında hasta hatırlatma alacak.
                </Text>
              </View>
              <Switch
                value={false}
                disabled
                accessibilityLabel="Randevu SMS'i gönder, henüz kullanılamaz"
                trackColor={{ true: Colors.primary, false: Colors.border }}
                thumbColor="#FFFFFF"
              />
            </View>
          </Section>

          {isClinician ? (
            <Section
              icon="medical-outline"
              title="İşlem ayrıntısı (yalnızca hekim)"
              open={openClinical}
              onToggle={() => setOpenClinical((o) => !o)}>
              <View style={styles.chips}>
                {procedureChips.map((p) => (
                  <Chip
                    key={p.name}
                    label={`${p.name} · ${p.min} dk`}
                    selected={v.procedure === p.name}
                    onPress={() => pickProcedure(p.name)}
                  />
                ))}
              </View>
              <Text style={styles.hint}>
                İşlem seçince süre kendiliğinden ayarlanır; seçili saat yeni süreye sığmıyorsa uyarı
                çıkar.
              </Text>
              <TextInput
                value={v.procedure}
                onChangeText={pickProcedure}
                placeholder="İşlem (öneriden seçin ya da yazın)"
                placeholderTextColor={Colors.textMuted}
                accessibilityLabel="İşlem"
                style={styles.input}
              />
              <TextInput
                value={v.clinicalNote}
                onChangeText={(t) => set('clinicalNote', t)}
                placeholder="Klinik not (yalnızca hekimler görür)"
                placeholderTextColor={Colors.textMuted}
                multiline
                textAlignVertical="top"
                accessibilityLabel="Klinik not"
                style={styles.textarea}
              />
            </Section>
          ) : null}

          {errors.form ? (
            <View style={styles.formError}>
              <Ionicons name="alert-circle" size={18} color={Colors.danger} />
              <Text style={styles.formErrorText}>{errors.form}</Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Altta sabit: İptal / Kaydet */}
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Spacing.md) }]}>
        <View style={[styles.footerInner, isWide && { maxWidth: 760 }]}>
          <Pressable
            onPress={onCancel}
            disabled={saving}
            accessibilityRole="button"
            style={({ pressed }) => [styles.cancelBtn, pressed && { opacity: 0.7 }]}>
            <Text style={styles.cancelText}>İptal</Text>
          </Pressable>
          <Pressable
            onPress={submit}
            disabled={saving}
            accessibilityRole="button"
            style={({ pressed }) => [styles.saveBtn, (pressed || saving) && { opacity: 0.7 }]}>
            <Text style={styles.saveText}>{saving ? 'Kaydediliyor…' : submitLabel}</Text>
          </Pressable>
        </View>
      </View>

      {/* -------------------------- Seçim pencereleri -------------------------- */}
      {sheet === 'patient' ? (
        <PatientSheet
          onClose={() => setSheet(null)}
          onPick={(p) => {
            setV((prev) => ({ ...prev, patient: p, noPatient: false }));
            setErrors((er) => ({ ...er, patient: undefined }));
            setSheet(null);
          }}
        />
      ) : null}

      {sheet === 'doctor' ? (
        <BottomSheet title="Doktor" onClose={() => setSheet(null)}>
          {doctors.map((d) => (
            <SheetOption
              key={d.id}
              label={d.name}
              sublabel={`${dayName(v.date)}: ${doctorDayLabel(doctorDay(v.date, clinic, doctorPlans[d.id], leaves, d.id))}`}
              left={<Initials name={d.name} size={40} />}
              selected={v.doctorMemberId === d.id}
              onPress={() => {
                if (d.id !== v.doctorMemberId) pickDoctor(d.id);
                setSheet(null);
              }}
            />
          ))}
        </BottomSheet>
      ) : null}

      {sheet === 'chair' && selected?.ok ? (
        <BottomSheet title={`Koltuk · ${v.time}`} onClose={() => setSheet(null)}>
          <Text style={styles.hint}>Yalnızca bu saatte boş olan koltuklar listelenir.</Text>
          {chairs
            .filter((c) => selected.freeChairIds.includes(c.id))
            .map((c) => (
              <SheetOption
                key={c.id}
                label={c.name}
                sublabel={c.id === plan?.defaultChairId ? 'Hekimin her zamanki koltuğu' : undefined}
                selected={selected.chairId === c.id}
                onPress={() => {
                  set('chairId', c.id);
                  setSheet(null);
                }}
              />
            ))}
        </BottomSheet>
      ) : null}

      {sheet === 'type' ? (
        <BottomSheet title="Tür" onClose={() => setSheet(null)}>
          {VISIT_TYPE_ORDER.map((t) => (
            <SheetOption
              key={t}
              label={visitTypeLabels[t]}
              left={<View style={[styles.dot, { backgroundColor: visitTypeColors[t] }]} />}
              sublabel={`${typeDuration(clinic.durations, t)} dk`}
              selected={v.visitType === t}
              onPress={() => {
                pickType(t);
                setSheet(null);
              }}
            />
          ))}
        </BottomSheet>
      ) : null}

      {sheet === 'date' ? (
        <BottomSheet title="Tarih" onClose={() => setSheet(null)}>
          <Text style={styles.sheetLabel}>Yakın günler</Text>
          <View style={styles.chips}>
            {nextWorkingDays(12, clinic).map((d) => (
              <Chip
                key={d}
                label={d === today ? 'Bugün' : formatDayShort(d)}
                selected={v.date === d}
                onPress={() => {
                  pickDate(d);
                  setSheet(null);
                }}
              />
            ))}
          </View>
          <Text style={styles.sheetLabel}>Başka bir gün</Text>
          <TextInput
            value={dateText}
            onChangeText={(t) => {
              setDateText(t);
              const key = parseDateInput(t);
              if (key && key !== v.date) {
                setV((prev) => ({ ...prev, date: key, time: null, chairId: '' }));
                setErrors((e) => ({ ...e, date: undefined, time: undefined, form: undefined }));
              }
            }}
            placeholder="GG.AA.YYYY"
            placeholderTextColor={Colors.textMuted}
            keyboardType="numbers-and-punctuation"
            maxLength={10}
            accessibilityLabel="Tarih (GG.AA.YYYY)"
            style={styles.input}
          />
          <Text style={styles.hint}>
            {parseDateInput(dateText)
              ? `${formatDayLong(v.date)}${isWorkingDay(v.date, clinic) ? '' : ' · klinik kapalı'}`
              : 'GG.AA.YYYY biçiminde yazın.'}
          </Text>
        </BottomSheet>
      ) : null}
    </View>
  );
}

const BORDER = '#D3DDD9';

const styles = StyleSheet.create({
  timeHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  findBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.primary,
    backgroundColor: Colors.primarySoft,
  },
  findText: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.primaryDeep },
  foundBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: Radius.md,
    backgroundColor: Colors.primarySoft,
  },
  foundText: { flex: 1, fontSize: 13, color: Colors.text },
  screen: { flex: 1, backgroundColor: '#F3F5F4' },
  scroll: { padding: Spacing.lg, paddingBottom: Spacing.xxl },
  scrollWide: { padding: Spacing.xxl },
  inner: { width: '100%', maxWidth: 760, alignSelf: 'center', gap: Spacing.lg },

  section: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E2E7E5',
    backgroundColor: '#F7F9F8',
    overflow: 'hidden',
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E7E5',
  },
  sectionIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E7E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: { flex: 1, fontSize: 17, fontFamily: Fonts.headingSemi, color: Colors.text },
  sectionBody: { padding: Spacing.lg, gap: Spacing.lg },

  field: { gap: Spacing.sm },
  fieldLabel: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  fieldLabelText: { fontSize: 15, fontFamily: Fonts.bodyMedium, color: Colors.textSecondary },

  selectBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 64,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: BORDER,
    backgroundColor: '#F7F9F8',
  },
  boxTitle: { fontSize: 16, fontFamily: Fonts.bodySemi, color: Colors.text },
  boxSub: { fontSize: 14, color: Colors.textSecondary },
  smallBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EEF2F7',
  },
  initials: { backgroundColor: '#DDF1EE', alignItems: 'center', justifyContent: 'center' },
  initialsText: { fontSize: 15, fontFamily: Fonts.bodyBold, color: Colors.primaryDeep },
  noPatientIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#DDF1EE',
    alignItems: 'center',
    justifyContent: 'center',
  },

  patientChoice: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E7E5',
    backgroundColor: Colors.surface,
    paddingVertical: Spacing.sm,
  },
  choiceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    minHeight: 56,
  },
  choicePrimary: { fontSize: 17, fontFamily: Fonts.bodySemi, color: Colors.primary },
  choiceSecondary: { fontSize: 16, fontFamily: Fonts.bodyMedium, color: Colors.textSecondary },
  or: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
  },
  orLine: { flex: 1, height: 1, backgroundColor: '#D3DDD9' },
  orText: { fontSize: 14, color: Colors.textMuted },

  days: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  dayCard: {
    flexGrow: 1,
    flexBasis: 92,
    minWidth: 92,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.xs,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    gap: 2,
  },
  dayCardOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  dayCardOff: { backgroundColor: '#EEF1F0', borderColor: '#ECEEF1' },
  dayWeek: { fontSize: 13, fontFamily: Fonts.bodyMedium, color: Colors.textSecondary },
  dayNum: { fontSize: 20, fontFamily: Fonts.bodyBold, color: Colors.text },
  daySub: { fontSize: 12, color: Colors.textMuted },
  dateFoot: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  link: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.primary },
  offBox: {
    gap: Spacing.sm,
    padding: Spacing.lg,
    borderRadius: 16,
    backgroundColor: '#EEF1F0',
  },
  offTitle: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.textSecondary },
  chairRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BORDER,
  },
  changeBtn: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: 12,
    backgroundColor: '#EEF2F7',
  },

  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.sm,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E7E5',
    backgroundColor: Colors.surface,
  },
  stepBtn: {
    width: 48,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#F1F5FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepInput: {
    minWidth: 84,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#D3DDD9',
    textAlign: 'center',
    fontSize: 24,
    color: Colors.text,
  },
  stepUnit: { fontSize: 15, color: Colors.textMuted },
  // Beş süre düğmesi telefonda tek satıra sığsın
  durationChips: { flexDirection: 'row', gap: Spacing.sm },
  durationChip: {
    flex: 1,
    minWidth: 0,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E7E5',
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  durationChipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  durationText: { fontSize: 15, color: Colors.text },

  dot: { width: 16, height: 16, borderRadius: 8 },
  textarea: {
    minHeight: 110,
    padding: Spacing.lg,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E7E5',
    backgroundColor: Colors.surface,
    fontSize: 16,
    color: Colors.text,
  },
  input: {
    minHeight: 52,
    paddingHorizontal: Spacing.lg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E7E5',
    backgroundColor: Colors.surface,
    fontSize: 16,
    color: Colors.text,
  },
  smsBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E7E5',
    backgroundColor: Colors.surface,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  hint: { fontSize: 13, color: Colors.textMuted },
  error: { fontSize: 13, color: Colors.danger },
  formError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.dangerSoft,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  formErrorText: { fontSize: 14, color: Colors.danger, flexShrink: 1 },

  footer: {
    paddingTop: Spacing.md,
    paddingHorizontal: Spacing.lg,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: '#E2E7E5',
  },
  footerInner: { flexDirection: 'row', gap: Spacing.md, width: '100%', alignSelf: 'center' },
  cancelBtn: {
    flex: 1,
    height: 56,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { fontSize: 16, fontFamily: Fonts.bodySemi, color: Colors.primary },
  saveBtn: {
    flex: 1,
    height: 56,
    borderRadius: 16,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: { fontSize: 16, fontFamily: Fonts.bodyBold, color: '#FFFFFF' },

  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D3DDD9',
    backgroundColor: '#F7F9F8',
  },
  searchInput: { flex: 1, minHeight: 52, fontSize: 16, color: Colors.text },
  patientCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E7E5',
    backgroundColor: '#F7F9F8',
  },
  patientName: { fontSize: 16, fontFamily: Fonts.bodySemi, color: Colors.text },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  phone: { fontSize: 14, color: Colors.textSecondary },
  sheetLabel: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.textSecondary },
  slots: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  slot: {
    width: 76,
    minHeight: 46,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#F7F9F8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  slotOff: { backgroundColor: '#EEF1F0', borderColor: '#ECEEF1' },
  slotText: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  slotTextOff: { color: '#B5BCC6', textDecorationLine: 'line-through' },
  slotReason: { fontSize: 10, color: '#9AA3AE' },
});
