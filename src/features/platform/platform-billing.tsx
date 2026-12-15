/**
 * Yönetici paneli — paket ve abonelik bölümleri:
 *  - SubscriptionPanel: kliniğin paketi, anlaşılan fiyatı, indirimi, özel sınırı, durumu, ödemeleri
 *  - PlansTab: Paketler ve Fiyatlar (liste fiyatı ve sınırlar) + fiyat geçmişi
 *  - RequestsTab: kliniklerden gelen yükseltme talepleri
 * Tutarlar TL, KDV hariç. Liste fiyatı değişince mevcut klinikler etkilenmez; her kliniğin
 * anlaştığı fiyat kendi kaydında durur.
 */

import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';

import { Badge, Button, Card, Chip, Segmented, TextField } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { formatDate, formatDateTime } from '@/features/patients/utils';
import {
  PERIOD_LABEL,
  formatLira,
  type BillingPeriod,
  type Subscription,
  type UpgradeKind,
} from '@/features/subscription/subscription';
import { formatDateInput, parseDateInput } from '@/lib/dates';
import { kurusToInput, parseTL } from '@/lib/money';

import {
  platformRepository,
  usePlatformData,
  type Plan,
  type PlanChange,
  type PlatformClinic,
  type SubscriptionPayment,
  type UpgradeRequest,
} from './platform';

// ---------------------------------------------------------------------------
// Form yardımcıları
// ---------------------------------------------------------------------------

const liraInput = (v: number | null | undefined) =>
  v === null || v === undefined ? '' : kurusToInput(Math.round(v * 100));

/** Boş → null, geçersiz → undefined */
function parseLira(text: string): number | null | undefined {
  if (!text.trim()) return null;
  const k = parseTL(text);
  return k === null ? undefined : k / 100;
}

function parseInt0(text: string): number | null | undefined {
  if (!text.trim()) return null;
  const n = Number(text.trim());
  return Number.isInteger(n) && n >= 0 ? n : undefined;
}

function parseDate(text: string): string | null | undefined {
  if (!text.trim()) return null;
  return parseDateInput(text) ?? undefined;
}

const dateInput = (key: string | null | undefined) => (key ? formatDateInput(key) : '');

export const KIND_LABEL: Record<UpgradeKind, string> = {
  hekim: 'Ek hekim',
  personel: 'Ek personel',
  paket: 'Paket değişikliği',
  diger: 'Diğer',
};

function ErrorText({ text }: { text: string | null }) {
  return text ? <Text style={styles.error}>{text}</Text> : null;
}

// ---------------------------------------------------------------------------
// Kliniğin aboneliği
// ---------------------------------------------------------------------------

export function SubscriptionPanel({
  clinic,
  plans,
  onChanged,
}: {
  clinic: PlatformClinic;
  plans: Plan[];
  onChanged: (notice?: string) => void;
}) {
  const s = clinic.subscription;
  if (!s) return <Text style={styles.muted}>Bu kliniğin abonelik kaydı yok.</Text>;
  return (
    <View style={{ gap: Spacing.lg }}>
      <StatusActions clinicId={clinic.id} sub={s} onChanged={onChanged} />
      <SubscriptionForm
        key={JSON.stringify(s) + (clinic.note ?? '')}
        clinicId={clinic.id}
        sub={s}
        note={clinic.note ?? ''}
        plans={plans}
        onSaved={() => onChanged('Abonelik kaydedildi.')}
      />
      <Payments clinicId={clinic.id} version={s.paidUntil ?? ''} />
    </View>
  );
}

function StatusActions({
  clinicId,
  sub,
  onChanged,
}: {
  clinicId: string;
  sub: Subscription;
  onChanged: (notice?: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<string | undefined>) => {
    setBusy(true);
    setError(null);
    try {
      onChanged(await fn());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'İşlem yapılamadı.');
    } finally {
      setBusy(false);
    }
  };

  const listDiffers =
    sub.listPrice !== null && sub.listPrice !== undefined && sub.agreedPrice !== sub.listPrice;

  return (
    <View style={styles.box}>
      <Text style={styles.label}>Durum ve ödeme</Text>
      <View style={styles.actions}>
        <Button
          label="Ödeme alındı"
          icon="cash-outline"
          disabled={busy || sub.agreedPrice === null}
          onPress={() =>
            run(async () => {
              const to = await platformRepository.recordPayment(clinicId);
              return `Ödeme kaydedildi; ${formatDate(to)} tarihine kadar aktif.`;
            })
          }
        />
        {sub.state === 'deneme' || sub.state === 'deneme_bitti' ? (
          <>
            <Button
              label="Denemeyi 7 gün uzat"
              variant="secondary"
              disabled={busy}
              onPress={() =>
                run(async () => {
                  await platformRepository.setStatus(clinicId, 'deneme', 7);
                  return 'Deneme 7 gün uzatıldı.';
                })
              }
            />
          </>
        ) : null}
        {sub.state !== 'salt_okunur' && sub.state !== 'iptal' ? (
          <Button
            label="Salt okunur yap"
            variant="secondary"
            disabled={busy}
            onPress={() =>
              run(async () => {
                await platformRepository.setStatus(clinicId, 'salt_okunur');
                return 'Klinik salt okunur: kayıtları görür, yeni kayıt açamaz.';
              })
            }
          />
        ) : (
          <Button
            label="Aktife al"
            variant="secondary"
            disabled={busy}
            onPress={() =>
              run(async () => {
                await platformRepository.setStatus(clinicId, 'aktif');
                return 'Klinik aktif.';
              })
            }
          />
        )}
        {sub.state !== 'iptal' ? (
          <Button
            label="İptal et"
            variant="secondary"
            disabled={busy}
            onPress={() =>
              run(async () => {
                await platformRepository.setStatus(clinicId, 'iptal');
                return 'Abonelik iptal edildi. Klinik 30 gün verisini dışa aktarabilir (salt okunur).';
              })
            }
          />
        ) : null}
      </View>
      {sub.agreedPrice === null ? (
        <Text style={styles.muted}>Ödeme kaydı için önce anlaşılan fiyatı girin.</Text>
      ) : null}
      {sub.repriceOn ? (
        <View style={styles.inline}>
          <Text style={[styles.muted, styles.grow]}>
            {formatDate(sub.repriceOn)} sonrasındaki ilk ödemede liste fiyatına (
            {formatLira(sub.listPrice)}) geçecek. Klinik sahibi uygulamada görüyor.
          </Text>
          <Button
            label="Geri al"
            variant="secondary"
            disabled={busy}
            onPress={() =>
              run(async () => {
                await platformRepository.scheduleReprice(clinicId, false);
                return 'Fiyat geçişi geri alındı; anlaşılan fiyat devam ediyor.';
              })
            }
          />
        </View>
      ) : listDiffers ? (
        <View style={styles.inline}>
          <Text style={[styles.muted, styles.grow]}>
            Anlaşılan fiyat {formatLira(sub.agreedPrice)}, güncel liste fiyatı{' '}
            {formatLira(sub.listPrice)}.
          </Text>
          <Button
            label="Yenilemede yeni fiyata geçir"
            variant="secondary"
            disabled={busy}
            onPress={() =>
              run(async () => {
                const on = await platformRepository.scheduleReprice(clinicId, true);
                return `Yeni fiyat ${formatDate(on ?? undefined)} sonrasındaki ilk ödemede başlar (en az 30 gün önceden bildirim).`;
              })
            }
          />
        </View>
      ) : null}
      <ErrorText text={error} />
    </View>
  );
}

function SubscriptionForm({
  clinicId,
  sub,
  note: initialNote,
  plans,
  onSaved,
}: {
  clinicId: string;
  sub: Subscription;
  note: string;
  plans: Plan[];
  onSaved: () => void;
}) {
  const [plan, setPlan] = useState(sub.planCode);
  const [period, setPeriod] = useState<BillingPeriod>(sub.period);
  const [seats, setSeats] = useState(sub.doctorSeats);
  const [price, setPrice] = useState(liraInput(sub.agreedPrice));
  const [extra, setExtra] = useState(liraInput(sub.agreedExtraDoctor));
  const [discount, setDiscount] = useState(sub.discountPct ? String(sub.discountPct) : '');
  const [discountUntil, setDiscountUntil] = useState(dateInput(sub.discountUntil));
  const [discountNote, setDiscountNote] = useState(sub.discountNote ?? '');
  const [doctorOverride, setDoctorOverride] = useState(
    sub.doctorLimitOverride ? String(sub.doctorLimitOverride) : '',
  );
  const [staffOverride, setStaffOverride] = useState(
    sub.staffLimitOverride !== null && sub.staffLimitOverride !== undefined
      ? String(sub.staffLimitOverride)
      : '',
  );
  const [overrideUntil, setOverrideUntil] = useState(dateInput(sub.overrideUntilDate));
  const [note, setNote] = useState(initialNote);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = plans.find((p) => p.code === plan);
  const maxSeats = selected?.maxDoctors ?? Math.max(selected?.includedDoctors ?? 1, seats) + 10;
  const seatOptions = selected
    ? Array.from(
        {
          length: Math.min(maxSeats, selected.includedDoctors + 14) - selected.includedDoctors + 1,
        },
        (_, i) => selected.includedDoctors + i,
      )
    : [seats];

  const choosePlan = (code: string) => {
    const p = plans.find((x) => x.code === code);
    setPlan(code);
    if (!p) return;
    setSeats(p.includedDoctors);
    // Paket değişince anlaşılan fiyat liste fiyatından başlar (istenirse elle değişir)
    setPrice(liraInput(period === 'aylik' ? p.monthlyPrice : p.yearlyPrice));
    setExtra(liraInput(period === 'aylik' ? p.extraDoctorMonthly : p.extraDoctorYearly));
  };
  const choosePeriod = (v: BillingPeriod) => {
    setPeriod(v);
    if (!selected) return;
    setPrice(liraInput(v === 'aylik' ? selected.monthlyPrice : selected.yearlyPrice));
    setExtra(liraInput(v === 'aylik' ? selected.extraDoctorMonthly : selected.extraDoctorYearly));
  };

  const save = async () => {
    const agreedPrice = parseLira(price);
    const agreedExtra = parseLira(extra);
    const discountPct = parseInt0(discount);
    const dUntil = parseDate(discountUntil);
    const dOverride = parseInt0(doctorOverride);
    const sOverride = parseInt0(staffOverride);
    const oUntil = parseDate(overrideUntil);
    if (agreedPrice === undefined || agreedExtra === undefined)
      return setError('Tutarı kontrol edin.');
    if (
      discountPct === undefined ||
      (discountPct !== null && (discountPct < 1 || discountPct > 100))
    ) {
      return setError('İndirim yüzde 1 ile 100 arasında olmalı.');
    }
    if (dUntil === undefined || oUntil === undefined) return setError('Tarihi GG.AA.YYYY yazın.');
    if (dOverride === undefined || sOverride === undefined || dOverride === 0) {
      return setError('Özel sınırı kontrol edin.');
    }
    setBusy(true);
    setError(null);
    try {
      await platformRepository.saveSubscription(clinicId, {
        plan,
        period,
        doctorSeats: seats,
        agreedPrice,
        agreedExtra,
        discountPct,
        discountUntil: dUntil,
        discountNote,
        doctorOverride: dOverride,
        staffOverride: sOverride,
        overrideUntil: oUntil,
        note,
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Abonelik kaydedilemedi.');
      setBusy(false);
    }
  };

  const listPrice = selected
    ? period === 'aylik'
      ? selected.monthlyPrice
      : selected.yearlyPrice
    : null;

  return (
    <View style={styles.box}>
      <Text style={styles.label}>Paket ve fiyat</Text>
      <View style={styles.chips}>
        {plans.map((p) => (
          <Chip
            key={p.code}
            label={p.onSale ? p.name : `${p.name} (satışta değil)`}
            selected={plan === p.code}
            onPress={() => choosePlan(p.code)}
          />
        ))}
      </View>
      <Segmented
        label="Ödeme dönemi"
        value={period}
        onChange={choosePeriod}
        options={[
          { value: 'aylik', label: PERIOD_LABEL.aylik },
          { value: 'yillik', label: PERIOD_LABEL.yillik },
        ]}
      />
      {seatOptions.length > 1 ? (
        <>
          <Text style={styles.label}>Hekim hakkı</Text>
          <View style={styles.chips}>
            {seatOptions.map((n) => (
              <Chip key={n} label={String(n)} selected={seats === n} onPress={() => setSeats(n)} />
            ))}
          </View>
          <Text style={styles.muted}>
            {selected?.includedDoctors} hekim pakete dahil; fazlası ek hekim ücretiyle.
          </Text>
        </>
      ) : null}
      <View style={styles.row2}>
        <View style={styles.col}>
          <TextField
            label={`Anlaşılan fiyat (${PERIOD_LABEL[period].toLowerCase()}, KDV hariç)`}
            value={price}
            onChangeText={setPrice}
            keyboardType="decimal-pad"
            placeholder="Teklif bekleniyor"
            hint={listPrice !== null ? `Liste fiyatı ${formatLira(listPrice)}` : 'Teklif ile'}
          />
        </View>
        <View style={styles.col}>
          <TextField
            label="Ek hekim (dönem başına)"
            value={extra}
            onChangeText={setExtra}
            keyboardType="decimal-pad"
            placeholder="—"
          />
        </View>
      </View>
      <View style={styles.row2}>
        <View style={[styles.col, { flexBasis: 120 }]}>
          <TextField
            label="İndirim %"
            value={discount}
            onChangeText={setDiscount}
            keyboardType="number-pad"
            placeholder="Yok"
          />
        </View>
        <View style={[styles.col, { flexBasis: 160 }]}>
          <TextField
            label="İndirim bitişi"
            value={discountUntil}
            onChangeText={setDiscountUntil}
            placeholder="Süresiz"
            hint="GG.AA.YYYY"
          />
        </View>
        <View style={styles.col}>
          <TextField
            label="İndirim notu"
            value={discountNote}
            onChangeText={setDiscountNote}
            placeholder="Ör. Açılış kampanyası"
          />
        </View>
      </View>
      <Text style={styles.label}>Özel sınır (isteğe bağlı)</Text>
      <View style={styles.row2}>
        <View style={[styles.col, { flexBasis: 120 }]}>
          <TextField
            label="Hekim"
            value={doctorOverride}
            onChangeText={setDoctorOverride}
            keyboardType="number-pad"
            placeholder={String(seats)}
          />
        </View>
        <View style={[styles.col, { flexBasis: 120 }]}>
          <TextField
            label="Personel"
            value={staffOverride}
            onChangeText={setStaffOverride}
            keyboardType="number-pad"
            placeholder={selected ? String(selected.staffPerDoctor * seats) : ''}
          />
        </View>
        <View style={[styles.col, { flexBasis: 160 }]}>
          <TextField
            label="Bitiş"
            value={overrideUntil}
            onChangeText={setOverrideUntil}
            placeholder="Süresiz"
            hint="GG.AA.YYYY"
          />
        </View>
      </View>
      <TextField
        label="Panel notu"
        value={note}
        onChangeText={setNote}
        placeholder="Yalnızca panelde görünür"
        multiline
      />
      <ErrorText text={error} />
      <View style={styles.actions}>
        <Button
          label={busy ? 'Kaydediliyor…' : 'Kaydet'}
          icon="checkmark"
          onPress={save}
          disabled={busy}
        />
      </View>
    </View>
  );
}

function Payments({ clinicId, version }: { clinicId: string; version: string }) {
  const load = useCallback(
    () => platformRepository.payments(clinicId),
    // `version` ödeme alınınca listeyi yeniler
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clinicId, version],
  );
  const { data, loading, error } = usePlatformData<SubscriptionPayment[]>(
    load,
    [],
    'Ödemeler yüklenemedi.',
  );
  return (
    <View style={styles.box}>
      <Text style={styles.label}>Ödeme geçmişi</Text>
      {loading && data.length === 0 ? <ActivityIndicator color={Colors.primary} /> : null}
      <ErrorText text={error} />
      {!loading && data.length === 0 ? <Text style={styles.muted}>Henüz ödeme yok.</Text> : null}
      {data.map((p) => (
        <View key={p.id} style={styles.payRow}>
          <Text style={[styles.line, { flex: 1 }]}>
            {formatDate(p.coversFrom)} – {formatDate(p.coversTo)}
          </Text>
          <Text style={styles.line}>{formatLira(p.amount)}</Text>
          <Text style={[styles.muted, { flexBasis: '100%' }]}>
            {PERIOD_LABEL[p.period]} · kayıt {formatDateTime(p.recordedAt)}
            {p.note ? ` · ${p.note}` : ''}
          </Text>
        </View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Paketler ve Fiyatlar
// ---------------------------------------------------------------------------

const loadPlans = () => platformRepository.plans();
const loadHistory = () => platformRepository.planHistory();
const EMPTY_PLANS: Plan[] = [];
const EMPTY_HISTORY: PlanChange[] = [];

export function usePlans() {
  return usePlatformData(loadPlans, EMPTY_PLANS, 'Paketler yüklenemedi.');
}

export function PlansTab({ onSaved }: { onSaved: (notice: string) => void }) {
  const plans = usePlans();
  const history = usePlatformData(loadHistory, EMPTY_HISTORY, 'Fiyat geçmişi yüklenemedi.');
  const names = Object.fromEntries(plans.data.map((p) => [p.code, p.name]));
  return (
    <View style={{ gap: Spacing.lg }}>
      <View style={styles.info}>
        <Text style={styles.infoText}>
          Fiyatlar TL ve KDV hariç. Liste fiyatı değişince yalnızca yeni klinikler etkilenir; mevcut
          klinikler anlaştığı fiyatla devam eder. Mevcut bir kliniği yeni fiyata geçirmek için
          klinik ayrıntısında “Yenilemede yeni fiyata geçir”i kullanın (en az 30 gün sonra başlar).
        </Text>
      </View>
      <ErrorText text={plans.error} />
      {plans.loading && plans.data.length === 0 ? (
        <ActivityIndicator color={Colors.primary} />
      ) : null}
      <View style={styles.planGrid}>
        {plans.data.map((p) => (
          <PlanEditor
            key={p.code + p.updatedAt}
            plan={p}
            onSaved={() => {
              plans.reload();
              history.reload();
              onSaved(`${p.name} kaydedildi.`);
            }}
          />
        ))}
      </View>
      <Card title="Fiyat geçmişi">
        <ErrorText text={history.error} />
        {!history.loading && history.data.length === 0 ? (
          <Text style={styles.muted}>Henüz değişiklik yok.</Text>
        ) : null}
        {history.data.map((h) => (
          <View key={h.id} style={styles.historyRow}>
            <Text style={styles.line}>
              {names[h.planCode] ?? h.planCode} · {formatDateTime(h.changedAt)}
              {h.changedBy ? ` · ${h.changedBy}` : ''}
            </Text>
            {Object.keys(h.newValues).map((k) => (
              <Text key={k} style={styles.muted}>
                {FIELD_LABEL[k] ?? k}: {showValue(k, h.oldValues[k])} →{' '}
                {showValue(k, h.newValues[k])}
              </Text>
            ))}
          </View>
        ))}
      </Card>
    </View>
  );
}

const FIELD_LABEL: Record<string, string> = {
  name: 'Ad',
  tagline: 'Kısa açıklama',
  monthly_price: 'Aylık',
  yearly_price: 'Yıllık',
  extra_doctor_monthly: 'Ek hekim aylık',
  extra_doctor_yearly: 'Ek hekim yıllık',
  included_doctors: 'Dahil hekim',
  max_doctors: 'En çok hekim',
  staff_per_doctor: 'Hekim başına personel',
  storage_gb: 'Depolama (GB)',
  on_sale: 'Satışta',
};

function showValue(key: string, v: unknown) {
  if (v === null || v === undefined)
    return key.includes('price') || key.includes('extra') ? 'teklif' : 'sınırsız';
  if (typeof v === 'boolean') return v ? 'evet' : 'hayır';
  if (key.includes('price') || key.startsWith('extra')) return formatLira(Number(v));
  return String(v);
}

function PlanEditor({ plan, onSaved }: { plan: Plan; onSaved: () => void }) {
  const [name, setName] = useState(plan.name);
  const [tagline, setTagline] = useState(plan.tagline);
  const [monthly, setMonthly] = useState(liraInput(plan.monthlyPrice));
  const [yearly, setYearly] = useState(liraInput(plan.yearlyPrice));
  const [extraM, setExtraM] = useState(liraInput(plan.extraDoctorMonthly));
  const [extraY, setExtraY] = useState(liraInput(plan.extraDoctorYearly));
  const [included, setIncluded] = useState(String(plan.includedDoctors));
  const [max, setMax] = useState(plan.maxDoctors === null ? '' : String(plan.maxDoctors));
  const [staff, setStaff] = useState(String(plan.staffPerDoctor));
  const [storage, setStorage] = useState(String(plan.storageGb));
  const [onSale, setOnSale] = useState(plan.onSale);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const m = parseLira(monthly);
  const y = parseLira(yearly);
  const freeMonths = m && y ? Math.round((12 - y / m) * 10) / 10 : null;
  const freeText = freeMonths !== null ? freeMonths.toLocaleString('tr-TR') : '';

  const save = async () => {
    const values = {
      monthlyPrice: parseLira(monthly),
      yearlyPrice: parseLira(yearly),
      extraDoctorMonthly: parseLira(extraM),
      extraDoctorYearly: parseLira(extraY),
    };
    if (Object.values(values).some((v) => v === undefined))
      return setError('Tutarları kontrol edin.');
    const inc = parseInt0(included);
    const mx = parseInt0(max);
    const st = parseInt0(staff);
    const sg = parseInt0(storage);
    if (!inc || mx === undefined || st === undefined || st === null || !sg) {
      return setError('Sayıları kontrol edin.');
    }
    if (mx !== null && mx < inc) return setError('En çok hekim, dahil hekimden az olamaz.');
    if (name.trim().length < 2) return setError('Paket adını yazın.');
    setBusy(true);
    setError(null);
    try {
      await platformRepository.savePlan({
        ...plan,
        name: name.trim(),
        tagline,
        monthlyPrice: values.monthlyPrice ?? null,
        yearlyPrice: values.yearlyPrice ?? null,
        extraDoctorMonthly: values.extraDoctorMonthly ?? null,
        extraDoctorYearly: values.extraDoctorYearly ?? null,
        includedDoctors: inc,
        maxDoctors: mx,
        staffPerDoctor: st,
        storageGb: sg,
        onSale,
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Paket kaydedilemedi.');
      setBusy(false);
    }
  };

  return (
    <View style={styles.planCard}>
      <View style={styles.inline}>
        <Text style={[styles.planName, { flex: 1 }]}>{plan.name}</Text>
        <Badge label={onSale ? 'Satışta' : 'Satışta değil'} tone={onSale ? 'success' : 'muted'} />
      </View>
      <View style={styles.row2}>
        <View style={styles.col}>
          <TextField label="Ad" value={name} onChangeText={setName} />
        </View>
        <View style={styles.col}>
          <TextField label="Kısa açıklama" value={tagline} onChangeText={setTagline} />
        </View>
      </View>
      <View style={styles.row2}>
        <View style={styles.col}>
          <TextField
            label="Aylık (TL)"
            value={monthly}
            onChangeText={setMonthly}
            keyboardType="decimal-pad"
            placeholder="Teklif ile"
          />
        </View>
        <View style={styles.col}>
          <TextField
            label="Yıllık (TL)"
            value={yearly}
            onChangeText={setYearly}
            keyboardType="decimal-pad"
            placeholder="Teklif ile"
            hint={
              freeMonths !== null && freeMonths > 0 ? `Yıllıkta ${freeText} ay bedava` : undefined
            }
          />
        </View>
      </View>
      <View style={styles.row2}>
        <View style={styles.col}>
          <TextField
            label="Ek hekim aylık"
            value={extraM}
            onChangeText={setExtraM}
            keyboardType="decimal-pad"
            placeholder="—"
          />
        </View>
        <View style={styles.col}>
          <TextField
            label="Ek hekim yıllık"
            value={extraY}
            onChangeText={setExtraY}
            keyboardType="decimal-pad"
            placeholder="—"
          />
        </View>
      </View>
      <View style={styles.row2}>
        <View style={[styles.col, { flexBasis: 100 }]}>
          <TextField
            label="Dahil hekim"
            value={included}
            onChangeText={setIncluded}
            keyboardType="number-pad"
          />
        </View>
        <View style={[styles.col, { flexBasis: 100 }]}>
          <TextField
            label="En çok hekim"
            value={max}
            onChangeText={setMax}
            keyboardType="number-pad"
            placeholder="Sınırsız"
          />
        </View>
        <View style={[styles.col, { flexBasis: 100 }]}>
          <TextField
            label="Hekim başı personel"
            value={staff}
            onChangeText={setStaff}
            keyboardType="number-pad"
          />
        </View>
        <View style={[styles.col, { flexBasis: 100 }]}>
          <TextField
            label="Depolama GB"
            value={storage}
            onChangeText={setStorage}
            keyboardType="number-pad"
          />
        </View>
      </View>
      <View style={styles.inline}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Satışta</Text>
          <Text style={styles.muted}>
            Kapalıysa yeni klinik bu paketle açılmaz; mevcutlar devam eder.
          </Text>
        </View>
        <Switch
          value={onSale}
          onValueChange={setOnSale}
          accessibilityLabel="Satışta"
          trackColor={{ true: Colors.primary, false: Colors.border }}
          thumbColor="#FFFFFF"
        />
      </View>
      <Text style={styles.muted}>Son değişiklik {formatDateTime(plan.updatedAt)}</Text>
      <ErrorText text={error} />
      <View style={styles.actions}>
        <Button
          label={busy ? 'Kaydediliyor…' : 'Kaydet'}
          icon="checkmark"
          onPress={save}
          disabled={busy}
        />
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Yükseltme talepleri
// ---------------------------------------------------------------------------

const loadRequests = () => platformRepository.requests();
const EMPTY_REQUESTS: UpgradeRequest[] = [];

export function useUpgradeRequests() {
  return usePlatformData(loadRequests, EMPTY_REQUESTS, 'Talepler yüklenemedi.');
}

export function RequestsTab({
  requests,
  onChanged,
  onOpenClinic,
}: {
  requests: ReturnType<typeof useUpgradeRequests>;
  onChanged: (notice: string) => void;
  onOpenClinic: (clinicId: string) => void;
}) {
  const open = requests.data.filter((r) => r.status === 'bekliyor');
  const closed = requests.data.filter((r) => r.status !== 'bekliyor');
  return (
    <View style={{ gap: Spacing.lg }}>
      <Card title={`Bekleyen · ${open.length}`}>
        <ErrorText text={requests.error} />
        {requests.loading && requests.data.length === 0 ? (
          <ActivityIndicator color={Colors.primary} />
        ) : null}
        {!requests.loading && open.length === 0 ? (
          <Text style={styles.muted}>Bekleyen talep yok.</Text>
        ) : null}
        {open.map((r) => (
          <RequestRow
            key={r.id}
            request={r}
            onOpenClinic={onOpenClinic}
            onChanged={(n) => {
              requests.reload();
              onChanged(n);
            }}
          />
        ))}
      </Card>
      {closed.length ? (
        <Card title="Son 30 gün kapatılan">
          {closed.map((r) => (
            <View key={r.id} style={styles.historyRow}>
              <Text style={styles.line}>
                {r.clinicName} · {KIND_LABEL[r.kind]}
              </Text>
              <Text style={styles.muted}>
                {r.status === 'tamamlandi' ? 'Tamamlandı' : 'Reddedildi'} ·{' '}
                {formatDateTime(r.resolvedAt)}
                {r.resolvedNote ? ` · ${r.resolvedNote}` : ''}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}
    </View>
  );
}

function RequestRow({
  request: r,
  onChanged,
  onOpenClinic,
}: {
  request: UpgradeRequest;
  onChanged: (notice: string) => void;
  onOpenClinic: (clinicId: string) => void;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resolve = async (done: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await platformRepository.resolveRequest(r.id, done, note);
      onChanged(done ? 'Talep tamamlandı olarak kapatıldı.' : 'Talep reddedildi.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Talep kapatılamadı.');
      setBusy(false);
    }
  };
  return (
    <View style={styles.box}>
      <View style={styles.inline}>
        <Text style={[styles.planName, { flex: 1, fontSize: 15 }]}>
          {r.clinicName} · {KIND_LABEL[r.kind]}
        </Text>
        <Badge label="Bekliyor" tone="warning" />
      </View>
      <Text style={styles.muted}>
        {r.memberName ?? 'Klinik'} · {formatDateTime(r.createdAt)}
      </Text>
      {r.message ? <Text style={styles.line}>“{r.message}”</Text> : null}
      <TextField
        label="Not (isteğe bağlı)"
        value={note}
        onChangeText={setNote}
        placeholder="Ör. Aranıp Profesyonel'e geçirildi"
      />
      <Text style={styles.muted}>
        Önce kliniğin aboneliğini güncelleyin (paket ya da hekim hakkı), sonra talebi kapatın.
      </Text>
      <ErrorText text={error} />
      <View style={styles.actions}>
        <Button
          label="Kliniği aç"
          variant="secondary"
          icon="open-outline"
          onPress={() => onOpenClinic(r.clinicId)}
        />
        <Button label="Reddet" variant="secondary" onPress={() => resolve(false)} disabled={busy} />
        <Button label="Tamamlandı" icon="checkmark" onPress={() => resolve(true)} disabled={busy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  info: { padding: Spacing.md, borderRadius: Radius.md, backgroundColor: Colors.primarySoft },
  infoText: { fontSize: 14, lineHeight: 20, color: Colors.text },
  label: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  line: { fontSize: 14, color: Colors.text },
  muted: { fontSize: 12, color: Colors.textSecondary, lineHeight: 17 },
  error: { fontSize: 13, color: Colors.danger },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  inline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, flexWrap: 'wrap' },
  grow: { flexGrow: 1, flexBasis: 240, minWidth: 0 },
  row2: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  col: { flexGrow: 1, flexBasis: 200, minWidth: 0 },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.sm,
    flexWrap: 'wrap',
    marginTop: 4,
  },
  payRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  planGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg },
  planCard: {
    flexGrow: 1,
    flexBasis: 360,
    gap: Spacing.sm,
    padding: Spacing.lg,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  planName: { fontSize: 18, fontFamily: Fonts.heading, color: Colors.text },
  historyRow: {
    gap: 2,
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
});
