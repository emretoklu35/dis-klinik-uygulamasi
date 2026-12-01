import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';

import type { Permission } from '@/features/session/session-context';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type NavGroup = 'Klinik' | 'Büyüme' | 'Finans' | 'Operasyon';

export type NavItem = {
  /** `src/app` içindeki dosya adı */
  name: string;
  title: string;
  icon: IconName;
  activeIcon: IconName;
  /** Sol menüdeki grup başlığı */
  group: NavGroup;
  /** Telefondaki alt çubukta görünür mü (en fazla 6 öğe) */
  mobile: boolean;
  /** Bu yetkilerden biri yoksa menüde gösterilmez */
  anyOf?: Permission[];
};

/** Sekmelerin tek kaynağı: hem alt sekmeler hem sol menü buradan beslenir. */
export const NavItems: NavItem[] = [
  {
    name: 'index',
    title: 'Ana Sayfa',
    icon: 'home-outline',
    activeIcon: 'home',
    group: 'Klinik',
    mobile: true,
  },
  {
    name: 'takvim',
    title: 'Takvim',
    icon: 'calendar-outline',
    activeIcon: 'calendar',
    group: 'Klinik',
    mobile: true,
  },
  {
    name: 'hastalar',
    title: 'Hastalar',
    icon: 'people-outline',
    activeIcon: 'people',
    group: 'Klinik',
    mobile: true,
  },
  {
    name: 'iletisim',
    title: 'İletişim',
    icon: 'chatbubbles-outline',
    activeIcon: 'chatbubbles',
    group: 'Büyüme',
    mobile: false,
    anyOf: ['iletisim.yonet'],
  },
  {
    name: 'kasa',
    title: 'Kasa',
    icon: 'wallet-outline',
    activeIcon: 'wallet',
    group: 'Finans',
    mobile: false,
    anyOf: ['odeme.oku'],
  },
  {
    name: 'raporlar',
    title: 'Raporlar',
    icon: 'bar-chart-outline',
    activeIcon: 'bar-chart',
    group: 'Finans',
    mobile: false,
    anyOf: ['rapor.oku', 'rapor.kendi', 'odeme.oku'],
  },
  {
    name: 'gorevler',
    title: 'Görevler',
    icon: 'checkbox-outline',
    activeIcon: 'checkbox',
    group: 'Operasyon',
    mobile: true,
  },
  {
    name: 'stok',
    title: 'Stok',
    icon: 'cube-outline',
    activeIcon: 'cube',
    group: 'Operasyon',
    mobile: true,
  },
  {
    name: 'ayarlar',
    title: 'Ayarlar',
    icon: 'settings-outline',
    activeIcon: 'settings',
    group: 'Operasyon',
    mobile: true,
  },
];

export const NAV_GROUPS: NavGroup[] = ['Klinik', 'Büyüme', 'Finans', 'Operasyon'];
