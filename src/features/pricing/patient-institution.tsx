/**
 * Hasta kartı > Formlar ve izinler > Anlaşmalı kurum.
 * Kurum seçilince bundan sonraki tedavi ve proformalarda fiyat kuruma göre gelir.
 * İstenirse açık plandaki planlanmış işlemler de yeniden fiyatlanır; kilitli ya da
 * imzalanmış planlar ve yazılmış borçlar değişmez.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { BottomSheet, SheetOption } from '@/components/bottom-sheet';
import { Badge, Button, TextField } from '@/components/ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import type { Patient } from '@/features/patients/types';
import { formatDate } from '@/features/patients/utils';
import { useClinicSession } from '@/features/session/session-context';
import { formatDateInput, parseDateInput, todayKey } from '@/lib/dates';

import {
  describeInstitution,
  institutionExpired,
  pricingRepository,
  useInstitutions,
} from './pricing';

export function PatientInstitutionSection({
  patient,
  onSaved,
}: {
  patient: Patient;
  onSaved: () => void;
}) {
  const { can } = useClinicSession();
  const canEdit = can('hasta.temel.yaz');
  const canReprice = can('tedavi.yaz') && can('odeme.oku');
  const { data: institutions } = useInstitutions();
  const current = institutions.find((i) => i.id === patient.institution.id);
  const today = todayKey();

  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<string | null>(patient.institution.id ?? null);
  const [policyNo, setPolicyNo] = useState(patient.institution.policyNo ?? '');
  const [endsText, setEndsText] = useState(
    patient.institution.policyEndsOn ? formatDateInput(patient.institution.policyEndsOn) : '',
  );
  const [reprice, setReprice] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const openSheet = () => {
    setChoice(patient.institution.id ?? null);
    setPolicyNo(patient.institution.policyNo ?? '');
    setEndsText(patient.institution.policyEndsOn ? formatDateInput(patient.institution.policyEndsOn) : '');
    setReprice(true);
    setError(null);
    setNotice(null);
    setOpen(true);
  };

  // Poliçe bilgisi kuruma aittir: başka kurum seçilince boşalır, eskisine dönülünce geri gelir
  const pick = (id: string | null) => {
    setChoice(id);
    const same = id === (patient.institution.id ?? null);
    setPolicyNo(same ? (patient.institution.policyNo ?? '') : '');
    setEndsText(
      same && patient.institution.policyEndsOn ? formatDateInput(patient.institution.policyEndsOn) : '',
    );
  };

  const save = async () => {
    const policyEndsOn = endsText.trim() ? parseDateInput(endsText) : undefined;
    if (choice && policyEndsOn === null) {
      setError('Geçerlilik sonu için GG.AA.YYYY biçiminde bir tarih girin.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await pricingRepository.setPatientInstitution(patient.id, {
        institutionId: choice,
        policyNo,
        policyEndsOn: policyEndsOn ?? undefined,
      });
      let msg: string | null = null;
      if (reprice && canReprice && choice !== (patient.institution.id ?? null)) {
        const n = await pricingRepository.repriceOpenTreatments(patient.id);
        msg = n > 0 ? `Açık plandaki ${n} işlemin fiyatı güncellendi.` : null;
      }
      setOpen(false);
      setNotice(msg);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const active = institutions.filter((i) => i.active || i.id === patient.institution.id);
  const changed = choice !== (patient.institution.id ?? null);
  const policyExpired = !!patient.institution.policyEndsOn && patient.institution.policyEndsOn < today;

  return (
    <View style={{ gap: Spacing.sm }}>
      <Text style={styles.section}>Anlaşmalı kurum</Text>
      <Pressable
        onPress={canEdit ? openSheet : undefined}
        disabled={!canEdit}
        accessibilityRole={canEdit ? 'button' : undefined}
        accessibilityLabel={`Anlaşmalı kurum: ${current?.name ?? 'yok'}`}
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
        <Ionicons name="business-outline" size={18} color={Colors.textMuted} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.value}>{current?.name ?? 'Yok · klinik fiyatları'}</Text>
          {current ? (
            <Text style={styles.hint}>
              {describeInstitution(current)}
              {patient.institution.policyNo ? ` · Poliçe ${patient.institution.policyNo}` : ''}
              {patient.institution.policyEndsOn
                ? ` · geçerlilik ${formatDate(patient.institution.policyEndsOn)}`
                : ''}
            </Text>
          ) : null}
        </View>
        {current && (institutionExpired(current, today) || policyExpired) ? (
          <Badge label="Süresi doldu" tone="warning" />
        ) : null}
        {canEdit ? <Text style={styles.link}>{current ? 'Değiştir' : 'Seç'}</Text> : null}
      </Pressable>
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      {open ? (
        <BottomSheet title="Anlaşmalı kurum" onClose={() => setOpen(false)}>
          <Text style={styles.hint}>
            Bundan sonraki tedavi ve proformalarda fiyat seçilen kuruma göre gelir.
          </Text>
          <SheetOption
            label="Yok"
            sublabel="Klinik fiyatları"
            selected={choice === null}
            onPress={() => pick(null)}
          />
          {active.map((i) => (
            <SheetOption
              key={i.id}
              label={i.name}
              sublabel={`${describeInstitution(i)}${institutionExpired(i, today) ? ' · anlaşmanın süresi doldu' : ''}`}
              selected={choice === i.id}
              onPress={() => pick(i.id)}
            />
          ))}
          {active.length === 0 ? (
            <Text style={styles.hint}>
              Henüz anlaşmalı kurum tanımlanmadı. {"Ayarlar › Anlaşmalı Kurumlar'dan ekleyebilirsiniz."}
            </Text>
          ) : null}
          {choice ? (
            <View style={styles.fields}>
              <View style={{ flexGrow: 1, flexBasis: 160 }}>
                <TextField
                  label="Poliçe / kart no"
                  value={policyNo}
                  onChangeText={setPolicyNo}
                  placeholder="İsteğe bağlı"
                  autoCorrect={false}
                />
              </View>
              <View style={{ flexGrow: 1, flexBasis: 140 }}>
                <TextField
                  label="Geçerlilik sonu"
                  value={endsText}
                  onChangeText={setEndsText}
                  placeholder="GG.AA.YYYY"
                  keyboardType="numbers-and-punctuation"
                  maxLength={10}
                />
              </View>
            </View>
          ) : null}
          {changed && canReprice ? (
            <View style={styles.reprice}>
              <Switch
                value={reprice}
                onValueChange={setReprice}
                accessibilityLabel="Açık plandaki işlemlerin fiyatını güncelle"
                trackColor={{ false: Colors.border, true: Colors.primary }}
                thumbColor="#FFFFFF"
              />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.repriceTitle}>Açık plandaki işlemlerin fiyatını güncelle</Text>
                <Text style={styles.hint}>
                  Yalnızca planlanmış işlemler. Kilitli ya da imzalanmış planlar ve yazılmış
                  borçlar değişmez.
                </Text>
              </View>
            </View>
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <Button label="Vazgeç" variant="secondary" onPress={() => setOpen(false)} disabled={busy} />
            <Button
              label={busy ? 'Kaydediliyor…' : 'Kaydet'}
              icon="checkmark"
              onPress={() => void save()}
              disabled={busy}
            />
          </View>
        </BottomSheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    fontSize: 12,
    fontFamily: Fonts.bodySemi,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44 },
  value: { fontSize: 14, color: Colors.text },
  hint: { fontSize: 12, color: Colors.textMuted, lineHeight: 17 },
  link: { fontSize: 14, fontWeight: '600', color: Colors.primary },
  notice: { fontSize: 13, color: Colors.success },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginTop: Spacing.sm },
  reprice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: 12,
    backgroundColor: Colors.primarySoft,
  },
  repriceTitle: { fontSize: 14, fontWeight: '600', color: Colors.primaryDeep },
  error: { fontSize: 13, color: Colors.danger },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, marginTop: Spacing.sm },
});
