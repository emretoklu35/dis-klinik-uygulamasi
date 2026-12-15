/**
 * Anlık bildirim: giriş yapan kişinin bildirimleri değişince (yeni bildirim, okundu)
 * dinleyen ekranlara haber verir. Tek bir Realtime kanalı paylaşılır; son dinleyici
 * ayrılınca kanal kapanır. Bağlantı koparsa ekranlar odaklanınca yine yenilenir.
 */

import type { RealtimeChannel } from '@supabase/supabase-js';
import { useEffect } from 'react';

import { useClinicSession } from '@/features/session/session-context';
import { supabase } from '@/lib/supabase';

const listeners = new Set<() => void>();
let channel: RealtimeChannel | null = null;
let channelMember: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

/** Art arda gelen değişiklikleri tek yenilemede toplar */
function notifyAll() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    listeners.forEach((l) => l());
  }, 400);
}

function open(memberId: string) {
  if (channel && channelMember === memberId) return;
  close();
  channelMember = memberId;
  channel = supabase
    .channel(`bildirim-${memberId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notifications',
        filter: `member_id=eq.${memberId}`,
      },
      notifyAll,
    )
    .subscribe();
}

function close() {
  if (channel) void supabase.removeChannel(channel);
  channel = null;
  channelMember = null;
}

/** `onChange` sabit olmalı (useCallback ya da useFocusLoad'ın reload'u) */
export function useNotificationLive(onChange: () => void) {
  const { member } = useClinicSession();
  useEffect(() => {
    open(member.id);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
      if (listeners.size === 0) close();
    };
  }, [member.id, onChange]);
}
