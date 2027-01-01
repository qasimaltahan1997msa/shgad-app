export type ShgadThemeId = 'petrol' | 'dark' | 'emerald' | 'sand' | 'royal';

export interface ShgadThemeMeta {
  id: ShgadThemeId;
  nameAr: string;
  descAr: string;
  swatchPrimary: string;
  swatchAccent: string;
  isPlus?: boolean;
}

export const SHGAD_THEMES: ShgadThemeMeta[] = [
  {
    id: 'petrol',
    nameAr: 'البترولي الملكي',
    descAr: 'الأزرق الكحلي والأخضر البترولي (الافتراضي)',
    swatchPrimary: '#10263B',
    swatchAccent: '#087565',
    isPlus: false,
  },
  {
    id: 'dark',
    nameAr: 'الليلي الفحمي',
    descAr: 'وضع ليلي عميق ومريح للعين (OLED)',
    swatchPrimary: '#0B1520',
    swatchAccent: '#14D4B8',
    isPlus: true,
  },
  {
    id: 'emerald',
    nameAr: 'الزمردي الذهبي',
    descAr: 'زمردي عراقي راقٍ مع لمسات ذهبية',
    swatchPrimary: '#0B3B2E',
    swatchAccent: '#C9972C',
    isPlus: true,
  },
  {
    id: 'sand',
    nameAr: 'الرملي الدافئ',
    descAr: 'كريمي هادئ وبنّي دافئ مريح للقراءة',
    swatchPrimary: '#3B2618',
    swatchAccent: '#B85D3B',
    isPlus: true,
  },
  {
    id: 'royal',
    nameAr: 'الأرجواني العصري',
    descAr: 'نيلي عميق وبنفسجي حديث فخم',
    swatchPrimary: '#1E1B4B',
    swatchAccent: '#7C3AED',
    isPlus: true,
  },
];

export const THEME_STORAGE_KEY = 'shgad_theme_v1';
