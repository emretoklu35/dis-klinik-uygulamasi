/**
 * Supabase API'si bir istekte en fazla 1.000 satır döndürür (bulutta da varsayılan budur).
 * Kliniğin tamamını kapsayan listelerde (hastalar, raporlar, hatırlatmalar) sonuç bu sınırı
 * aşabilir; aşınca fazlası sessizce kesilir ve toplamlar yanlış çıkar.
 *
 * fetchAll, sorguyu 1.000'lik sayfalarla tekrarlayıp hepsini birleştirir. Sorgunun sırası
 * belirli olmalı (order ya da sıralı dönen bir fonksiyon), yoksa sayfalar kayabilir.
 */
import type { PostgrestError } from '@supabase/supabase-js';

export const PAGE_SIZE = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: PostgrestError | null }>;

/** Aynı anda istenen sayfa sayısı: küçük listede 1 istek, büyükte dörder paralel */
const PARALLEL = 4;

export async function fetchAll<T>(
  page: (from: number, to: number) => Page<T>,
): Promise<{ data: T[]; error: PostgrestError | null }> {
  const first = await page(0, PAGE_SIZE - 1);
  if (first.error) return { data: [], error: first.error };
  const all: T[] = [...(first.data ?? [])];
  if (all.length < PAGE_SIZE) return { data: all, error: null };

  for (let next = 1; ; next += PARALLEL) {
    const pages = await Promise.all(
      Array.from({ length: PARALLEL }, (_, k) =>
        page((next + k) * PAGE_SIZE, (next + k + 1) * PAGE_SIZE - 1),
      ),
    );
    for (const { data, error } of pages) {
      if (error) return { data: all, error };
      const rows = data ?? [];
      all.push(...rows);
      if (rows.length < PAGE_SIZE) return { data: all, error: null };
    }
  }
}
