/**
 * Komut paleti (⌘K / Ctrl+K): hasta arama ve sık işlemler tek kutudan.
 * Yalnızca webde klavye kısayolu dinlenir; menüdeki arama kutusu da açar.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import { useClinicSession, type Permission } from '@/features/session/session-context';
import { supabase } from '@/lib/supabase';

type IconName = ComponentProps<typeof Ionicons>['name'];

type Hit = { id: string; name: string; phone: string; allergy: boolean };
type Action = { label: string; icon: IconName; href: Href; perm?: Permission; hint?: string };

const ACTIONS: Action[] = [
  { label: 'Yeni randevu', icon: 'calendar-outline', href: '/takvim/yeni', perm: 'randevu.yaz' },
  {
    label: 'Yeni hasta',
    icon: 'person-add-outline',
    href: '/hastalar/yeni',
    perm: 'hasta.temel.yaz',
  },
  { label: 'Kasa ve gün sonu', icon: 'wallet-outline', href: '/kasa', perm: 'odeme.oku' },
  {
    label: 'Kontrol çağrısı gönder',
    icon: 'chatbubbles-outline',
    href: '/iletisim',
    perm: 'iletisim.yonet',
  },
  { label: 'Takvim', icon: 'today-outline', href: '/takvim' },
  { label: 'Raporlar', icon: 'bar-chart-outline', href: '/raporlar' },
];

/** Basit Türkçe duyarlı karşılaştırma için küçük harf */
const lower = (s: string) => s.toLocaleLowerCase('tr');

export function useCommandPaletteShortcut(onOpen: () => void) {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && lower(e.key) === 'k') {
        e.preventDefault();
        onOpen();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onOpen]);
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      {/* İçerik yalnızca açıkken bağlanır; her açılışta arama sıfırdan başlar */}
      {open ? <PaletteBody onClose={onClose} /> : null}
    </Modal>
  );
}

function PaletteBody({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { clinic, can } = useClinicSession();
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [active, setActive] = useState(0);

  const actions = useMemo(() => {
    const q = lower(query.trim());
    return ACTIONS.filter((a) => (!a.perm || can(a.perm)) && (!q || lower(a.label).includes(q)));
    // can() her çizimde yeni; yetkiler oturum boyunca değişmez
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const searchable = query.trim().length >= 2 && can('hasta.temel.oku');
  const shownHits = searchable ? hits : [];

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || !can('hasta.temel.oku')) return;
    let live = true;
    const pattern = `%${q.replace(/[%,]/g, '')}%`;
    const t = setTimeout(async () => {
      const { data } = await supabase
        .from('patients')
        .select('id, first_name, last_name, phone, has_allergy_alert')
        .eq('clinic_id', clinic.id)
        .is('archived_at', null)
        .or(`first_name.ilike.${pattern},last_name.ilike.${pattern},phone.ilike.${pattern}`)
        .limit(6);
      if (!live) return;
      setHits(
        (data ?? []).map((p) => ({
          id: p.id,
          name: `${p.first_name} ${p.last_name}`,
          phone: p.phone,
          allergy: p.has_allergy_alert,
        })),
      );
      setActive(0);
    }, 180);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, clinic.id]);

  const items: { key: string; go: () => void }[] = [
    ...shownHits.map((h) => ({
      key: `p-${h.id}`,
      go: () => router.push({ pathname: '/hastalar/[id]', params: { id: h.id } }),
    })),
    ...actions.map((a) => ({ key: `a-${a.label}`, go: () => router.push(a.href) })),
  ];

  const run = (i: number) => {
    const item = items[i];
    if (!item) return;
    onClose();
    item.go();
  };

  return (
    <>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Kapat" />
      <View style={styles.panel} accessibilityRole="search">
        <View style={styles.inputRow}>
          <Ionicons name="search" size={20} color={Colors.primary} />
          <TextInput
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder="Hasta adı, telefon ya da işlem"
            placeholderTextColor={Colors.textMuted}
            style={styles.input}
            accessibilityLabel="Komut ya da hasta ara"
            onKeyPress={(e) => {
              const key = (e.nativeEvent as { key: string }).key;
              if (key === 'ArrowDown') setActive((a) => Math.min(a + 1, items.length - 1));
              else if (key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
              else if (key === 'Escape') onClose();
            }}
            onSubmitEditing={() => run(active)}
            returnKeyType="go"
          />
          <Text style={styles.kbd}>Esc</Text>
        </View>

        <View style={styles.list}>
          {shownHits.length > 0 ? <Text style={styles.section}>Hastalar</Text> : null}
          {shownHits.map((h, i) => (
            <Pressable
              key={h.id}
              onPress={() => run(i)}
              onHoverIn={() => setActive(i)}
              style={[styles.item, active === i && styles.itemActive]}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {h.name
                    .split(' ')
                    .map((w) => w[0])
                    .slice(0, 2)
                    .join('')}
                </Text>
              </View>
              <Text style={styles.itemText} numberOfLines={1}>
                {h.name} <Text style={styles.muted}>· {h.phone}</Text>
              </Text>
              {h.allergy ? <Text style={styles.alert}>Alerji</Text> : null}
            </Pressable>
          ))}
          {searchable && shownHits.length === 0 ? (
            <Text style={styles.empty}>Bu aramayla hasta bulunamadı.</Text>
          ) : null}

          {actions.length > 0 ? <Text style={styles.section}>İşlemler</Text> : null}
          {actions.map((a, j) => {
            const i = shownHits.length + j;
            return (
              <Pressable
                key={a.label}
                onPress={() => run(i)}
                onHoverIn={() => setActive(i)}
                style={[styles.item, active === i && styles.itemActive]}>
                <Ionicons name={a.icon} size={18} color={Colors.textSecondary} />
                <Text style={styles.itemText}>{a.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.footer}>↑↓ seç · Enter aç · ⌘K her yerden açar</Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(11,23,34,0.38)' },
  panel: {
    position: 'absolute',
    top: 96,
    alignSelf: 'center',
    width: 620,
    maxWidth: '92%',
    backgroundColor: Colors.surface,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#0B1722',
    shadowOpacity: 0.3,
    shadowRadius: 40,
    shadowOffset: { width: 0, height: 20 },
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    height: 58,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  input: {
    flex: 1,
    fontSize: 17,
    fontFamily: Fonts.body,
    color: Colors.text,
    outlineStyle: 'none',
  } as never,
  kbd: {
    fontSize: 11,
    fontFamily: Fonts.bodySemi,
    color: Colors.textSecondary,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  list: { padding: Spacing.sm, gap: 2 },
  section: {
    fontSize: 11,
    fontFamily: Fonts.bodyBold,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: Colors.textSecondary,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    paddingBottom: 4,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 44,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
  },
  itemActive: { backgroundColor: Colors.primarySoft },
  itemText: { flex: 1, fontSize: 14, fontFamily: Fonts.bodyMedium, color: Colors.text },
  muted: { color: Colors.textSecondary, fontFamily: Fonts.body },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 11, fontFamily: Fonts.heading, color: Colors.text },
  alert: {
    fontSize: 11,
    fontFamily: Fonts.bodySemi,
    color: Colors.danger,
    backgroundColor: Colors.dangerSoft,
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  empty: {
    fontSize: 13,
    color: Colors.textSecondary,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
  },
  footer: {
    fontSize: 12,
    color: Colors.textSecondary,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
});
