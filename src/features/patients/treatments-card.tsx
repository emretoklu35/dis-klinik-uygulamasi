import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BottomSheet, SheetOption } from '@/components/bottom-sheet';
import { Button, Chip, Segmented, TextField } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { matchPrice, usePriceList, type PriceItem } from '@/features/payments/payments';
import {
  institutionExpired,
  searchTariff,
  quoteTotal, unitLabels,
  usePatientPricer,
  type TariffItem,
} from '@/features/pricing/pricing';
import { needsCompletionRadiograph } from '@/features/radiographs/radiographs';
import { useClinicSession } from '@/features/session/session-context';
import { formatDateInput, parseDateInput, todayKey } from '@/lib/dates';
import { formatTL, kurusToInput, parseTL } from '@/lib/money';

import { patientRepository } from './repository';
import type { Treatment, TreatmentInput, TreatmentKind, TreatmentStatus } from './types';
import {
  guessTreatmentKind,
  normalizeForSearch,
  treatmentKindLabels,
  treatmentStatusLabels,
} from './utils';

/** FDI diş numarası: kalıcı 11–48, süt dişi 51–85. Birden fazla diş virgülle. */
const FDI = /^([1-4][1-8]|[5-8][1-5])$/;
export function validateTeeth(text: string) {
  const parts = text
    .split(/[,\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (parts.length === 0) return { value: undefined, error: null };
  const bad = parts.filter((t) => !FDI.test(t));
  if (bad.length)
    return {
      value: undefined,
      error: `Geçersiz diş numarası: ${bad.join(', ')} (FDI: 11–48, süt dişi 51–85).`,
    };
  return { value: parts.join(', '), error: null };
}

export type TreatmentEditor = { mode: 'new' } | { mode: 'edit'; treatment: Treatment };

/** Tedavi planındaki bir işlemi ekler ya da düzenler. */
export function TreatmentForm({
  editor,
  patientId,
  institutionId,
  planId,
  locked = false,
  hasCompletionRadiograph,
  onDone,
  onCancel,
}: {
  editor: TreatmentEditor;
  patientId: string;
  /** Hastanın anlaşmalı kurumu: ücret bu kuruma göre önerilir */
  institutionId?: string;
  /** Yeni işlemin ekleneceği plan */
  planId?: string;
  /** Plan kilitliyse yalnızca durum, tarih ve not değişir (anlaşılan bilgiler sabit) */
  locked?: boolean;
  /** Bu tedaviye bağlı geçerli bir bitim röntgeni var mı? */
  hasCompletionRadiograph: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { clinic, member, can } = useClinicSession();
  const canPrice = can('odeme.oku');
  const { data: prices } = usePriceList(canPrice);
  const t = editor.mode === 'edit' ? editor.treatment : null;
  const [dateText, setDateText] = useState(formatDateInput(t?.date ?? todayKey()));
  const [procedure, setProcedureText] = useState(t?.procedure ?? '');
  const [kind, setKindValue] = useState<TreatmentKind | undefined>(t?.kind);
  const labels = Object.values(treatmentKindLabels);
  /** Tür seçilince açıklama boşsa (ya da başka bir türün adıysa) türün adıyla dolar. */
  const setKind = (k: TreatmentKind) => {
    setKindValue(k);
    if (!procedure.trim() || labels.includes(procedure.trim())) {
      setProcedureText(treatmentKindLabels[k]);
    }
  };
  /** Tür seçilmeden açıklama yazılırsa tür tahmin edilir. */
  const setProcedure = (text: string) => {
    setProcedureText(text);
    if (!kind) {
      const guess = guessTreatmentKind(text);
      if (guess) setKindValue(guess);
    }
  };
  const [tooth, setTooth] = useState(t?.tooth ?? '');
  // Plana eklenen işlem varsayılan olarak "planlandı"dır.
  const [status, setStatus] = useState<TreatmentStatus>(t?.status ?? 'planlandi');
  const [amountText, setAmountText] = useState(t?.amount != null ? kurusToInput(t.amount) : '');
  const [priceItemId, setPriceItemId] = useState(t?.priceItemId);
  const [pickPrice, setPickPrice] = useState(false);
  const [pickTdb, setPickTdb] = useState(false);
  const [priceQuery, setPriceQuery] = useState('');
  // Hastanın kurumu: fiyat önerisi kurum kuralına göre (istenirse klinik fiyatı)
  const pricer = usePatientPricer(institutionId, canPrice);
  const institution = pricer.institution;
  const expired = !!institution && institutionExpired(institution, todayKey());
  const [useInstitution, setUseInstitution] = useState(!t || !!t.institutionId || !t.priceItemId);
  // Seçilen fiyatın kaynağı. auto: tutar diş sayısı değişince yeniden hesaplanır.
  const [src, setSrc] = useState<{
    item?: PriceItem;
    tdb?: TariffItem;
    unit: number;
    perTooth: boolean;
    institutionId?: string;
    tdbCode?: string;
    detail: string;
    auto: boolean;
  } | null>(
    t && (t.institutionId || t.tdbCode)
      ? {
          unit: t.amount ?? 0,
          perTooth: false,
          institutionId: t.institutionId,
          tdbCode: t.tdbCode,
          detail: t.tdbCode ? `TDB ${t.tdbCode}` : '',
          auto: false,
        }
      : null,
  );
  /** Fiyatı kaynağından hesaplar; diş başına TDB işleminde diş sayısıyla çarpar. */
  const applySource = (
    item: PriceItem | undefined,
    tdb: TariffItem | undefined,
    inst: boolean,
    teethText = tooth,
  ) => {
    const q = pricer.quote(item, tdb, inst);
    if (!q) return;
    const tItem = tdb ?? (q.tdbCode ? pricer.tariff?.byCode[q.tdbCode] : undefined);
    // TDB fiyatı diş başınadır; kliniğin kendi fiyatları bugünkü gibi girildiği tutarla kalır
    const { perTooth, count: n } = quoteTotal(q, pricer.tariff, teethText);
    const base =
      q.source === 'kurum-tdb' && tItem
        ? `TDB ${tItem.code} · ${formatTL(tItem.amount)}`
        : q.source === 'kurum-klinik' && item
          ? `Klinik fiyatı ${formatTL(item.amount)}`
          : q.source === 'tdb' && tItem
            ? `TDB ${tItem.code}`
            : q.fallback
              ? 'TDB karşılığı yok, klinik fiyatı'
              : 'Klinik fiyatı';
    const rule =
      q.institutionId && institution
        ? `${institution.discountPct ? ` − %${String(institution.discountPct).replace('.', ',')}` : ''}${institution.roundTo ? `, ${institution.roundTo / 100} TL'ye yuvarlı` : ''}`
        : '';
    setSrc({
      item,
      tdb,
      unit: q.amount,
      perTooth,
      institutionId: q.institutionId,
      tdbCode: q.tdbCode,
      detail: `${base}${rule}${perTooth ? ` → ${formatTL(q.amount)} × ${n} diş` : ''}`,
      auto: true,
    });
    setAmountText(kurusToInput(q.amount * n));
  };
  const nameFrom = (name: string) => {
    if (!procedure.trim() || labels.includes(procedure.trim())) setProcedureText(name);
    if (!kind) {
      const guess = guessTreatmentKind(name);
      if (guess) setKindValue(guess);
    }
  };
  const choosePrice = (item: PriceItem) => {
    setPriceItemId(item.id);
    applySource(item, undefined, useInstitution);
    nameFrom(item.name);
    setPickPrice(false);
    setPriceQuery('');
  };
  const chooseTdb = (tdb: TariffItem) => {
    // Bu TDB koduna eşleştirilmiş klinik kalemi varsa ona da bağlanır
    const item = prices.find((p) => p.active && p.tdbCode === tdb.code);
    setPriceItemId(item?.id);
    applySource(item, tdb, useInstitution);
    nameFrom(tdb.name);
    setPickTdb(false);
    setPriceQuery('');
  };
  const switchSource = (inst: boolean) => {
    setUseInstitution(inst);
    const item = src?.item ?? prices.find((p) => p.id === priceItemId);
    if (item || src?.tdb) applySource(item, src?.tdb, inst);
  };
  const changeTooth = (text: string) => {
    setTooth(text);
    if (src?.auto && src.perTooth) applySource(src.item, src.tdb, useInstitution, text);
  };
  // Ücret boşsa fiyat listesinden öneri (işlem adına göre), hastanın kurumuna göre fiyatlı
  const suggestion = amountText.trim()
    ? undefined
    : matchPrice(procedure || (kind ? treatmentKindLabels[kind] : ''), prices);
  const suggestionQuote = suggestion ? pricer.quote(suggestion, undefined, useInstitution) : null;
  const suggestionTotal = suggestionQuote ? quoteTotal(suggestionQuote, pricer.tariff, tooth) : null;
  const [note, setNote] = useState(t?.note ?? '');
  const [errors, setErrors] = useState<
    Partial<Record<'date' | 'kind' | 'tooth' | 'amount' | 'form', string>>
  >({});
  const [saving, setSaving] = useState(false);
  // Bitim röntgeni uyarısı: engellemez, bir kez onay ister.
  const [radiographWarning, setRadiographWarning] = useState(false);

  const save = async (confirmed = false) => {
    const e: typeof errors = {};
    const date = parseDateInput(dateText);
    if (!date) e.date = 'GG.AA.YYYY biçiminde geçerli bir tarih girin.';
    else if (status === 'tamamlandi' && date > todayKey())
      e.date = 'Tamamlanan tedavi ileri tarihli olamaz.';
    if (!kind) e.kind = 'Yapılan ya da planlanan işlemi seçin.';
    const teeth = validateTeeth(tooth);
    if (teeth.error) e.tooth = teeth.error;
    const amount = amountText.trim() ? parseTL(amountText) : undefined;
    if (amount === null) e.amount = 'Geçerli bir tutar girin (ör. 2.500 ya da 2.500,50).';
    setErrors(e);
    if (Object.keys(e).length > 0 || !date || !kind || amount === null) return;
    // Açıklama boşsa türün adı kaydedilir.
    const name = procedure.trim() || treatmentKindLabels[kind];
    if (
      !confirmed &&
      status === 'tamamlandi' &&
      needsCompletionRadiograph(name) &&
      !hasCompletionRadiograph
    ) {
      setRadiographWarning(true);
      return;
    }

    // Kilitli planda anlaşılan bilgiler olduğu gibi gönderilir (veritabanı da denetler)
    const fixed =
      locked && t
        ? {
            procedure: t.procedure,
            kind: t.kind,
            tooth: t.tooth,
            amount: t.amount,
            priceItemId: t.priceItemId,
            institutionId: t.institutionId,
            tdbCode: t.tdbCode,
          }
        : null;
    const input: TreatmentInput = {
      date,
      procedure: name,
      kind,
      tooth: teeth.value,
      status,
      note: note.trim() || undefined,
      planId: t ? undefined : planId,
      amount,
      // Elle değiştirilen tutar yine de fiyat kalemine bağlı kalır (borçta fark notu düşülür)
      priceItemId: amount != null ? priceItemId : undefined,
      institutionId: amount != null ? src?.institutionId : undefined,
      tdbCode: amount != null ? src?.tdbCode : undefined,
      ...fixed,
    };
    setSaving(true);
    try {
      if (t) await patientRepository.updateTreatment(t.id, input);
      // Yeni kaydın hekimi, kaydı giren hekimdir.
      else await patientRepository.addTreatment(clinic.id, patientId, member.id, input);
      onDone();
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Tedavi kaydedilemedi.' });
      setSaving(false);
    }
  };

  return (
    <View style={styles.form}>
      <Text style={styles.formTitle}>
        {t ? 'İşlemi düzenle' : 'Plana işlem ekle'} · {t ? t.doctorName : member.name}
      </Text>
      <Segmented
        label="Durum"
        value={status}
        options={(Object.keys(treatmentStatusLabels) as TreatmentStatus[]).map((s) => ({
          value: s,
          label: treatmentStatusLabels[s],
        }))}
        onChange={setStatus}
      />
      {locked && t ? (
        <View style={styles.lockedBox}>
          <Text style={styles.lockedTitle}>
            {t.tooth ? `${t.tooth} · ` : ''}
            {t.procedure}
            {t.amount != null && canPrice ? ` · ${formatTL(t.amount)}` : ''}
          </Text>
          <Text style={styles.lockedText}>
            Plan kilitli: işlem, diş ve ücret değiştirilemez. Durumu, tarihi ve notu
            güncelleyebilirsiniz.
          </Text>
        </View>
      ) : (
        <>
          <View style={{ gap: Spacing.sm }}>
            <Text style={styles.kindLabel}>
              Yapılan işlem <Text style={{ color: Colors.danger }}>*</Text>
            </Text>
            <View style={styles.chips}>
              {(Object.keys(treatmentKindLabels) as TreatmentKind[]).map((k) => (
                <Chip
                  key={k}
                  label={treatmentKindLabels[k]}
                  selected={kind === k}
                  onPress={() => setKind(k)}
                />
              ))}
            </View>
            {errors.kind ? <Text style={styles.error}>{errors.kind}</Text> : null}
          </View>
          <TextField
            label="Açıklama"
            value={procedure}
            onChangeText={setProcedure}
            placeholder="Ör. İmplant 4.0×10 mm, Panoramik röntgen"
            hint="Seçtiğiniz işlemin adıyla dolar; gerekirse ayrıntı ekleyin."
          />
        </>
      )}
      <View style={styles.row}>
        <View style={styles.col}>
          <TextField
            label="Tarih"
            value={dateText}
            onChangeText={setDateText}
            error={errors.date}
            placeholder="GG.AA.YYYY"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
          />
        </View>
        {locked ? null : (
          <View style={styles.col}>
            <TextField
              label="Diş (FDI)"
              value={tooth}
              onChangeText={changeTooth}
              error={errors.tooth}
              placeholder="Ör. 36 veya 11, 21"
              hint="Genel işlemlerde boş bırakın."
              keyboardType="numbers-and-punctuation"
            />
          </View>
        )}
      </View>
      {canPrice && !locked ? (
        <View style={{ gap: Spacing.sm }}>
          <TextField
            label="Ücret (₺)"
            value={amountText}
            onChangeText={(v) => {
              setAmountText(v);
              if (!v.trim()) {
                setPriceItemId(undefined);
                setSrc(null);
              } else if (src?.auto) setSrc({ ...src, auto: false, detail: `${src.detail} · elle değiştirildi` });
            }}
            error={errors.amount}
            placeholder="Ör. 2.500"
            keyboardType="decimal-pad"
            hint="İşlem tamamlanınca bu tutar hastanın borcuna eklenir."
          />
          {institution ? (
            <Segmented
              label="Fiyat"
              value={useInstitution ? 'kurum' : 'klinik'}
              options={[
                { value: 'kurum', label: institution.name },
                { value: 'klinik', label: 'Klinik fiyatı' },
              ]}
              onChange={(v) => switchSource(v === 'kurum')}
            />
          ) : null}
          {expired && useInstitution ? (
            <Text style={styles.warnInline}>
              {institution!.name} anlaşmasının süresi doldu. Klinik fiyatı uygulanacaksa yukarıdan
              değiştirin.
            </Text>
          ) : null}
          {src?.detail && amountText.trim() ? <Text style={styles.detail}>{src.detail}</Text> : null}
          <View style={styles.links}>
            {prices.some((p) => p.active) ? (
              <Pressable onPress={() => setPickPrice(true)} accessibilityRole="button" hitSlop={6}>
                <Text style={styles.link}>Fiyat listesinden seç</Text>
              </Pressable>
            ) : null}
            {pricer.tariff ? (
              <Pressable onPress={() => setPickTdb(true)} accessibilityRole="button" hitSlop={6}>
                <Text style={styles.link}>{"TDB'den seç"}</Text>
              </Pressable>
            ) : null}
          </View>
          {suggestion && suggestionQuote ? (
            <Pressable
              onPress={() => choosePrice(suggestion)}
              accessibilityRole="button"
              accessibilityLabel={`${formatTL(suggestionTotal!.total)} ücreti uygula`}
              style={({ pressed }) => [styles.suggest, pressed && { opacity: 0.7 }]}>
              <Text style={styles.suggestText}>
                Ücret boş. Fiyat listesinde “{suggestion.name}”: {formatTL(suggestionTotal!.total)}
                {suggestionTotal!.perTooth && suggestionTotal!.count > 1
                  ? ` (${formatTL(suggestionQuote.amount)} × ${suggestionTotal!.count} diş)`
                  : ''}
                {suggestionQuote.institutionId && institution ? ` (${institution.name})` : ''}
              </Text>
              <Text style={styles.link}>Uygula</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <TextField
        label="Not"
        value={note}
        onChangeText={setNote}
        placeholder="İsteğe bağlı"
        multiline
      />
      {radiographWarning ? (
        <View style={styles.warnBox}>
          <Text style={styles.warnText}>
            Bitim röntgeni yüklenmedi. {procedure.trim() || (kind ? treatmentKindLabels[kind] : '')}{' '}
            için tedavi sonrası röntgen önerilir. Yine de “Tamamlandı” olarak kaydedilsin mi?
            (Röntgeni sonra Röntgenler bölümünden ekleyip bu tedaviye bağlayabilirsiniz.)
          </Text>
          <View style={styles.actions}>
            <Button
              label="Vazgeç"
              variant="secondary"
              onPress={() => setRadiographWarning(false)}
            />
            <Button label="Yine de kaydet" onPress={() => save(true)} disabled={saving} />
          </View>
        </View>
      ) : null}
      {errors.form ? <Text style={styles.error}>{errors.form}</Text> : null}
      {pickPrice ? (
        <BottomSheet
          title="Fiyat listesi"
          onClose={() => setPickPrice(false)}
          header={
            <TextField
              label="Ara"
              value={priceQuery}
              onChangeText={setPriceQuery}
              placeholder="Ör. implant"
            />
          }>
          {prices
            .filter(
              (p) =>
                p.active &&
                normalizeForSearch(p.name).includes(normalizeForSearch(priceQuery.trim())),
            )
            .map((p) => {
              const q = pricer.quote(p, undefined, useInstitution);
              return (
                <SheetOption
                  key={p.id}
                  label={p.name}
                  sublabel={
                    q && q.amount !== p.amount
                      ? `${formatTL(q.amount)} · klinik ${formatTL(p.amount)}`
                      : formatTL(p.amount)
                  }
                  selected={p.id === priceItemId}
                  onPress={() => choosePrice(p)}
                />
              );
            })}
        </BottomSheet>
      ) : null}
      {pickTdb && pricer.tariff ? (
        <BottomSheet
          title={pricer.tariff.title}
          onClose={() => setPickTdb(false)}
          header={
            <TextField
              label="Ara"
              value={priceQuery}
              onChangeText={setPriceQuery}
              placeholder="İşlem adı veya kod (ör. 2-4)"
              autoCorrect={false}
            />
          }>
          {searchTariff(pricer.tariff.items, priceQuery)
            .slice(0, 60)
            .map((ti) => {
              const q = pricer.quote(undefined, ti, useInstitution);
              return (
                <SheetOption
                  key={ti.code}
                  label={`${ti.code} · ${ti.name}`}
                  sublabel={`${formatTL(q?.amount ?? ti.amount)} · ${unitLabels[ti.unit]}${ti.note ? ` · ${ti.note}` : ''}`}
                  selected={ti.code === src?.tdbCode}
                  onPress={() => chooseTdb(ti)}
                />
              );
            })}
        </BottomSheet>
      ) : null}
      <View style={styles.actions}>
        {t && t.status === 'planlandi' && !locked ? (
          <Button
            label="Plandan çıkar"
            icon="trash-outline"
            variant="secondary"
            disabled={saving}
            onPress={async () => {
              setSaving(true);
              try {
                await patientRepository.removePlannedTreatment(t.id);
                onDone();
              } catch (err) {
                setErrors({
                  form: err instanceof Error ? err.message : 'İşlem plandan çıkarılamadı.',
                });
                setSaving(false);
              }
            }}
          />
        ) : null}
        <Button label="Vazgeç" variant="secondary" onPress={onCancel} disabled={saving} />
        <Button
          label={saving ? 'Kaydediliyor…' : 'Kaydet'}
          icon="checkmark"
          onPress={() => save()}
          disabled={saving}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  formTitle: { fontSize: 15, fontWeight: '700', color: Colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg },
  col: { flexGrow: 1, flexBasis: 220 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
  error: { fontSize: 13, color: Colors.danger },
  kindLabel: { fontSize: 14, fontWeight: '600', color: Colors.text },
  warnBox: {
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.warningSoft,
  },
  warnText: { fontSize: 13, color: Colors.warning },
  link: { fontSize: 14, fontWeight: '600', color: Colors.primary },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg },
  detail: { fontSize: 12, color: Colors.textSecondary, lineHeight: 17 },
  warnInline: { fontSize: 12, color: Colors.warning, lineHeight: 17 },
  suggest: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Colors.warningSoft,
  },
  suggestText: { flex: 1, fontSize: 13, color: Colors.text, lineHeight: 18 },
  lockedBox: {
    gap: 4,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.primarySoft,
  },
  lockedTitle: { fontSize: 14, fontWeight: '600', color: Colors.text },
  lockedText: { fontSize: 12, color: Colors.primaryDeep },
});
