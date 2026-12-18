import Ionicons from '@expo/vector-icons/Ionicons';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DentumiLogo } from '@/components/brand';
import { CommandPalette, useCommandPaletteShortcut } from '@/components/command-palette';
import { NAV_GROUPS, NavItems } from '@/constants/navigation';
import { Colors, Fonts, Radius, SidebarWidth, Spacing } from '@/constants/theme';
import { roleLabels, useClinicSession } from '@/features/session/session-context';
import { isLocalBackend } from '@/lib/supabase';

const initials = (name: string) =>
  name
    .replace(/^Dr\.?\s*/i, '')
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toLocaleUpperCase('tr');

/** Geniş web ekranları için sol menü: gruplu, yetkiye göre, ⌘K aramalı. */
export function Sidebar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const { clinic, member, roles, chairs, can } = useClinicSession();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  useCommandPaletteShortcut(openPalette);

  const home = state.routes.find((r) => r.name === 'index');
  const onHome = home !== undefined && state.routes[state.index]?.key === home.key;

  const visible = NavItems.filter((n) => !n.anyOf || n.anyOf.some((p) => can(p)));

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Dentumi · Ana Sayfa'ya git"
        onPress={() => {
          if (home && !onHome) navigateToTab(home.key);
        }}
        style={({ pressed }) => [styles.brand, pressed && !onHome && { opacity: 0.7 }]}>
        <DentumiLogo width={136} />
      </Pressable>

      <View style={styles.clinic}>
        <View style={styles.clinicMark}>
          <Text style={styles.clinicMarkText}>{initials(clinic.name)}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.clinicName} numberOfLines={1}>
            {clinic.name}
          </Text>
          <Text style={styles.clinicSub}>{chairs.length} koltuk</Text>
        </View>
      </View>

      <Pressable
        onPress={openPalette}
        accessibilityRole="search"
        accessibilityLabel="Hasta ara ya da komut çalıştır"
        style={({ hovered }) => [styles.search, hovered && { borderColor: Colors.primary }]}>
        <Ionicons name="search" size={16} color={Colors.textSecondary} />
        <Text style={styles.searchText}>Hasta ara…</Text>
        <Text style={styles.kbd}>⌘K</Text>
      </Pressable>

      <View style={styles.nav}>
        {NAV_GROUPS.map((group) => {
          const items = visible.filter((n) => n.group === group);
          if (items.length === 0) return null;
          return (
            <View key={group} style={styles.group}>
              <Text style={styles.groupTitle}>{group}</Text>
              {items.map((item) => {
                const route = state.routes.find((r) => r.name === item.name);
                if (!route) return null;
                const focused = state.routes[state.index]?.key === route.key;
                return (
                  <Pressable
                    key={route.key}
                    accessibilityRole="link"
                    accessibilityState={{ selected: focused }}
                    onPress={() => {
                      // Açık sekmeye tıklanınca iç yığın (ör. hasta kartı) en başa döner.
                      const event = emitter.emit({
                        type: 'tabPress',
                        target: route.key,
                        canPreventDefault: true,
                      });
                      if (!focused && !event.defaultPrevented) navigateToTab(route.key);
                    }}
                    style={({ pressed, hovered }) => [
                      styles.item,
                      focused && styles.itemActive,
                      !focused && (pressed || hovered) && styles.itemHover,
                    ]}>
                    <Ionicons
                      name={focused ? item.activeIcon : item.icon}
                      size={19}
                      color={focused ? Colors.primary : Colors.textSecondary}
                    />
                    <Text style={[styles.itemLabel, focused && styles.itemLabelActive]}>
                      {item.title}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          );
        })}
      </View>

      <View style={styles.user}>
        <View style={styles.userMark}>
          <Text style={styles.userMarkText}>{initials(member.name)}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.userName} numberOfLines={1}>
            {member.name}
          </Text>
          <Text style={styles.userRole} numberOfLines={1}>
            {roles.map((r) => roleLabels[r]).join(', ')}
          </Text>
        </View>
      </View>
      <Text style={styles.footer}>{isLocalBackend ? 'Demo sürüm · v2.0' : 'v2.0'}</Text>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: SidebarWidth,
    height: '100%',
    backgroundColor: Colors.surface,
    borderRightWidth: 1,
    borderRightColor: Colors.border,
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.md,
    gap: Spacing.md,
  },
  brand: { alignItems: 'flex-start', paddingHorizontal: Spacing.sm, paddingVertical: 4 },
  clinic: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
  },
  clinicMark: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: Colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clinicMarkText: { fontSize: 11, fontFamily: Fonts.heading, color: Colors.mint },
  clinicName: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.text },
  clinicSub: { fontSize: 12, color: Colors.textSecondary },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    backgroundColor: '#F7F9F8',
  },
  searchText: { flex: 1, fontSize: 14, color: Colors.textSecondary },
  kbd: {
    fontSize: 11,
    fontFamily: Fonts.bodySemi,
    color: Colors.textSecondary,
    borderWidth: 1,
    borderBottomWidth: 2,
    borderColor: '#DCE3E0',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 1,
    backgroundColor: Colors.background,
  },
  nav: { flex: 1, gap: Spacing.md, marginTop: 4 },
  group: { gap: 1 },
  groupTitle: {
    fontSize: 11,
    fontFamily: Fonts.bodySemi,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: Colors.textSecondary,
    paddingHorizontal: 10,
    paddingBottom: 6,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    height: 40,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  itemActive: { backgroundColor: Colors.primarySoft },
  itemHover: { backgroundColor: Colors.background },
  itemLabel: { fontSize: 14, fontFamily: Fonts.bodyMedium, color: '#3B4954' },
  itemLabelActive: { color: Colors.primaryDeep, fontFamily: Fonts.bodySemi },
  user: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: Radius.md,
    backgroundColor: Colors.background,
  },
  userMark: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userMarkText: { fontSize: 12, fontFamily: Fonts.heading, color: Colors.primaryDeep },
  userName: { fontSize: 13, fontFamily: Fonts.bodySemi, color: Colors.text },
  userRole: { fontSize: 12, color: Colors.textSecondary },
  footer: { fontSize: 11, color: Colors.textSecondary, paddingHorizontal: 10 },
});
