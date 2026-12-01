import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card, Divider, TextField } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { useClinicSession } from '@/features/session/session-context';

import { AnamnesisFields, fromFormValue, toFormValue, type AnamnesisValue } from './anamnesis';
import { patientRepository } from './repository';
import type { Patient } from './types';

function Row({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.value, danger && styles.valueDanger]}>{value}</Text>
    </View>
  );
}

const stamp = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString('tr-TR', {
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

/**
 * Sağlık bilgileri: klinik ekip görür (muhasebe görmez).
 * Hekim dışında biri girerse "Hekim onayı bekliyor" olur; hekim onaylar.
 * Klinik not yalnızca hekime açıktır.
 */
export function MedicalCard({ patient, onSaved }: { patient: Patient; onSaved: () => void }) {
  const { clinic, can } = useClinicSession();
  const medical = patient.medical;
  const canWrite = can('saglik.detay.yaz');
  const canApprove = can('saglik.onay');
  const canNote = can('saglik.not.yaz');
  const seeNote = can('saglik.not.oku');
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState<AnamnesisValue>({ answers: {}, allergies: '' });
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [approving, setApproving] = useState(false);

  if (!medical) return null;

  const pending = medical.status === 'onay_bekliyor';
  const answers = medical.anamnesis ?? {};
  const textAnswers = [
    ['Kullandığı ilaçlar', answers.ilaclar],
    ['Geçirdiği ameliyatlar', answers.ameliyat],
  ].filter(([, v]) => typeof v === 'string' && v.trim()) as [string, string][];

  const startEdit = () => {
    setValue(toFormValue(medical));
    setNote(medical.clinicalNotes ?? '');
    setError(null);
    setEditing(true);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await patientRepository.saveMedical(clinic.id, patient.id, fromFormValue(value));
      if (canNote && note.trim() !== (medical.clinicalNotes ?? '')) {
        await patientRepository.saveClinicalNote(clinic.id, patient.id, note);
      }
      setEditing(false);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sağlık bilgisi kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  };

  const approve = async () => {
    setApproving(true);
    setError(null);
    try {
      await patientRepository.approveMedical(patient.id);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Onaylanamadı.');
    } finally {
      setApproving(false);
    }
  };

  const removingAllergies =
    editing && medical.allergies.length > 0 && fromFormValue(value).allergies.length === 0;

  return (
    <Card
      title="Sağlık bilgileri"
      action={
        canWrite && !editing ? (
          <Button label="Düzenle" icon="create-outline" variant="secondary" onPress={startEdit} />
        ) : null
      }>
      {!editing && (medical.enteredAt || pending) ? (
        <View style={[styles.status, pending ? styles.statusPending : styles.statusOk]}>
          <Ionicons
            name={pending ? 'time-outline' : 'shield-checkmark-outline'}
            size={18}
            color={pending ? Colors.warning : Colors.success}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text
              style={[styles.statusTitle, { color: pending ? Colors.warning : Colors.success }]}>
              {pending ? 'Hekim onayı bekliyor' : 'Hekim onaylı'}
            </Text>
            <Text style={styles.statusMeta}>
              {pending
                ? `Giren: ${medical.enteredByName ?? '—'} · ${stamp(medical.enteredAt)}`
                : `${medical.approvedByName ?? '—'} · ${stamp(medical.approvedAt)}`}
            </Text>
            {pending && canApprove ? (
              <Text style={styles.statusMeta}>
                Belgeler kartındaki anamnez formuyla karşılaştırın, doğruysa onaylayın.
              </Text>
            ) : null}
          </View>
          {pending && canApprove ? (
            <Button
              label={approving ? 'Onaylanıyor…' : 'Onayla'}
              icon="checkmark"
              onPress={approve}
              disabled={approving}
            />
          ) : null}
        </View>
      ) : null}

      {editing ? (
        <>
          <AnamnesisFields value={value} onChange={setValue} />
          {removingAllergies ? (
            <Text style={styles.warn}>Tüm alerjileri siliyorsunuz: alerji uyarısı kalkacak.</Text>
          ) : null}
          {canNote ? (
            <TextField
              label="Klinik not (yalnızca hekim)"
              value={note}
              onChangeText={setNote}
              placeholder="Yalnızca hekimlerin göreceği not"
              multiline
            />
          ) : null}
          {!canApprove ? (
            <Text style={styles.hint}>
              Kaydedince uyarılar hemen çalışır; hastanın hekimine “Anamnezi doğrula” görevi düşer.
            </Text>
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <Button
              label="Vazgeç"
              variant="secondary"
              onPress={() => setEditing(false)}
              disabled={saving}
            />
            <Button
              label={saving ? 'Kaydediliyor…' : 'Kaydet'}
              icon="checkmark"
              onPress={save}
              disabled={saving}
            />
          </View>
        </>
      ) : (
        <>
          <Row
            label="Alerjiler"
            value={medical.allergies.join(', ') || 'Kayıt yok'}
            danger={medical.allergies.length > 0}
          />
          <Divider />
          <Row
            label="Hastalıklar / riskler"
            value={
              medical.conditions.filter((c) => !c.startsWith('İlaç: ')).join(', ') || 'Kayıt yok'
            }
            danger={medical.conditions.length > 0}
          />
          {textAnswers.map(([label, v]) => (
            <View key={label}>
              <Divider />
              <Row label={label} value={v} />
            </View>
          ))}
          {seeNote ? (
            <>
              <Divider />
              <Row label="Klinik not" value={medical.clinicalNotes || '—'} />
            </>
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.lg },
  label: { fontSize: 14, color: Colors.textSecondary },
  value: { fontSize: 14, color: Colors.text, fontWeight: '500', flexShrink: 1, textAlign: 'right' },
  valueDanger: { color: Colors.danger, fontWeight: '700' },
  warn: { fontSize: 13, color: Colors.warning },
  hint: { fontSize: 13, color: Colors.textSecondary },
  error: { fontSize: 13, color: Colors.danger },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
  },
  statusPending: { backgroundColor: Colors.warningSoft },
  statusOk: { backgroundColor: Colors.successSoft },
  statusTitle: { fontSize: 14, fontFamily: Fonts.bodySemi },
  statusMeta: { fontSize: 12, color: Colors.textSecondary },
});
