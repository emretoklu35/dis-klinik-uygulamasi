import { Fragment, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Card, CenteredMessage, Chip, Divider, Screen, TextField } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { usePriceList } from '@/features/payments/payments';
import { searchTariff, sectionLabels, unitLabels, useTariff } from '@/features/pricing/pricing';
import { useClinicSession } from '@/features/session/session-context';
import { formatDateInput } from '@/lib/dates';
import { formatTL } from '@/lib/money';

/** Güncel TDB tarifesi: bölümlere göre, aranabilir. Salt okunur. */
export default function TdbTariffScreen() {
  const { can } = useClinicSession();
  const canRead = can('odeme.oku');
  const { data: tariff, loading, error } = useTariff(canRead);
  const { data: prices } = usePriceList(canRead);
  const [query, setQuery] = useState('');
  const [section, setSection] = useState<number | undefined>(undefined);

  // TDB kodu → klinikte eşleştirilmiş kalem(ler)
  const linked = useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const p of prices) if (p.tdbCode && p.active) (m[p.tdbCode] ??= []).push(p.name);
    return m;
  }, [prices]);

  const rows = useMemo(
    () => (tariff ? searchTariff(tariff.items, query, query.trim() ? undefined : section) : []),
    [tariff, query, section],
  );

  if (!canRead) {
    return (
      <Screen inStack>
        <Card>
          <CenteredMessage icon="lock-closed-outline" title="Tarifeyi görme yetkiniz yok." />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen inStack>
      <Card title={tariff?.title ?? 'TDB tarifesi'}>
        {tariff ? (
          <Text style={styles.muted}>
            {tariff.items.length} işlem · KDV dahil (%10) · yürürlük {formatDateInput(tariff.validFrom)}.
            Yeni yılın tarifesi yürürlük gününden itibaren kendiliğinden uygulanır; önceden verilen
            proforma ve planlar eski fiyatını korur.
          </Text>
        ) : null}
        <TextField
          label="Ara"
          value={query}
          onChangeText={setQuery}
          placeholder="İşlem adı veya kod (ör. 2-27)"
          autoCorrect={false}
        />
        {!query.trim() ? (
          <View style={styles.chips}>
            <Chip label="Tümü" selected={section === undefined} onPress={() => setSection(undefined)} />
            {Object.entries(sectionLabels).map(([k, label]) => (
              <Chip
                key={k}
                label={label}
                selected={section === Number(k)}
                onPress={() => setSection(Number(k))}
              />
            ))}
          </View>
        ) : null}
      </Card>
      <Card>
        {error ? (
          <Text style={styles.error}>{error}</Text>
        ) : loading && !tariff ? (
          <ActivityIndicator color={Colors.primary} />
        ) : !tariff ? (
          <Text style={styles.muted}>Yürürlükte bir TDB tarifesi bulunamadı.</Text>
        ) : rows.length === 0 ? (
          <Text style={styles.muted}>Aramaya uyan işlem yok.</Text>
        ) : (
          rows.map((r, i) => (
            <Fragment key={r.code}>
              {i > 0 && <Divider />}
              <View style={styles.item} accessible accessibilityLabel={`${r.code} ${r.name}, ${formatTL(r.amount)}`}>
                <Text style={styles.code}>{r.code}</Text>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.name}>{r.name}</Text>
                  <Text style={styles.muted}>
                    {unitLabels[r.unit]}
                    {r.note ? ` · ${r.note}` : ''}
                  </Text>
                  {linked[r.code] ? (
                    <Text style={styles.link}>↔ Klinikte: {linked[r.code].join(', ')}</Text>
                  ) : null}
                </View>
                <Text style={styles.amount}>{formatTL(r.amount)}</Text>
              </View>
            </Fragment>
          ))
        )}
      </Card>
      <Text style={styles.footer}>
        Kaynak: Türk Dişhekimleri Birliği rehber tarifesi. ↔ işareti, işlemin kliniğin fiyat
        listesindeki karşılığıdır; eşleştirme Fiyat listesi ekranından yapılır.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md, paddingVertical: 2 },
  code: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primaryDeep,
    backgroundColor: Colors.primarySoft,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
    minWidth: 44,
    textAlign: 'center',
  },
  name: { fontSize: 14, fontWeight: '500', color: Colors.text, lineHeight: 19 },
  amount: { fontSize: 14, fontWeight: '700', color: Colors.text },
  link: { fontSize: 12, fontWeight: '600', color: Colors.primary },
  muted: { fontSize: 12, color: Colors.textSecondary, lineHeight: 17 },
  error: { fontSize: 13, color: Colors.danger },
  footer: { fontSize: 12, color: Colors.textSecondary, lineHeight: 17, paddingHorizontal: Spacing.xs },
});
