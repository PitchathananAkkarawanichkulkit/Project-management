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
    presetId: 'executive-navy',
    nameTh: 'กรมท่าทางการ (แนะนำ)',
    nameEn: 'Executive Navy',
    sidebar: '#0F172A',
    hero: '#1E3A5F',
    heroTo: '#0F2744',
    accent: '#1D4ED8',
    cyan: '#0F766E',
    panel: '#F8FAFC',
  },
  {
    presetId: 'corporate-slate',
    nameTh: 'สเลตชาร์โคล (องค์กร)',
    nameEn: 'Corporate Slate',
    sidebar: '#1E293B',
    hero: '#334155',
    heroTo: '#1E293B',
    accent: '#2563EB',
    cyan: '#0D9488',
    panel: '#F8FAFC',
  },
  {
    presetId: 'royal-sapphire',
    nameTh: 'น้ำเงินแซฟไฟร์',
    nameEn: 'Royal Sapphire',
    sidebar: '#172554',
    hero: '#1E3A8A',
    heroTo: '#172554',
    accent: '#0284C7',
    cyan: '#059669',
    panel: '#F8FAFC',
  },
  {
    presetId: 'forest-executive',
    nameTh: 'เขียวเข้มองค์กร',
    nameEn: 'Executive Forest',
    sidebar: '#064E3B',
    hero: '#0F5132',
    heroTo: '#064E3B',
    accent: '#047857',
    cyan: '#0284C7',
    panel: '#F7FAF9',
  },
  {
    presetId: 'burgundy-classic',
    nameTh: 'เบอร์กันดีคลาสสิก',
    nameEn: 'Classic Burgundy',
    sidebar: '#3B1219',
    hero: '#5C1B27',
    heroTo: '#3B1219',
    accent: '#9F1239',
    cyan: '#B45309',
    panel: '#FAF8F8',
  },
  {
    presetId: 'obsidian-gold',
    nameTh: 'ออบซิเดียน-ทองเรียบ',
    nameEn: 'Obsidian Gold',
    sidebar: '#18181B',
    hero: '#27272A',
    heroTo: '#18181B',
    accent: '#B45309',
    cyan: '#0F766E',
    panel: '#FAFAFA',
  },
];

const THEME_STORAGE_KEY = 'pm_custom_theme_v2';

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
