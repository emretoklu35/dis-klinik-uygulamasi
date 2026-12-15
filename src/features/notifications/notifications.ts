/**
 * Bildirimler: kişiye kendi işiyle ilgili olaylar (hastası geldi, randevusu değişti, görev,
 * çağrı, onam isteği, izin). Veritabanı tetikleyicileri yazar; burada okunur ve okundu sayılır.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import type { Href } from 'expo-router';
import { useCallback, useEffect, type ComponentProps } from 'react';

import { useClinicSession } from '@/features/session/session-context';
import { toAppError } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';

import { useNotificationLive } from './live';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type NotificationKind =
  | 'geldi'
  | 'randevu_yeni'
  | 'randevu_degisti'
  | 'randevu_iptal'
  | 'cagri'
  | 'onam'
  | 'gorev'
  | 'izin_talep'
  | 'izin_yanit';

export type AppNotification = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  patientId?: string;
  appointmentId?: string;
  createdAt: string;
  read: boolean;
};

export const notificationStyle: Record<
  NotificationKind,
  { icon: IconName; tone: 'primary' | 'warning' | 'danger' | 'blue' }
> = {
  geldi: { icon: 'walk-outline', tone: 'primary' },
  randevu_yeni: { icon: 'calendar-outline', tone: 'blue' },
  randevu_degisti: { icon: 'swap-horizontal-outline', tone: 'warning' },
  randevu_iptal: { icon: 'close-circle-outline', tone: 'danger' },
  cagri: { icon: 'megaphone-outline', tone: 'primary' },
  onam: { icon: 'document-text-outline', tone: 'warning' },
  gorev: { icon: 'checkbox-outline', tone: 'blue' },
  izin_talep: { icon: 'airplane-outline', tone: 'warning' },
  izin_yanit: { icon: 'airplane-outline', tone: 'primary' },
};

/** Bildirime dokununca açılacak sayfa */
export function notificationHref(n: AppNotification): Href | null {
  switch (n.kind) {
    case 'geldi':
    case 'cagri':
      return '/';
    case 'randevu_yeni':
    case 'randevu_degisti':
      return n.appointmentId ? { pathname: '/takvim/[id]', params: { id: n.appointmentId } } : null;
    case 'randevu_iptal':
      return n.patientId ? { pathname: '/hastalar/[id]', params: { id: n.patientId } } : null;
    case 'onam':
      return n.patientId
        ? { pathname: '/hastalar/[id]', params: { id: n.patientId, belge: 'tedavi_onam' } }
        : null;
    case 'gorev':
      return '/gorevler';
    case 'izin_talep':
    case 'izin_yanit':
      return '/izinler';
  }
}

const LIMIT = 100;

export function useNotifications() {
  const { member } = useClinicSession();
  const load = useCallback(async (): Promise<AppNotification[]> => {
    const { data, error } = await supabase
      .from('notifications')
      .select('id, kind, title, body, patient_id, appointment_id, created_at, read_at')
      .eq('member_id', member.id)
      .order('created_at', { ascending: false })
      .limit(LIMIT);
    if (error) throw toAppError(error, 'Bildirimler yüklenemedi.');
    return (data ?? []).map((r) => ({
      id: r.id,
      kind: r.kind as NotificationKind,
      title: r.title,
      body: r.body,
      patientId: r.patient_id ?? undefined,
      appointmentId: r.appointment_id ?? undefined,
      createdAt: r.created_at,
      read: !!r.read_at,
    }));
  }, [member.id]);
  const state = useFocusLoad<AppNotification[]>(load, [], 'Bildirimler yüklenemedi.');
  useNotificationLive(state.reload);
  return state;
}

/** Zil rozeti: okunmamış bildirim sayısı (anlık; bağlantı koparsa 2 dk'da bir tazelenir) */
export function useUnreadCount() {
  const { member } = useClinicSession();
  const load = useCallback(async () => {
    const { count, error } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('member_id', member.id)
      .is('read_at', null);
    if (error) return 0;
    return count ?? 0;
  }, [member.id]);
  const state = useFocusLoad<number>(load, 0, 'Bildirimler yüklenemedi.');
  const { reload } = state;
  useNotificationLive(reload);
  useEffect(() => {
    const t = setInterval(reload, 120000);
    return () => clearInterval(t);
  }, [reload]);
  return state;
}

/** ids verilmezse tümü okundu sayılır */
export async function markNotificationsRead(ids?: string[]) {
  const { error } = await supabase.rpc('mark_notifications_read', {
    p_ids: (ids ?? null) as string[],
  });
  if (error) throw toAppError(error, 'Bildirimler güncellenemedi.');
}

/** "8 dk önce", "3 sa önce", "2 gün önce" */
export function timeAgo(iso: string, now = Date.now()) {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (min < 1) return 'şimdi';
  if (min < 60) return `${min} dk önce`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} sa önce`;
  return `${Math.round(h / 24)} gün önce`;
}

// ---------------------------------------------------------------------------------------------
// Bildirim tercihleri: kişi kendisine düşen türleri tek tek kapatabilir
// ---------------------------------------------------------------------------------------------
export const NOTIFICATION_KIND_INFO: Record<NotificationKind, { label: string; hint: string }> = {
  geldi: { label: 'Hastam geldi', hint: 'Resepsiyon hastanızı "geldi" işaretleyince' },
  randevu_yeni: { label: 'Yeni randevu', hint: 'Size randevu eklenince ya da aktarılınca' },
  randevu_degisti: { label: 'Randevu değişti', hint: 'Saat değişince ya da başka hekime geçince' },
  randevu_iptal: { label: 'Randevu iptal', hint: 'Randevunuz iptal edilince' },
  cagri: { label: 'Hasta çağrılıyor', hint: 'Hekim hastayı koltuğa çağırınca' },
  onam: { label: 'Onam isteniyor', hint: 'Hekim imzalı tedavi onamı isteyince' },
  gorev: { label: 'Görev atandı', hint: 'Size görev verilince' },
  izin_talep: { label: 'İzin talebi', hint: 'Ekipten yeni izin talebi gelince' },
  izin_yanit: { label: 'İzin yanıtı', hint: 'İzin talebiniz onaylanınca ya da reddedilince' },
};

/** Kişinin rolüne göre alabileceği bildirim türleri (ekranda yalnızca bunlar gösterilir) */
export function receivableKinds(roles: string[], canManage: boolean): NotificationKind[] {
  const kinds: NotificationKind[] = [];
  if (roles.includes('hekim'))
    kinds.push('geldi', 'randevu_yeni', 'randevu_degisti', 'randevu_iptal');
  if (roles.includes('resepsiyonist') || roles.includes('asistan')) kinds.push('cagri', 'onam');
  kinds.push('gorev');
  if (canManage) kinds.push('izin_talep');
  kinds.push('izin_yanit');
  return kinds;
}

export function useNotificationMutes() {
  const { member } = useClinicSession();
  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('notification_mutes')
      .select('kinds')
      .eq('member_id', member.id)
      .maybeSingle();
    if (error) throw toAppError(error, 'Bildirim tercihleri yüklenemedi.');
    return (data?.kinds ?? []) as NotificationKind[];
  }, [member.id]);
  return useFocusLoad<NotificationKind[]>(load, [], 'Bildirim tercihleri yüklenemedi.');
}

export async function saveNotificationMutes(clinicId: string, kinds: NotificationKind[]) {
  const { error } = await supabase.rpc('set_notification_mutes', {
    p_clinic: clinicId,
    p_kinds: kinds,
  });
  if (error) throw toAppError(error, 'Tercih kaydedilemedi.');
}
