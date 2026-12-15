/**
 * Profil fotoğrafını büyük gösterir: ortada fotoğraf, altında ad.
 * Dışına ya da ✕'e dokununca kapanır.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Image, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Fonts, Radius, Spacing } from '@/constants/theme';

export function PhotoViewer({
  uri,
  name,
  onClose,
}: {
  uri: string | null;
  name: string;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const side = Math.min(width - Spacing.xl * 2, height - 220, 520);
  return (
    <Modal visible={!!uri} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        {/* Arka plana dokununca kapanır (düğmeler iç içe olmasın diye ayrı katman) */}
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Fotoğrafı kapat"
        />
        <View style={{ alignItems: 'center', gap: Spacing.md }} pointerEvents="box-none">
          {uri ? (
            <Image
              source={{ uri }}
              accessibilityLabel={`${name} profil fotoğrafı`}
              style={{ width: side, height: side, borderRadius: Radius.lg }}
            />
          ) : null}
          <Text style={styles.name}>{name}</Text>
        </View>
        <Pressable
          onPress={onClose}
          style={styles.close}
          accessibilityRole="button"
          accessibilityLabel="Kapat"
          hitSlop={8}>
          <Ionicons name="close" size={26} color="#FFFFFF" />
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 20, 24, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  close: {
    position: 'absolute',
    top: 56,
    right: Spacing.xl,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  name: { fontSize: 18, fontFamily: Fonts.heading, color: '#FFFFFF' },
});
