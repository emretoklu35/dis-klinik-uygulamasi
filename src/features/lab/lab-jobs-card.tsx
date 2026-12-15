/**
 * Hasta sayfası › Laboratuvar: hastanın laboratuvar işleri (açıklar üstte), yeni iş ve durum.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Fragment, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Card, Divider } from '@/components/ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';

import { isOpen, useLabJobs, type LabJob } from './lab-jobs';
import { LabJobRow, LabJobSheet, NewLabJobSheet } from './lab-ui';

export function LabJobsCard({
  patientId,
  patientName,
  style,
}: {
  patientId: string;
  patientName: string;
  style?: ViewStyle;
}) {
  const router = useRouter();
  const { data, loading, error, reload } = useLabJobs(patientId);
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<LabJob | null>(null);
  const [showClosed, setShowClosed] = useState(false);

  const open = data.filter(isOpen);
  const closed = data.filter((j) => !isOpen(j));
  const shown = showClosed ? [...open, ...closed] : open;

  return (
    <Card
      title={`Laboratuvar${open.length ? ` · ${open.length}` : ''}`}
      style={style}
      action={
        <Pressable
          onPress={() => setAdding(true)}
          accessibilityRole="button"
          hitSlop={6}
          style={styles.headerBtn}>
          <Ionicons name="add" size={18} color={Colors.primary} />
          <Text style={styles.headerBtnText}>İş gönder</Text>
        </Pressable>
      }>
      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : loading && data.length === 0 ? (
        <ActivityIndicator color={Colors.primary} />
      ) : shown.length === 0 ? (
        <Text style={styles.empty}>
          {closed.length
            ? 'Açık laboratuvar işi yok.'
            : 'Laboratuvara ölçü ya da prova gönderildiğinde buraya kaydedin; dönüş günü geçerse hatırlatılır.'}
        </Text>
      ) : (
        shown.map((j, i) => (
          <Fragment key={j.id}>
            {i > 0 ? <Divider /> : null}
            <LabJobRow job={j} onPress={() => setViewing(j)} />
          </Fragment>
        ))
      )}
      <View style={styles.foot}>
        {closed.length ? (
          <Pressable onPress={() => setShowClosed((v) => !v)} hitSlop={6}>
            <Text style={styles.link}>
              {showClosed ? 'Biten işleri gizle' : `Biten işler · ${closed.length}`}
            </Text>
          </Pressable>
        ) : (
          <View />
        )}
        <Pressable onPress={() => router.push('/laboratuvar')} hitSlop={6}>
          <Text style={styles.link}>Tüm açık işler</Text>
        </Pressable>
      </View>

      {adding ? (
        <NewLabJobSheet
          patientId={patientId}
          patientName={patientName}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            reload();
          }}
        />
      ) : null}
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
    </Card>
  );
}

const styles = StyleSheet.create({
  headerBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headerBtnText: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.primary },
  empty: { fontSize: 14, color: Colors.textSecondary, lineHeight: 20 },
  error: { fontSize: 13, color: Colors.danger },
  foot: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  link: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.primary },
});
