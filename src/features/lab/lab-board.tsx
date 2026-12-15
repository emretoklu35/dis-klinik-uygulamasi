/**
 * Açık laboratuvar işleri panosu: gecikenler ve randevusu iş dönmeden önce olanlar üstte;
 * sonra laboratuvarda, provada ve takılmayı bekleyenler. Görevler › Laboratuvar sekmesi ve
 * /laboratuvar ekranı ortak kullanır.
 */

import { Fragment, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Card, Divider } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';

import { appointmentBeforeReturn, isLate, useLabJobs, type LabJob } from './lab-jobs';
import { LabJobRow, LabJobSheet } from './lab-ui';

export function LabJobsBoard() {
  const { data, loading, error, reload } = useLabJobs();
  const [viewing, setViewing] = useState<LabJob | null>(null);

  const attention = data.filter((j) => isLate(j) || appointmentBeforeReturn(j));
  const rest = data.filter((j) => !attention.includes(j));
  const groups: { title: string; jobs: LabJob[] }[] = [
    { title: 'Dikkat', jobs: attention },
    { title: 'Laboratuvarda', jobs: rest.filter((j) => j.status === 'labda') },
    { title: 'Provada', jobs: rest.filter((j) => j.status === 'provada') },
    { title: 'Geldi · takılacak', jobs: rest.filter((j) => j.status === 'hazir') },
  ];

  return (
    <View style={styles.stack}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading && data.length === 0 ? <ActivityIndicator color={Colors.primary} /> : null}
      {!loading && data.length === 0 && !error ? (
        <Card>
          <Text style={styles.empty}>
            Açık laboratuvar işi yok. İşler hastanın sayfasındaki Laboratuvar kartından eklenir.
          </Text>
        </Card>
      ) : null}
      {groups
        .filter((g) => g.jobs.length)
        .map((g) => (
          <Card key={g.title} title={`${g.title} · ${g.jobs.length}`}>
            {g.jobs.map((j, i) => (
              <Fragment key={j.id}>
                {i > 0 ? <Divider /> : null}
                <LabJobRow job={j} showPatient onPress={() => setViewing(j)} />
              </Fragment>
            ))}
          </Card>
        ))}
      {viewing ? (
        <LabJobSheet
          job={viewing}
          onClose={() => setViewing(null)}
          onChanged={() => {
            setViewing(null);
            reload();
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.lg },
  empty: { fontSize: 14, color: Colors.textSecondary, lineHeight: 20 },
  error: { fontSize: 13, color: Colors.danger },
});
