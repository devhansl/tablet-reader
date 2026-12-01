import { BookMarked, Library, BarChart3, Settings, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Bibliothek', icon: Library },
  { to: '/lesezeichen', label: 'Lesezeichen', icon: BookMarked },
  { to: '/statistik', label: 'Statistik', icon: BarChart3 },
  { to: '/einstellungen', label: 'Einstellungen', icon: Settings },
];
