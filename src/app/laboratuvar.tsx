/**
 * Laboratuvar: tüm açık işler (Görevler › Laboratuvar sekmesiyle aynı pano).
 * Gelen kutusundaki gecikme uyarıları buraya açılır.
 */

import { useLocalSearchParams, useRouter } from 'expo-router';

import { CenteredMessage, Screen } from '@/components/ui';
import { LabJobsBoard } from '@/features/lab/lab-board';
import { useClinicSession } from '@/features/session/session-context';

export default function LabScreen() {
  const router = useRouter();
  const { geri } = useLocalSearchParams<{ geri?: string }>();
  const { can } = useClinicSession();

  const back = () => (geri === 'ana' || !router.canGoBack() ? router.navigate('/') : router.back());

  return (
    <Screen title="Laboratuvar" subtitle="Açık işler" onBack={back}>
      {can('lab.takip') ? (
        <LabJobsBoard />
      ) : (
        <CenteredMessage
          icon="lock-closed-outline"
          title="Yetkiniz yok"
          text="Laboratuvar işlerini göremezsiniz."
        />
      )}
    </Screen>
  );
}
