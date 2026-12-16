export const SUPPORTED_LOCALES = ["en", "hi", "mr", "ta", "te", "bn", "gu", "pa"] as const;

export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export interface LocaleMeta {
  code: AppLocale;
  nativeName: string;
  englishName: string;
  script: string;
  ttsLang: string;
}

export const LOCALE_METADATA: Record<AppLocale, LocaleMeta> = {
  en: {
    code: "en",
    nativeName: "English",
    englishName: "English",
    script: "Latin",
    ttsLang: "en-IN",
  },
  hi: {
    code: "hi",
    nativeName: "हिन्दी",
    englishName: "Hindi",
    script: "Devanagari",
    ttsLang: "hi-IN",
  },
  mr: {
    code: "mr",
    nativeName: "मराठी",
    englishName: "Marathi",
    script: "Devanagari",
    ttsLang: "mr-IN",
  },
  ta: {
    code: "ta",
    nativeName: "தமிழ்",
    englishName: "Tamil",
    script: "Tamil",
    ttsLang: "ta-IN",
  },
  te: {
    code: "te",
    nativeName: "తెలుగు",
    englishName: "Telugu",
    script: "Telugu",
    ttsLang: "te-IN",
  },
  bn: {
    code: "bn",
    nativeName: "বাংলা",
    englishName: "Bengali",
    script: "Bengali",
    ttsLang: "bn-IN",
  },
  gu: {
    code: "gu",
    nativeName: "ગુજરાતી",
    englishName: "Gujarati",
    script: "Gujarati",
    ttsLang: "gu-IN",
  },
  pa: {
    code: "pa",
    nativeName: "ਪੰਜਾਬੀ",
    englishName: "Punjabi",
    script: "Gurmukhi",
    ttsLang: "pa-IN",
  },
};

export const CITY_DEFAULT_LOCALE: Record<string, AppLocale> = {
  IND: "hi",
  BPL: "hi",
  DEL: "hi",
  MUM: "mr",
};

export const DEFAULT_CITY_CODE = (process.env.NEXT_PUBLIC_DEFAULT_CITY || "IND").toUpperCase();
export const DEFAULT_LOCALE: AppLocale = CITY_DEFAULT_LOCALE[DEFAULT_CITY_CODE] || "hi";

export function isSupportedLocale(value: string | undefined | null): value is AppLocale {
  return Boolean(value && (SUPPORTED_LOCALES as readonly string[]).includes(value));
}
