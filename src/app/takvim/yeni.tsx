import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator } from 'react-native';

import { Screen } from '@/components/ui';
import { useHomeBack } from '@/hooks/use-home-back';
import { Colors, Spacing } from '@/constants/theme';
import { AppointmentForm, emptyAppointmentForm } from '@/features/appointments/form';
import { isWorkingDay, nextWorkingDay } from '@/features/appointments/clinic';
import { useNextVisit } from '@/features/appointments/next-visits';
import { appointmentRepository } from '@/features/appointments/repository';
import { usePatient } from '@/features/patients/hooks';
import { fullName } from '@/features/patients/utils';
import { useClinicSession, type ClinicInfo } from '@/features/session/session-context';
import { formatDateInput, parseDateInput, todayKey } from '@/lib/dates';

/** Adresten gelen tarih geçerli, bugün veya sonrası ve çalışma günüyse kullanılır. */
function validDateParam(clinic: ClinicInfo, date?: string) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const key = parseDateInput(formatDateInput(date));
  return key && key >= todayKey() && isWorkingDay(key, clinic) ? key : undefined;
}

export default function NewAppointmentScreen() {
  const { goBack, backOptions } = useHomeBack();
  const router = useRouter();
  const session = useClinicSession();
  const { date, time, doctor, patientId, sonraki } = useLocalSearchParams<{
    date?: string;
    /** Takvimde dokunulan dilim 'SS:DD' */
    time?: string;
    /** Takvimde dokunulan hekim sütunu (hekim üye kimliği) */
    doctor?: string;
    patientId?: string;
    sonraki?: string;
  }>();
  const { data: patient, loading } = usePatient(patientId);
  const { data: next, loading: nextLoading } = useNextVisit(sonraki);

  if ((patientId && loading) || (sonraki && nextLoading)) {
    return (
      <Screen inStack>
        <ActivityIndicator color={Colors.primary} style={{ paddingVertical: Spacing.xxl }} />
      </Screen>
    );
  }

  const dateParam = validDateParam(session.clinic, date);
  const timeParam = dateParam && time && /^\d{2}:\d{2}$/.test(time) ? time : undefined;
  const doctorParam = session.doctors.some((d) => d.id === doctor) ? doctor : undefined;
  // Hekimin istediği sonraki seans: hedef gün (geçmişse bugünden sonraki ilk iş günü), süre, hekim
  const nextDay = next
    ? nextWorkingDay(next.targetDay > todayKey() ? next.targetDay : todayKey(), session.clinic)
    : undefined;
  const initial = emptyAppointmentForm(session, {
    ...(dateParam ? { date: dateParam } : {}),
    ...(timeParam ? { time: timeParam } : {}),
    ...(doctorParam ? { doctorMemberId: doctorParam } : {}),
    ...(next
      ? {
          date: dateParam ?? nextDay,
          durationMin: next.durationMin,
          doctorMemberId: next.doctorId,
          visitType: 'tedavi' as const,
          deskNote: `${next.procedure}${next.note ? ` · ${next.note}` : ''}`,
        }
      : {}),
    patient: patient ? { id: patient.id, name: fullName(patient), phone: patient.phone } : null,
  });

  // Form tam ekran çalışır (altta sabit İptal/Kaydet); Screen sarmalayıcısı kullanılmaz
  return (
    <>
      <Stack.Screen options={{ title: 'Yeni Randevu', ...backOptions }} />
      <AppointmentForm
        // Hasta yüklendiğinde formun başlangıç değerleriyle yeniden kurulması için
        key={`${patient?.id ?? 'bos'}-${next?.id ?? ''}`}
        initial={initial}
        submitLabel="Kaydet"
        onCancel={goBack}
        onSubmit={async (input) => {
          const id = await appointmentRepository.create(
            session.clinic.id,
            input,
            session.can('tedavi.yaz'),
          );
          router.replace({ pathname: '/takvim/[id]', params: { id } });
        }}
      />
    </>
  );
}
