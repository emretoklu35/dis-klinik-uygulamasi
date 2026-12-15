/**
 * Laboratuvar işi arayüz parçaları: liste satırı, iş ayrıntısı (durum değiştirme + geçmiş)
 * ve yeni iş penceresi. Hasta kartı ve Laboratuvar ekranı ortak kullanır.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { BottomSheet } from '@/components/bottom-sheet';
import { Badge, Button, Chip, TextField } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { useClinicSession } from '@/features/session/session-context';
import { addDays, formatDateInput, formatDayShort, parseDateInput, todayKey } from '@/lib/dates';

import {
  appointmentBeforeReturn,
  isLate,
  labJobRepository,
  labNextSteps,
  labStatusInfo,
  type LabJob,
  type LabJobStatus,
} from './lab-jobs';

/** Sık gönderilen işler (dokununca "İş" alanına yazılır) */
const COMMON_WORKS = [
  'Zirkonyum kron',
  'E-max kron',
  'Metal destekli porselen',
  'İmplant üstü kron',
  'Köprü',
  'Lamina',
  'Tam protez',
  'Parsiyel protez',
  'Gece plağı',
];

const dayText = (key: string) => formatDayShort(key);

/** "Pzt 9 Kas 14:30" */
const startText = (local: string) => `${formatDayShort(local.slice(0, 10))} ${local.slice(11, 16)}`;

export function LabJobRow({
  job,
  showPatient,
  onPress,
}: {
  job: LabJob;
  showPatient?: boolean;
  onPress: () => void;
}) {
  const late = isLate(job);
  const early = appointmentBeforeReturn(job);
  const info = labStatusInfo[job.status];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${job.work}, ${info.label}`}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text style={styles.title} numberOfLines={1}>
          {showPatient ? `${job.patientName} · ` : ''}
          {job.work}
          {job.tooth ? ` · ${job.tooth}` : ''}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {job.labName}
          {job.doctorName ? ` · ${job.doctorName}` : ''} · Gönderim {dayText(job.sentOn)}
        </Text>
        <View style={styles.badges}>
          <Badge label={info.label} tone={late ? 'danger' : info.tone} />
          {job.status === 'labda' && job.dueOn ? (
            <Text style={[styles.meta, late && styles.danger]}>
              {late ? 'Gecikti · ' : 'Dönüş '}
              {dayText(job.dueOn)}
            </Text>
          ) : null}
        </View>
        {early ? (
          <Text style={[styles.meta, styles.warn]}>
            Randevu {startText(job.nextStart!)} · iş dönmeden önce
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
    </Pressable>
  );
}

type HistoryRow = Awaited<ReturnType<typeof labJobRepository.history>>[number];

export function LabJobSheet({
  job,
  onClose,
  onChanged,
}: {
  job: LabJob;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [history, setHistory] = useState<HistoryRow[] | null>(null);
  const [step, setStep] = useState<{ to: LabJobStatus; label: string; needsDue?: boolean } | null>(
    null,
  );
  const [dueText, setDueText] = useState(formatDateInput(addDays(todayKey(), 5)));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    labJobRepository
      .history(job.id)
      .then((h) => alive && setHistory(h))
      .catch(() => alive && setHistory([]));
    return () => {
      alive = false;
    };
  }, [job.id]);

  const steps = labNextSteps[job.status];
  const canCancel = job.status !== 'takildi' && job.status !== 'iptal';

  const apply = async () => {
    if (!step) return;
    setError(null);
    let due: string | undefined;
    if (step.needsDue && dueText.trim()) {
      const d = parseDateInput(dueText);
      if (!d) return setError('Dönüş günü GG.AA.YYYY olmalı.');
      due = d;
    }
    if (step.to === 'iptal' && note.trim().length < 3) return setError('İptal gerekçesi yazın.');
    setBusy(true);
    try {
      await labJobRepository.setStatus(job.id, step.to, due, note.trim() || undefined);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Güncellenemedi.');
      setBusy(false);
    }
  };

  const info = labStatusInfo[job.status];
  return (
    <BottomSheet title={job.work} onClose={onClose}>
      <View style={styles.form}>
        <View style={styles.summary}>
          <Text style={styles.title}>{job.patientName}</Text>
          <Text style={styles.meta}>
            {job.labName}
            {job.doctorName ? ` · ${job.doctorName}` : ''}
            {job.tooth ? ` · Diş ${job.tooth}` : ''}
            {job.shade ? ` · Renk ${job.shade}` : ''}
          </Text>
          <View style={styles.badges}>
            <Badge label={info.label} tone={isLate(job) ? 'danger' : info.tone} />
            {job.status === 'labda' && job.dueOn ? (
              <Text style={[styles.meta, isLate(job) && styles.danger]}>
                Beklenen dönüş {dayText(job.dueOn)}
              </Text>
            ) : null}
          </View>
          {job.note ? <Text style={styles.meta}>Not: {job.note}</Text> : null}
          {appointmentBeforeReturn(job) ? (
            <Text style={[styles.meta, styles.warn]}>
              Hastanın randevusu ({startText(job.nextStart!)}) iş dönmeden önce. Randevuyu ya da
              laboratuvarı kontrol edin.
            </Text>
          ) : null}
        </View>

        {steps.length || canCancel ? (
          <View style={{ gap: Spacing.sm }}>
            <Text style={styles.label}>Ne oldu?</Text>
            <View style={styles.chips}>
              {steps.map((s) => (
                <Chip
                  key={s.to + s.label}
                  label={s.label}
                  selected={step?.label === s.label}
                  onPress={() => setStep(s)}
                />
              ))}
              {canCancel ? (
                <Chip
                  label="İptal"
                  selected={step?.to === 'iptal'}
                  onPress={() => setStep({ to: 'iptal', label: 'İptal' })}
                />
              ) : null}
            </View>
            {step ? (
              <>
                {step.needsDue ? (
                  <TextField
                    label="Yeni beklenen dönüş"
                    value={dueText}
                    onChangeText={setDueText}
                    placeholder="GG.AA.YYYY"
                    keyboardType="numbers-and-punctuation"
                    maxLength={10}
                  />
                ) : null}
                <TextField
                  label={step.to === 'iptal' ? 'İptal gerekçesi' : 'Not (isteğe bağlı)'}
                  value={note}
                  onChangeText={setNote}
                  placeholder={
                    step.to === 'iptal'
                      ? 'Ör. Hasta tedaviden vazgeçti'
                      : 'Ör. Renk bir ton açılacak'
                  }
                  maxLength={300}
                />
                {error ? <Text style={styles.error}>{error}</Text> : null}
                <Button
                  label={busy ? 'Kaydediliyor…' : 'Kaydet'}
                  icon="checkmark"
                  variant={step.to === 'iptal' ? 'danger' : 'primary'}
                  onPress={apply}
                  disabled={busy}
                />
              </>
            ) : null}
          </View>
        ) : null}

        <View style={{ gap: 6 }}>
          <Text style={styles.label}>Geçmiş</Text>
          {history === null ? (
            <ActivityIndicator color={Colors.primary} />
          ) : (
            history.map((h) => (
              <View key={h.id} style={styles.event}>
                <View style={styles.dot} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.eventText}>
                    {h.status === 'labda' && h.id !== history[0]?.id
                      ? 'Laboratuvara geri gönderildi'
                      : h.status === 'labda'
                        ? 'Laboratuvara gönderildi'
                        : labStatusInfo[h.status].label}
                    {h.dueOn ? ` · dönüş ${dayText(h.dueOn)}` : ''}
                  </Text>
                  <Text style={styles.meta}>
                    {dayText(h.at.slice(0, 10))}
                    {h.by ? ` · ${h.by}` : ''}
                    {h.note ? ` · ${h.note}` : ''}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>
      </View>
    </BottomSheet>
  );
}

export function NewLabJobSheet({
  patientId,
  patientName,
  onClose,
  onSaved,
}: {
  patientId: string;
  patientName: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { clinic, doctors, member, roles } = useClinicSession();
  const [labs, setLabs] = useState<{ id: string; name: string }[] | null>(null);
  const [labId, setLabId] = useState<string | undefined>();
  const [labName, setLabName] = useState('');
  const [work, setWork] = useState('');
  const [tooth, setTooth] = useState('');
  const [shade, setShade] = useState('');
  const [doctorId, setDoctorId] = useState<string | undefined>(
    roles.includes('hekim') ? member.id : undefined,
  );
  const [sentText, setSentText] = useState(formatDateInput(todayKey()));
  const [dueText, setDueText] = useState(formatDateInput(addDays(todayKey(), 7)));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    labJobRepository
      .labs(clinic.id)
      .then((l) => {
        if (!alive) return;
        setLabs(l);
        if (l.length === 1) setLabId(l[0].id);
      })
      .catch(() => alive && setLabs([]));
    return () => {
      alive = false;
    };
  }, [clinic.id]);

  const save = async () => {
    setError(null);
    if (!work.trim()) return setError('Ne gönderildiğini yazın.');
    if (!labId && !labName.trim()) return setError('Laboratuvar seçin ya da adını yazın.');
    const sent = parseDateInput(sentText);
    if (!sent) return setError('Gönderim günü GG.AA.YYYY olmalı.');
    let due: string | undefined;
    if (dueText.trim()) {
      const d = parseDateInput(dueText);
      if (!d) return setError('Dönüş günü GG.AA.YYYY olmalı.');
      due = d;
    }
    setBusy(true);
    try {
      await labJobRepository.create(clinic.id, {
        patientId,
        labId,
        labName: labId ? undefined : labName.trim(),
        work: work.trim(),
        tooth: tooth.trim() || undefined,
        shade: shade.trim() || undefined,
        doctorId,
        sentOn: sent,
        dueOn: due,
        note: note.trim() || undefined,
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kaydedilemedi.');
      setBusy(false);
    }
  };

  return (
    <BottomSheet title={`Laboratuvara iş · ${patientName}`} onClose={onClose}>
      <View style={styles.form}>
        <View style={{ gap: Spacing.sm }}>
          <Text style={styles.label}>Laboratuvar</Text>
          {labs === null ? (
            <ActivityIndicator color={Colors.primary} />
          ) : (
            <View style={styles.chips}>
              {labs.map((l) => (
                <Chip
                  key={l.id}
                  label={l.name}
                  selected={labId === l.id}
                  onPress={() => setLabId(labId === l.id ? undefined : l.id)}
                />
              ))}
            </View>
          )}
          {!labId ? (
            <TextField
              label={labs?.length ? 'ya da yeni laboratuvar' : 'Laboratuvar adı'}
              value={labName}
              onChangeText={setLabName}
              placeholder="Ör. Örnek Dental Lab"
              maxLength={80}
            />
          ) : null}
        </View>

        <View style={{ gap: Spacing.sm }}>
          <TextField
            label="Gönderilen iş"
            required
            value={work}
            onChangeText={setWork}
            placeholder="Ör. Zirkonyum kron"
            maxLength={120}
          />
          <View style={styles.chips}>
            {COMMON_WORKS.map((w) => (
              <Chip key={w} label={w} selected={work === w} onPress={() => setWork(w)} />
            ))}
          </View>
        </View>

        <View style={styles.pair}>
          <View style={{ flex: 1 }}>
            <TextField
              label="Diş"
              value={tooth}
              onChangeText={setTooth}
              placeholder="Ör. 36 ya da 14-16"
              maxLength={60}
            />
          </View>
          <View style={{ flex: 1 }}>
            <TextField
              label="Renk"
              value={shade}
              onChangeText={setShade}
              placeholder="Ör. A2"
              maxLength={20}
            />
          </View>
        </View>

        {doctors.length > 0 ? (
          <View style={{ gap: Spacing.sm }}>
            <Text style={styles.label}>Hekim</Text>
            <View style={styles.chips}>
              {doctors.map((d) => (
                <Chip
                  key={d.id}
                  label={d.name}
                  selected={doctorId === d.id}
                  onPress={() => setDoctorId(doctorId === d.id ? undefined : d.id)}
                />
              ))}
            </View>
          </View>
        ) : null}

        <View style={styles.pair}>
          <View style={{ flex: 1 }}>
            <TextField
              label="Gönderim"
              value={sentText}
              onChangeText={setSentText}
              placeholder="GG.AA.YYYY"
              keyboardType="numbers-and-punctuation"
              maxLength={10}
            />
          </View>
          <View style={{ flex: 1 }}>
            <TextField
              label="Beklenen dönüş"
              value={dueText}
              onChangeText={setDueText}
              placeholder="GG.AA.YYYY"
              keyboardType="numbers-and-punctuation"
              maxLength={10}
            />
          </View>
        </View>

        <TextField
          label="Not (isteğe bağlı)"
          value={note}
          onChangeText={setNote}
          placeholder="Ör. Ölçü + kapanış kaydı gönderildi"
          maxLength={500}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button
          label={busy ? 'Kaydediliyor…' : 'İşi kaydet'}
          icon="checkmark"
          onPress={save}
          disabled={busy}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm },
  title: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  meta: { fontSize: 12, color: Colors.textMuted, lineHeight: 17 },
  danger: { color: Colors.danger, fontFamily: Fonts.bodySemi },
  warn: { color: Colors.warning, fontFamily: Fonts.bodyMedium },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  form: { gap: Spacing.lg, paddingBottom: Spacing.md },
  label: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pair: { flexDirection: 'row', gap: Spacing.md },
  error: { fontSize: 13, color: Colors.danger },
  summary: {
    gap: 4,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  event: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: Colors.primary },
  eventText: { fontSize: 13, color: Colors.text, fontFamily: Fonts.bodyMedium },
});
