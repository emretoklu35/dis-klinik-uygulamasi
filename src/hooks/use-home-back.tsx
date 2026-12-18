/**
 * Ana Sayfa → Hızlı İşlemler'den bir sekmenin iç sayfası (ör. Yeni Randevu) açıldığında
 * geri düğmesi o sekmenin listesine (Takvim) değil, Ana Sayfa'ya dönsün.
 * Hızlı İşlemler bağlantıya `geri=ana` ekler; sayfa bu kancayı kullanır.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { BackHandler, Pressable } from 'react-native';

import { Colors } from '@/constants/theme';
import { useIsWideLayout } from '@/hooks/use-is-wide-layout';

/** Hızlı İşlemler bağlantısına eklenen işaret */
export const FROM_HOME = { geri: 'ana' } as const;
/** Ayarlar'dan sekme dışı bir ekrana (İzinler) gidilirken eklenen işaret */
export const FROM_SETTINGS = { geri: 'ayarlar' } as const;

export function useHomeBack() {
  const router = useRouter();
  const { geri } = useLocalSearchParams<{ geri?: string }>();
  const fromHome = geri === 'ana';

  const goBack = useCallback(() => {
    if (!fromHome) {
      router.back();
      return;
    }
    // Sekmenin yığını boşaltılır (sonra sekmeye girince liste açılsın), ardından Ana Sayfa
    if (router.canDismiss()) router.dismissAll();
    router.navigate('/');
  }, [fromHome, router]);

  // Android donanım geri tuşu da Ana Sayfa'ya dönsün
  useFocusEffect(
    useCallback(() => {
      if (!fromHome) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        goBack();
        return true;
      });
      return () => sub.remove();
    }, [fromHome, goBack]),
  );

  /** Stack.Screen seçenekleri: başlıktaki geri oku ve kaydırarak geri (iOS) */
  const backOptions = fromHome
    ? {
        gestureEnabled: false,
        headerBackVisible: false,
        headerLeft: () => (
          <Pressable
            onPress={goBack}
            accessibilityRole="button"
            accessibilityLabel="Ana Sayfa'ya dön"
            hitSlop={12}
            style={({ pressed }) => [{ paddingRight: 8 }, pressed && { opacity: 0.6 }]}>
            <Ionicons name="chevron-back" size={26} color={Colors.primary} />
          </Pressable>
        ),
      }
    : {};

  return { fromHome, goBack, backOptions };
}

/**
 * Sekmenin ana ekranı için başlıktaki geri oku. Ana Sayfa → Hızlı İşlemler'den açıldıysa
 * her rolde ve her ekran genişliğinde görünür.
 * `always`: alt menüde olmayan sekmeler (İzinler, Kasa, Raporlar) — telefonda başka çıkış
 * yolu olmadığı için ok her zaman görünür (geniş ekranda sol menü var).
 */
export function useTabRootBack(always = false) {
  const router = useRouter();
  const isWide = useIsWideLayout();
  const { geri } = useLocalSearchParams<{ geri?: string }>();
  // Ayarlar'dan açıldıysa (ör. İzinler) ok her genişlikte görünür ve Ayarlar'a döner
  if (geri === 'ayarlar') {
    return () => {
      router.setParams({ geri: undefined });
      router.navigate('/ayarlar');
    };
  }
  if (geri !== 'ana' && (isWide || !always)) return undefined;
  return () => {
    // İşaret silinir; sekmeye alt menüden yeniden girilince ok görünmesin
    if (geri) router.setParams({ geri: undefined });
    router.navigate('/');
  };
}
