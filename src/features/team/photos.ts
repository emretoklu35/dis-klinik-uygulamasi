/**
 * Profil fotoğrafları: kliniğin üyelerinin fotoğrafları (özel depo, geçici adres).
 * Tek bir paylaşılan önbellek: her ekran ayrı ayrı sormaz; fotoğraf değişince yenilenir.
 */

import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useEffect, useSyncExternalStore } from 'react';

import { useClinicSession } from '@/features/session/session-context';
import { toAppError } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';

const BUCKET = 'profil';
const URL_SECONDS = 60 * 60 * 6;
const REFRESH_MS = 1000 * 60 * 60 * 5;
const SIDE = 512;

let urls: Record<string, string> = {};
let loadedFor: string | null = null;
let loadedAt = 0;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Kliniğin tüm üye fotoğraflarını (yeniden) yükler */
export function refreshMemberPhotos(clinicId: string) {
  loading = (async () => {
    try {
      const { data } = await supabase
        .from('clinic_members')
        .select('id, photo_path')
        .eq('clinic_id', clinicId)
        .not('photo_path', 'is', null);
      const rows = (data ?? []).filter(
        (r): r is { id: string; photo_path: string } => !!r.photo_path,
      );
      const next: Record<string, string> = {};
      if (rows.length) {
        const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(
          rows.map((r) => r.photo_path),
          URL_SECONDS,
        );
        const byPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
        for (const r of rows) {
          const u = byPath.get(r.photo_path);
          if (u) next[r.id] = u;
        }
      }
      urls = next;
      loadedFor = clinicId;
      loadedAt = Date.now();
      emit();
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/** Üyenin fotoğraf adresi (yoksa undefined: baş harfler gösterilir) */
export function useMemberPhoto(memberId?: string) {
  const { clinic } = useClinicSession();
  useEffect(() => {
    const stale = loadedFor !== clinic.id || Date.now() - loadedAt > REFRESH_MS;
    if (stale && !loading) refreshMemberPhotos(clinic.id).catch(() => {});
  }, [clinic.id]);
  return useSyncExternalStore(
    subscribe,
    () => (memberId ? urls[memberId] : undefined),
    () => undefined,
  );
}

function uuid() {
  const h = [...Array(32)].map(() => Math.floor(Math.random() * 16).toString(16));
  return h.join('');
}

/** Seçilen (kare kırpılmış) fotoğrafı küçültüp yükler ve kişinin fotoğrafı yapar */
export async function uploadMyPhoto(clinicId: string, memberId: string, uri: string) {
  const ctx = ImageManipulator.manipulate(uri);
  ctx.resize({ width: SIDE, height: SIDE });
  const rendered = await ctx.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.82 });
  const body = await (await fetch(saved.uri)).arrayBuffer();

  const path = `${clinicId}/${memberId}/${uuid()}.jpg`;
  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (upErr) throw toAppError(upErr, 'Fotoğraf yüklenemedi.');

  const { data: old, error } = await supabase.rpc('set_member_photo', {
    p_member: memberId,
    p_path: path,
  });
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw toAppError(error, 'Fotoğraf kaydedilemedi.');
  }
  if (old) await supabase.storage.from(BUCKET).remove([old]);
  await refreshMemberPhotos(clinicId);
}

/** Fotoğrafı kaldırır (kendi fotoğrafı ya da yönetim başkasınınkini) */
export async function removeMemberPhoto(clinicId: string, memberId: string, own: boolean) {
  const { data: old, error } = await supabase.rpc('set_member_photo', {
    p_member: memberId,
    p_path: null as unknown as string,
  });
  if (error) throw toAppError(error, 'Fotoğraf kaldırılamadı.');
  // Dosyayı yalnızca sahibi silebilir; yönetim kaldırınca kayıttan düşer
  if (old && own) await supabase.storage.from(BUCKET).remove([old]);
  await refreshMemberPhotos(clinicId);
}
