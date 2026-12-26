export interface AppThemeConfig {
  presetId: string;
  sidebar: string;
  hero: string;
  heroTo: string;
  accent: string;
  cyan: string;
  panel: string;
}

export interface ThemePreset extends AppThemeConfig {
  nameTh: string;
  nameEn: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    presetId: 'indigo-gold',
    nameTh: 'คราม-ทอง (ตามภาพ)',
    nameEn: 'Indigo Gold',
    sidebar: '#332687',
    hero: '#FFA400',
    heroTo: '#FFBD24',
    accent: '#F8566D',
    cyan: '#6FD3EA',
    panel: '#F5F3FF',
  },
  {
    presetId: 'ocean-sky',
    nameTh: 'ฟ้า-มิ้นต์ สดใส',
    nameEn: 'Ocean Sky',
    sidebar: '#2563EB',
    hero: '#38BDF8',
    heroTo: '#60A5FA',
    accent: '#FF8A5B',
    cyan: '#34D399',
    panel: '#F1F6FE',
  },
  {
    presetId: 'emerald-amber',
    nameTh: 'เขียวมรกต-อำพัน',
    nameEn: 'Emerald Gold',
    sidebar: '#0F5C46',
    hero: '#F59E0B',
    heroTo: '#FBBF24',
    accent: '#10B981',
    cyan: '#38BDF8',
    panel: '#EFFAF5',
  },
  {
    presetId: 'berry-violet',
    nameTh: 'ม่วง-ชมพู พาสเทล',
    nameEn: 'Berry Violet',
    sidebar: '#6D28D9',
    hero: '#F43F5E',
    heroTo: '#FB7185',
    accent: '#F97316',
    cyan: '#60A5FA',
    panel: '#F7F2FF',
  },
  {
    presetId: 'midnight-tech',
    nameTh: 'ชาร์โคล-ฟ้าเทค',
    nameEn: 'Midnight Slate',
    sidebar: '#132028',
    hero: '#3B82F6',
    heroTo: '#6366F1',
    accent: '#F97316',
    cyan: '#2DD4BF',
    panel: '#F3F5F8',
  },
  {
    presetId: 'navy-coral',
    nameTh: 'กรมท่า-ส้มคอรัล',
    nameEn: 'Navy Coral',
    sidebar: '#1E3A5F',
    hero: '#FF6B6B',
    heroTo: '#FF8E6E',
    accent: '#FBBF24',
    cyan: '#4ECDC4',
    panel: '#F4F7FC',
  },
];

const THEME_STORAGE_KEY = 'pm_custom_theme_v1';

export function loadSavedTheme(): AppThemeConfig {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppThemeConfig>;
      return {
        ...THEME_PRESETS[0],
        ...parsed,
      };
    }
  } catch {
    // ignore
  }
  return { ...THEME_PRESETS[0] };
}

export function saveAndApplyTheme(theme: AppThemeConfig): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
  } catch {
    // ignore
  }
  applyThemeToDocument(theme);
}

export function applyThemeToDocument(theme: AppThemeConfig): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--theme-sidebar', theme.sidebar);
  root.style.setProperty('--theme-hero', theme.hero);
  root.style.setProperty('--theme-hero-to', theme.heroTo);
  root.style.setProperty('--theme-accent', theme.accent);
  root.style.setProperty('--theme-cyan', theme.cyan);
  root.style.setProperty('--theme-panel', theme.panel);
}
