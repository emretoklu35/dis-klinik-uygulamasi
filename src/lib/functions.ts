import { supabase } from '@/lib/supabase';

/**
 * Sunucu fonksiyonunu çağırır. Hata gövdesindeki Türkçe mesajı ({ error }) kullanıcıya taşır;
 * okunamazsa `fallback` döner.
 */
export async function invokeFunction<T>(
  name: string,
  body: Record<string, unknown>,
  fallback: string,
): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T & { error?: string }>(name, { body });
  if (error) {
    let message = fallback;
    const ctx = (error as { context?: Response }).context;
    try {
      const parsed = ctx ? await ctx.json() : null;
      if (parsed?.error) message = parsed.error;
    } catch {
      // gövde okunamadıysa genel mesaj
    }
    throw new Error(message);
  }
  if (!data) throw new Error(fallback);
  if (data.error) throw new Error(data.error);
  return data;
}
