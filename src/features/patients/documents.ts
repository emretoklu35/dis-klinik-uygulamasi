/**
 * Hasta belgeleri: el yazısı ve ıslak imzalı kâğıt formların fotoğrafı/taraması.
 * Dosyalar değiştirilemez ve silinemez; yönetim gerekçeyle "geçersiz" sayabilir.
 * Anamnez sağlık bilgisi içerir: dosyasını yalnızca sağlık bilgisi yetkisi olanlar açar.
 */

import { useCallback } from 'react';

import { prepareImage } from '@/features/radiographs/radiographs';
import { useClinicSession } from '@/features/session/session-context';
import { toAppError, unwrap } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';

const BUCKET = 'belgeler';
const SIGNED_URL_SECONDS = 300;

export type DocumentKind = 'kvkk' | 'anamnez' | 'tedavi_onam' | 'diger';

export const documentKinds: Record<DocumentKind, { label: string; hint: string; health: boolean }> =
  {
    kvkk: {
      label: 'KVKK onam formu',
      hint: 'Yüklenince hastanın KVKK onamı imzalı sayılır.',
      health: false,
    },
    anamnez: {
      label: 'Anamnez formu',
      hint: 'Yükledikten sonra yanıtları hastanın Sağlık bilgileri kartına işaretleyin; hekim onaylar.',
      health: true,
    },
    tedavi_onam: {
      label: 'Tedavi onam formu',
      hint: 'İmzalı onam; hangi plan işlemleri için olduğunu seçin.',
      health: false,
    },
    diger: { label: 'Diğer belge', hint: 'Sevk yazısı, rapor vb.', health: false },
  };

export const KIND_ORDER: DocumentKind[] = ['kvkk', 'anamnez', 'tedavi_onam', 'diger'];

export type PatientDocument = {
  id: string;
  kind: DocumentKind;
  title?: string;
  note?: string;
  signedOn: string;
  pages: number;
  uploadedAt: string;
  uploadedByName?: string;
  voidedAt?: string;
  voidReason?: string;
  /** Görme yetkisi varsa sayfaların geçici adresleri */
  urls: string[];
  /** Sayfalar ve PDF dosyaları (geçici adresleriyle) */
  files: { url: string; pdf: boolean }[];
  locked: boolean;
};

/** Yüklenecek sayfa: fotoğraf ya da PDF dosyası */
export type NewPage = { uri: string; width?: number; pdf?: boolean; name?: string };

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export const isPdfPath = (path: string) => path.toLowerCase().endsWith('.pdf');

/** RFC 4122 v4 benzeri kimlik (yalnızca dosya yolu ve kayıt kimliği için) */
function uuid() {
  const h = [...Array(32)].map(() => Math.floor(Math.random() * 16).toString(16));
  h[12] = '4';
  h[16] = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  const s = h.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

/** PDF dosyasını okur; boyutu ve gerçekten PDF olduğunu (%PDF imzası) denetler */
async function readPdf(uri: string) {
  const body = await (await fetch(uri)).arrayBuffer();
  if (body.byteLength > MAX_FILE_BYTES) {
    throw toAppError(null, 'PDF çok büyük (en fazla 10 MB).');
  }
  const head = new Uint8Array(body.slice(0, 4));
  if (String.fromCharCode(...head) !== '%PDF') {
    throw toAppError(null, 'Dosya PDF değil ya da bozuk.');
  }
  return body;
}

export const documentsRepository = {
  async list(patientId: string, canSeeHealth: boolean): Promise<PatientDocument[]> {
    const rows = unwrap(
      await supabase
        .from('patient_documents')
        .select(
          'id, kind, title, note, signed_on, paths, uploaded_at, voided_at, void_reason, uploader:clinic_members!patient_documents_clinic_id_uploaded_by_fkey(display_name)',
        )
        .eq('patient_id', patientId)
        .order('uploaded_at', { ascending: false }),
      'Belgeler yüklenemedi.',
    );
    const visiblePaths = rows
      .filter((r) => r.kind !== 'anamnez' || canSeeHealth)
      .flatMap((r) => r.paths);
    let byPath = new Map<string, string>();
    if (visiblePaths.length) {
      const { data, error } = await supabase.storage
        .from(BUCKET)
        .createSignedUrls(visiblePaths, SIGNED_URL_SECONDS);
      if (error) throw toAppError(error, 'Belge görüntüleri açılamadı.');
      byPath = new Map(
        (data ?? []).flatMap((s) =>
          s.signedUrl && s.path ? [[s.path, s.signedUrl] as const] : [],
        ),
      );
    }
    return rows.map((r) => {
      const files = r.paths.flatMap((p) => {
        const url = byPath.get(p);
        return url ? [{ url, pdf: isPdfPath(p) }] : [];
      });
      const urls = files.map((f) => f.url);
      return {
        id: r.id,
        kind: r.kind as DocumentKind,
        title: r.title ?? undefined,
        note: r.note ?? undefined,
        signedOn: r.signed_on,
        pages: r.paths.length,
        uploadedAt: r.uploaded_at,
        uploadedByName: (r.uploader as { display_name: string } | null)?.display_name,
        voidedAt: r.voided_at ?? undefined,
        voidReason: r.void_reason ?? undefined,
        urls,
        files,
        locked: files.length === 0,
      };
    });
  },

  async upload(
    clinicId: string,
    patientId: string,
    input: {
      kind: DocumentKind;
      signedOn: string;
      title?: string;
      note?: string;
      pages: NewPage[];
      /** Tedavi onamı: hangi plan işlemleri için */
      treatmentIds?: string[];
    },
    onProgress?: (done: number, total: number) => void,
  ) {
    if (!input.pages.length) throw toAppError(null, 'En az bir sayfa ekleyin.');
    const id = uuid();
    const paths: string[] = [];
    for (let i = 0; i < input.pages.length; i++) {
      const p = input.pages[i];
      const body = p.pdf ? await readPdf(p.uri) : await prepareImage(p.uri, p.width);
      const path = `${clinicId}/${patientId}/${input.kind}/${id}/${i + 1}.${p.pdf ? 'pdf' : 'jpg'}`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, body, {
        contentType: p.pdf ? 'application/pdf' : 'image/jpeg',
        upsert: false,
      });
      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes('row-level security') || msg.includes('unauthorized')) {
          throw toAppError({ code: '42501' }, 'Belge yüklenemedi.');
        }
        throw toAppError(error, 'Belge yüklenemedi.');
      }
      paths.push(path);
      onProgress?.(i + 1, input.pages.length);
    }
    const { error } = await supabase.rpc('add_patient_document', {
      p_clinic: clinicId,
      p_patient: patientId,
      p_document: id,
      p_kind: input.kind,
      p_signed_on: input.signedOn,
      p_title: (input.title?.trim() || null) as string,
      p_note: (input.note?.trim() || null) as string,
      p_paths: paths,
      p_treatments:
        input.kind === 'tedavi_onam' && input.treatmentIds?.length ? input.treatmentIds : undefined,
    });
    if (error) throw toAppError(error, 'Sayfalar yüklendi ama belge kaydedilemedi.');
  },

  async void(id: string, reason: string) {
    const { error } = await supabase.rpc('void_patient_document', {
      p_document: id,
      p_reason: reason,
    });
    if (error) throw toAppError(error, 'Belge geçersiz sayılamadı.');
  },
};

export function usePatientDocuments(patientId: string) {
  const { can } = useClinicSession();
  const enabled = can('belge.oku');
  const health = can('saglik.detay.oku');
  const load = useCallback(
    () => (enabled ? documentsRepository.list(patientId, health) : Promise.resolve([])),
    [patientId, enabled, health],
  );
  return useFocusLoad<PatientDocument[]>(load, [], 'Belgeler yüklenemedi.');
}
