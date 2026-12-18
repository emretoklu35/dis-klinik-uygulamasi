import { Fragment, useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Badge, Button, Card, CenteredMessage, Divider, Screen, Segmented, TextField } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { usePriceList } from '@/features/payments/payments';
import {
  applyInstitutionRule,
  describeInstitution,
  institutionExpired,
  pricingRepository,
  useInstitutions,
  useTariff,
  type Institution,
  type InstitutionBase,
  type InstitutionInput,
} from '@/features/pricing/pricing';
import { useClinicSession } from '@/features/session/session-context';
import { formatDateInput, parseDateInput, todayKey } from '@/lib/dates';
import { formatTL } from '@/lib/money';
import { useFocusLoad } from '@/lib/use-focus-load';

type RoundText = '0' | '500' | '1000';
type DiscountMode = 'aynen' | 'indirimli';

/** Kurum ekle / düzenle. Örnek hesap, girilen kurala göre canlı güncellenir. */
function InstitutionForm({
  institution,
  onDone,
  onCancel,
}: {
  institution?: Institution;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { clinic } = useClinicSession();
  const { data: tariff } = useTariff();
  const { data: prices } = usePriceList();
  const [name, setName] = useState(institution?.name ?? '');
  const [base, setBase] = useState<InstitutionBase>(institution?.base ?? 'tdb');
  const [mode, setMode] = useState<DiscountMode>(institution?.discountPct ? 'indirimli' : 'aynen');
  const [pctText, setPctText] = useState(
    institution?.discountPct ? String(institution.discountPct).replace('.', ',') : '',
  );
  const [round, setRound] = useState<RoundText>(String(institution?.roundTo ?? 0) as RoundText);
  const [endsText, setEndsText] = useState(institution?.endsOn ? formatDateInput(institution.endsOn) : '');
  const [note, setNote] = useState(institution?.note ?? '');
  const [errors, setErrors] = useState<Partial<Record<'name' | 'pct' | 'ends' | 'form', string>>>({});
  const [busy, setBusy] = useState(false);

  const pct = mode === 'aynen' ? 0 : Number(pctText.replace(',', '.'));
  const pctValid = mode === 'aynen' || (Number.isFinite(pct) && pct > 0 && pct < 100);
  const roundTo = Number(round) as 0 | 500 | 1000;

  // Örnek: TDB'de kompozit dolgu, klinikte ilk aktif kalem
  const sampleTdb = tariff?.byCode['2-4'];
  const sampleItem = prices.find((p) => p.active);
  const sample =
    base === 'tdb'
      ? sampleTdb && { label: sampleTdb.name, from: `TDB ${sampleTdb.code}`, amount: sampleTdb.amount }
      : sampleItem && { label: sampleItem.name, from: 'Klinik fiyatı', amount: sampleItem.amount };

  const save = async (active = institution?.active ?? true) => {
    const e: typeof errors = {};
    if (!name.trim()) e.name = 'Kurum adını yazın.';
    if (!pctValid) e.pct = 'İndirim 0 ile 100 arasında olmalı (ör. 15 ya da 12,5).';
    const endsOn = endsText.trim() ? parseDateInput(endsText) : undefined;
    if (endsOn === null) e.ends = 'GG.AA.YYYY biçiminde geçerli bir tarih girin.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const input: InstitutionInput = {
      name,
      base,
      discountPct: Math.round(pct * 100) / 100,
      roundTo,
      endsOn: endsOn ?? undefined,
      note,
      active,
    };
    setBusy(true);
    try {
      if (institution) await pricingRepository.updateInstitution(institution.id, input);
      else await pricingRepository.createInstitution(clinic.id, input);
      onDone();
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Kurum kaydedilemedi.' });
      setBusy(false);
    }
  };

  return (
    <View style={styles.editor}>
      <TextField
        label="Kurum adı"
        required
        value={name}
        onChangeText={setName}
        error={errors.name}
        placeholder="Ör. sigorta şirketi ya da kurum"
      />
      <Segmented
        label="Fiyatlar nereden gelsin?"
        value={base}
        options={[
          { value: 'tdb', label: 'TDB tarifesi' },
          { value: 'klinik', label: 'Klinik fiyatları' },
        ]}
        onChange={setBase}
      />
      <Text style={styles.muted}>
        {base === 'tdb'
          ? 'Güncel yılın TDB tarifesi kullanılır; yeni yıl tarifesi yürürlüğe girince kendiliğinden geçer. TDB karşılığı olmayan işlemde klinik fiyatı uygulanır.'
          : 'Kliniğin kendi fiyat listesi kullanılır.'}
      </Text>
      <View style={styles.row}>
        <View style={styles.col}>
          <Segmented
            label="İndirim"
            value={mode}
            options={[
              { value: 'aynen', label: 'Aynen' },
              { value: 'indirimli', label: 'İndirimli' },
            ]}
            onChange={setMode}
          />
        </View>
        {mode === 'indirimli' ? (
          <View style={[styles.col, { flexBasis: 120, flexGrow: 0 }]}>
            <TextField
              label="İndirim (%)"
              value={pctText}
              onChangeText={setPctText}
              keyboardType="decimal-pad"
              placeholder="Ör. 15"
              error={errors.pct}
            />
          </View>
        ) : null}
      </View>
      <Segmented
        label="Kuruşları yuvarla"
        value={round}
        options={[
          { value: '0', label: 'Yuvarlama' },
          { value: '500', label: '5 TL' },
          { value: '1000', label: '10 TL' },
        ]}
        onChange={setRound}
      />
      {sample && pctValid ? (
        <View style={styles.sample}>
          <Text style={styles.sampleLabel}>ÖRNEK</Text>
          <View style={styles.sampleRow}>
            <Text style={styles.sampleName}>{sample.label}</Text>
            <Text style={styles.sampleAmount}>
              {formatTL(applyInstitutionRule(sample.amount, pct, roundTo))}
            </Text>
          </View>
          <Text style={styles.muted}>
            {sample.from} · {formatTL(sample.amount)}
            {pct ? ` − %${String(pct).replace('.', ',')}` : ''}
            {roundTo ? ` · ${roundTo / 100} TL'ye yuvarlı` : ''}
          </Text>
        </View>
      ) : null}
      <View style={styles.row}>
        <View style={styles.col}>
          <TextField
            label="Anlaşma bitiş tarihi"
            value={endsText}
            onChangeText={setEndsText}
            placeholder="GG.AA.YYYY"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
            error={errors.ends}
            hint="İsteğe bağlı. Süresi geçince tedavi eklerken uyarı çıkar."
          />
        </View>
        <View style={[styles.col, { flexBasis: 260 }]}>
          <TextField label="Anlaşma notu" value={note} onChangeText={setNote} placeholder="İsteğe bağlı" />
        </View>
      </View>
      {errors.form ? <Text style={styles.error}>{errors.form}</Text> : null}
      <View style={styles.actions}>
        {institution ? (
          <Button
            label={institution.active ? 'Kullanımdan kaldır' : 'Yeniden kullan'}
            variant="secondary"
            disabled={busy}
            onPress={() => void save(!institution.active)}
          />
        ) : null}
        <Button label="Vazgeç" variant="secondary" onPress={onCancel} disabled={busy} />
        <Button
          label={busy ? 'Kaydediliyor…' : 'Kaydet'}
          icon="checkmark"
          onPress={() => void save()}
          disabled={busy}
        />
      </View>
    </View>
  );
}

export default function InstitutionsScreen() {
  const { clinic, can } = useClinicSession();
  const canRead = can('odeme.oku');
  const canWrite = can('fiyat.yaz');
  const { data, loading, error, reload } = useInstitutions(canRead);
  const loadCounts = useCallback(
    () => (canRead ? pricingRepository.institutionPatientCounts(clinic.id) : Promise.resolve({})),
    [clinic.id, canRead],
  );
  const { data: counts, reload: reloadCounts } = useFocusLoad<Record<string, number>>(loadCounts, {});
  const [open, setOpen] = useState<string | 'new' | null>(null);
  const today = todayKey();

  if (!canRead) {
    return (
      <Screen inStack>
        <Card>
          <CenteredMessage icon="lock-closed-outline" title="Anlaşmalı kurumları görme yetkiniz yok." />
        </Card>
      </Screen>
    );
  }

  const done = () => {
    setOpen(null);
    reload();
    reloadCounts();
  };

  return (
    <Screen inStack>
      <Card
        title="Anlaşmalı kurumlar"
        action={
          canWrite && open !== 'new' ? (
            <Button label="Kurum ekle" icon="add" variant="secondary" onPress={() => setOpen('new')} />
          ) : undefined
        }>
        {open === 'new' ? <InstitutionForm onDone={done} onCancel={() => setOpen(null)} /> : null}
        {error ? (
          <Text style={styles.error}>{error}</Text>
        ) : loading && data.length === 0 ? (
          <ActivityIndicator color={Colors.primary} />
        ) : data.length === 0 ? (
          <Text style={styles.muted}>
            Henüz anlaşmalı kurum yok. Kurumu olmayan hastalara klinik fiyatları uygulanır.
          </Text>
        ) : (
          data.map((inst, i) => {
            const n = counts[inst.id] ?? 0;
            const expired = institutionExpired(inst, today);
            return (
              <Fragment key={inst.id}>
                {i > 0 && <Divider />}
                <Pressable
                  onPress={() => canWrite && setOpen(open === inst.id ? null : inst.id)}
                  disabled={!canWrite}
                  accessibilityRole={canWrite ? 'button' : undefined}
                  style={({ pressed }) => [styles.item, pressed && { opacity: 0.7 }]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.name, !inst.active && styles.inactive]}>{inst.name}</Text>
                    <Text style={styles.muted}>
                      {describeInstitution(inst)}
                      {inst.roundTo ? ` · ${inst.roundTo / 100} TL'ye yuvarlı` : ''}
                      {inst.endsOn ? ` · anlaşma sonu ${formatDateInput(inst.endsOn)}` : ''}
                    </Text>
                  </View>
                  {!inst.active ? (
                    <Badge label="Kullanımda değil" tone="muted" />
                  ) : expired ? (
                    <Badge label="Süresi doldu" tone="warning" />
                  ) : null}
                  <Text style={styles.count}>{n} hasta</Text>
                </Pressable>
                {open === inst.id ? (
                  <InstitutionForm institution={inst} onDone={done} onCancel={() => setOpen(null)} />
                ) : null}
              </Fragment>
            );
          })
        )}
      </Card>
      <Text style={styles.footer}>
        Kurumu olmayan hastalara klinik fiyatları uygulanır. Tüm fiyatlar KDV dahildir. Kurum
        fiyatı değişirse daha önce yazılmış ücretler ve borçlar değişmez.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 44 },
  name: { fontSize: 15, fontWeight: '600', color: Colors.text },
  inactive: { color: Colors.textMuted, textDecorationLine: 'line-through' },
  count: { fontSize: 13, color: Colors.textSecondary },
  muted: { fontSize: 12, color: Colors.textSecondary, lineHeight: 17 },
  editor: {
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.background,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg, alignItems: 'flex-start' },
  col: { flexGrow: 1, flexBasis: 180 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, flexWrap: 'wrap' },
  sample: {
    gap: 4,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sampleLabel: { fontSize: 11, fontWeight: '700', color: Colors.textSecondary, letterSpacing: 0.5 },
  sampleRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.md },
  sampleName: { flex: 1, fontSize: 14, color: Colors.text },
  sampleAmount: { fontSize: 15, fontWeight: '700', color: Colors.text },
  error: { fontSize: 13, color: Colors.danger },
  footer: { fontSize: 12, color: Colors.textSecondary, lineHeight: 17, paddingHorizontal: Spacing.xs },
});
