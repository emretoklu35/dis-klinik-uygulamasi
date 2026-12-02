/**
 * Hekim çalışma planı: her hekimin haftalık çalışma günleri/saatleri, öğle arası ve
 * varsayılan koltuğu. Randevu saatleri bu plana göre açılır. Yalnızca sahip ve yönetici değiştirir.
 */

import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { BottomSheet, SheetOption } from '@/components/bottom-sheet';
import { Button, Card, Chip, Divider, Screen } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { doctorPlanRepository } from '@/features/appointments/doctor-plans';
import {
  useClinicSession,
  useSession,
  type ClinicInfo,
  type DoctorPlan,
  type StaffRef,
} from '@/features/session/session-context';
import { useIsWideLayout } from '@/hooks/use-is-wide-layout';
import { minutesToTime, weekDayShort } from '@/lib/dates';

const DAY_NAMES = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];
const DEFAULT_BREAK = { start: 12 * 60 + 30, end: 13 * 60 + 30 };

type DayState = { on: boolean; start: number; end: number };
type PickerTarget = { day: number | 'break'; edge: 'start' | 'end' };

function initials(name: string) {
  const parts = name
    .replace(/^(dr\.?|dt\.?)\s+/i, '')
    .split(/\s+/)
    .filter(Boolean);
  const first = parts[0]?.charAt(0) ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';
  return `${first}${last}`.toLocaleUpperCase('tr-TR');
}

function planSummary(plan: DoctorPlan | undefined, chairs: StaffRef[]) {
  if (!plan) return 'Plan yok · klinik saatleri';
  const days = WEEKDAYS.filter((d) => plan.hours[d]).map((d) => weekDayShort[d - 1]);
  const chair = chairs.find((c) => c.id === plan.defaultChairId);
  return [days.length ? days.join(' ') : 'Çalışma günü yok', chair?.name]
    .filter(Boolean)
    .join(' · ');
}

/** Klinik açılışından kapanışına 30 dakikalık adımlarla saat seçenekleri */
function timeOptions(clinic: ClinicInfo) {
  const step = Math.min(30, clinic.slotMin || 30);
  const out: number[] = [];
  for (let m = clinic.openMin; m <= clinic.closeMin; m += step) out.push(m);
  if (out[out.length - 1] !== clinic.closeMin) out.push(clinic.closeMin);
  return out;
}

// ----------------------------------------------------------------------------
// Küçük bileşenler
// ----------------------------------------------------------------------------
function TimeChip({
  value,
  label,
  disabled,
  invalid,
  onPress,
}: {
  value: number;
  label: string;
  disabled: boolean;
  invalid?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${minutesToTime(value)}`}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.timeChip,
        invalid && styles.timeChipInvalid,
        disabled && styles.timeChipDisabled,
        pressed && { opacity: 0.7 },
      ]}>
      <Text style={[styles.timeChipText, disabled && { color: Colors.textSecondary }]}>
        {minutesToTime(value)}
      </Text>
    </Pressable>
  );
}

function PlanSwitch({
  value,
  onChange,
  disabled,
  label,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  disabled: boolean;
  label: string;
}) {
  return (
    <Switch
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      accessibilityLabel={label}
      trackColor={{ true: Colors.primary, false: Colors.border }}
      thumbColor="#FFFFFF"
    />
  );
}

function DoctorRow({
  doctor,
  summary,
  selected,
  onPress,
}: {
  doctor: StaffRef;
  summary: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${doctor.name}, ${summary}`}
      style={({ pressed }) => [
        styles.doctorRow,
        selected && styles.doctorRowSelected,
        pressed && !selected && { backgroundColor: Colors.background },
      ]}>
      <View style={[styles.avatar, selected && styles.avatarSelected]}>
        <Text style={[styles.avatarText, selected && { color: '#FFFFFF' }]}>
          {initials(doctor.name)}
        </Text>
      </View>
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <Text style={styles.doctorName} numberOfLines={1}>
          {doctor.name}
        </Text>
        <Text style={styles.hint} numberOfLines={1}>
          {summary}
        </Text>
      </View>
    </Pressable>
  );
}

// ----------------------------------------------------------------------------
// Seçili hekimin plan düzenleyicisi (hekim değişince key ile sıfırlanır)
// ----------------------------------------------------------------------------
function PlanEditor({
  doctor,
  plan,
  clinic,
  chairs,
  canEdit,
  onSaved,
}: {
  doctor: StaffRef;
  plan: DoctorPlan | undefined;
  clinic: ClinicInfo;
  chairs: StaffRef[];
  canEdit: boolean;
  onSaved: () => void;
}) {
  const [days, setDays] = useState<Record<number, DayState>>(() =>
    Object.fromEntries(
      WEEKDAYS.map((d) => {
        const h = plan ? plan.hours[d] : undefined;
        const open = clinic.workingDays.includes(d);
        const on = open && (plan ? !!h : true);
        return [
          d,
          { on, start: h?.start ?? clinic.openMin, end: h?.end ?? clinic.closeMin },
        ] as const;
      }),
    ),
  );
  const [breakOn, setBreakOn] = useState(() => plan?.breakStart != null && plan?.breakEnd != null);
  const [breakRange, setBreakRange] = useState(() => ({
    start: plan?.breakStart ?? DEFAULT_BREAK.start,
    end: plan?.breakEnd ?? DEFAULT_BREAK.end,
  }));
  const [chairId, setChairId] = useState<string | null>(plan?.defaultChairId ?? null);
  const [picker, setPicker] = useState<PickerTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const touch = () => setMsg(null);
  const setDay = (d: number, patch: Partial<DayState>) => {
    setDays((s) => ({ ...s, [d]: { ...s[d], ...patch } }));
    touch();
  };

  const dayInvalid = (d: number) => days[d].on && days[d].start >= days[d].end;
  const breakInvalid = breakOn && breakRange.start >= breakRange.end;
  const hasError = WEEKDAYS.some(dayInvalid) || breakInvalid;

  const options = timeOptions(clinic);
  const pickerValue = picker
    ? picker.day === 'break'
      ? breakRange[picker.edge]
      : days[picker.day][picker.edge]
    : 0;
  const choose = (m: number) => {
    if (!picker) return;
    if (picker.day === 'break') {
      setBreakRange((r) => ({ ...r, [picker.edge]: m }));
      touch();
    } else {
      setDay(picker.day, { [picker.edge]: m });
    }
    setPicker(null);
  };

  const save = async () => {
    if (hasError) {
      setMsg({ ok: false, text: 'Başlangıç saati bitiş saatinden önce olmalı.' });
      return;
    }
    const hours: DoctorPlan['hours'] = {};
    for (const d of WEEKDAYS) {
      if (days[d].on) hours[d] = { start: days[d].start, end: days[d].end };
    }
    setBusy(true);
    setMsg(null);
    try {
      await doctorPlanRepository.save(clinic.id, doctor.id, {
        defaultChairId: chairId,
        breakStart: breakOn ? breakRange.start : null,
        breakEnd: breakOn ? breakRange.end : null,
        hours,
      });
      setMsg({ ok: true, text: 'Kaydedildi.' });
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Kaydedilemedi.' });
    } finally {
      setBusy(false);
    }
  };

  const chairName = chairs.find((c) => c.id === chairId)?.name;

  return (
    <Card title={`${doctor.name} · haftalık plan`} style={styles.editorCard}>
      <Text style={styles.hint}>
        Klinik {minutesToTime(clinic.openMin)}–{minutesToTime(clinic.closeMin)} açık. Kapalı
        günlerde bu hekime randevu verilemez.
      </Text>
      {!plan ? (
        <View style={styles.note}>
          <Text style={styles.noteText}>
            Bu hekim için henüz plan girilmemiş; şu an klinik saatlerinin tamamında randevu
            alabiliyor.
          </Text>
        </View>
      ) : null}

      <View>
        {WEEKDAYS.map((d, i) => {
          const open = clinic.workingDays.includes(d);
          const day = days[d];
          const invalid = dayInvalid(d);
          return (
            <View key={d} style={[styles.dayRow, i > 0 && styles.dayDivider]}>
              <View style={styles.dayMain}>
                <Text style={[styles.dayName, !open && { color: Colors.textMuted }]}>
                  {DAY_NAMES[d - 1]}
                </Text>
                <PlanSwitch
                  value={open && day.on}
                  onChange={(v) => setDay(d, { on: v })}
                  disabled={!canEdit || !open}
                  label={`${DAY_NAMES[d - 1]} çalışıyor`}
                />
                <View style={styles.dayTimes}>
                  {!open ? (
                    <Text style={styles.closed}>Klinik kapalı</Text>
                  ) : day.on ? (
                    <>
                      <TimeChip
                        value={day.start}
                        label={`${DAY_NAMES[d - 1]} başlangıç`}
                        disabled={!canEdit}
                        invalid={invalid}
                        onPress={() => setPicker({ day: d, edge: 'start' })}
                      />
                      <Text style={styles.dash}>–</Text>
                      <TimeChip
                        value={day.end}
                        label={`${DAY_NAMES[d - 1]} bitiş`}
                        disabled={!canEdit}
                        invalid={invalid}
                        onPress={() => setPicker({ day: d, edge: 'end' })}
                      />
                    </>
                  ) : (
                    <Text style={styles.closed}>Çalışmıyor</Text>
                  )}
                </View>
              </View>
              {invalid ? <Text style={styles.error}>Başlangıç, bitişten önce olmalı.</Text> : null}
            </View>
          );
        })}
      </View>

      <Divider />

      <View style={styles.dayMain}>
        <Text style={styles.dayName}>Öğle arası</Text>
        <PlanSwitch
          value={breakOn}
          onChange={(v) => {
            setBreakOn(v);
            touch();
          }}
          disabled={!canEdit}
          label="Öğle arası"
        />
        <View style={styles.dayTimes}>
          {breakOn ? (
            <>
              <TimeChip
                value={breakRange.start}
                label="Öğle arası başlangıç"
                disabled={!canEdit}
                invalid={breakInvalid}
                onPress={() => setPicker({ day: 'break', edge: 'start' })}
              />
              <Text style={styles.dash}>–</Text>
              <TimeChip
                value={breakRange.end}
                label="Öğle arası bitiş"
                disabled={!canEdit}
                invalid={breakInvalid}
                onPress={() => setPicker({ day: 'break', edge: 'end' })}
              />
            </>
          ) : (
            <Text style={styles.closed}>Yok</Text>
          )}
        </View>
      </View>
      {breakInvalid ? (
        <Text style={styles.error}>Öğle arası bitişi başlangıcından sonra olmalı.</Text>
      ) : null}

      <Divider />

      <View style={{ gap: Spacing.sm }}>
        <Text style={styles.label}>Varsayılan koltuk</Text>
        <Text style={styles.hint}>
          Randevuda önce bu koltuk verilir; o saatte doluysa boş olan başka koltuk.
        </Text>
        {canEdit ? (
          <View style={styles.chips}>
            {chairs.map((c) => (
              <Chip
                key={c.id}
                label={c.name}
                selected={chairId === c.id}
                onPress={() => {
                  setChairId(c.id);
                  touch();
                }}
              />
            ))}
            <Chip
              label="Seçilmedi"
              selected={chairId === null}
              onPress={() => {
                setChairId(null);
                touch();
              }}
            />
          </View>
        ) : (
          <Text style={styles.value}>{chairName ?? 'Seçilmedi'}</Text>
        )}
      </View>

      {msg ? (
        <Text style={[styles.msg, { color: msg.ok ? Colors.success : Colors.danger }]}>
          {msg.text}
        </Text>
      ) : null}
      {canEdit ? (
        <View style={styles.actions}>
          <Button
            label={busy ? 'Kaydediliyor…' : 'Planı kaydet'}
            icon="checkmark"
            onPress={save}
            disabled={busy}
          />
        </View>
      ) : (
        <Text style={styles.hint}>Yalnızca sahip ve yönetici değiştirir.</Text>
      )}

      {picker ? (
        <BottomSheet
          title={picker.edge === 'start' ? 'Başlangıç saati' : 'Bitiş saati'}
          onClose={() => setPicker(null)}>
          {options.map((m) => (
            <SheetOption
              key={m}
              label={minutesToTime(m)}
              selected={m === pickerValue}
              onPress={() => choose(m)}
            />
          ))}
        </BottomSheet>
      ) : null}
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Ekran
// ----------------------------------------------------------------------------
export default function DoctorPlanScreen() {
  const { clinic, doctors, chairs, doctorPlans, can } = useClinicSession();
  // Kaydedince oturum (planlar dahil) yeniden yüklensin; randevu saatleri hemen güncellensin
  const { reload } = useSession();
  const isWide = useIsWideLayout();
  const canEdit = can('klinik.yonet');
  const [selectedId, setSelectedId] = useState<string | undefined>(doctors[0]?.id);
  const selected = doctors.find((d) => d.id === selectedId) ?? doctors[0];

  if (!selected) {
    return (
      <Screen inStack>
        <Card>
          <Text style={styles.hint}>Klinikte kayıtlı hekim yok.</Text>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen inStack>
      <View style={[styles.columns, isWide && styles.columnsWide]}>
        <Card title="Hekimler" style={isWide ? styles.listCardWide : undefined}>
          <Text style={styles.hint}>Randevu saatleri her hekimin kendi planına göre açılır.</Text>
          <View style={{ gap: Spacing.xs }}>
            {doctors.map((d) => (
              <DoctorRow
                key={d.id}
                doctor={d}
                summary={planSummary(doctorPlans[d.id], chairs)}
                selected={d.id === selected.id}
                onPress={() => setSelectedId(d.id)}
              />
            ))}
          </View>
        </Card>

        <PlanEditor
          key={selected.id}
          doctor={selected}
          plan={doctorPlans[selected.id]}
          clinic={clinic}
          chairs={chairs}
          canEdit={canEdit}
          onSaved={reload}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  columns: { gap: Spacing.lg },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  listCardWide: { width: 300 },
  editorCard: { flex: 1, minWidth: 0 },

  hint: { fontSize: 13, color: Colors.textSecondary },
  label: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  value: { fontSize: 15, color: Colors.text },
  msg: { fontSize: 13 },
  error: { fontSize: 12, color: Colors.danger },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },

  note: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.warningSoft,
  },
  noteText: { fontSize: 13, color: Colors.warning },

  doctorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  doctorRowSelected: { backgroundColor: Colors.primarySoft, borderColor: Colors.primary },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primarySoft,
  },
  avatarSelected: { backgroundColor: Colors.primary },
  avatarText: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.primaryDeep },
  doctorName: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },

  dayRow: { paddingVertical: Spacing.sm, gap: Spacing.xs },
  dayDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  dayMain: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, flexWrap: 'wrap' },
  dayName: { width: 96, fontSize: 14, fontFamily: Fonts.bodyMedium, color: Colors.text },
  dayTimes: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 36 },
  dash: { fontSize: 14, color: Colors.textSecondary },
  closed: { fontSize: 13, color: Colors.textMuted },

  timeChip: {
    minWidth: 68,
    minHeight: 36,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  timeChipInvalid: { borderColor: Colors.danger, backgroundColor: Colors.dangerSoft },
  timeChipDisabled: { backgroundColor: Colors.background },
  timeChipText: { fontSize: 15, fontFamily: Fonts.bodyMedium, color: Colors.text },
});
