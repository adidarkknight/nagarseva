import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import en from './messages/en.json';
import hi from './messages/hi.json';
import mr from './messages/mr.json';
import ta from './messages/ta.json';
import te from './messages/te.json';
import bn from './messages/bn.json';
import gu from './messages/gu.json';
import pa from './messages/pa.json';

export type SupportedLang = 'en' | 'hi' | 'mr' | 'ta' | 'te' | 'bn' | 'gu' | 'pa';

export const LANG_OPTIONS: Array<{ code: SupportedLang; label: string; native: string; speech: string }> = [
  { code: 'en', label: 'English', native: 'English', speech: 'en-IN' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी', speech: 'hi-IN' },
  { code: 'mr', label: 'Marathi', native: 'मराठी', speech: 'mr-IN' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்', speech: 'ta-IN' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు', speech: 'te-IN' },
  { code: 'bn', label: 'Bengali', native: 'বাংলা', speech: 'bn-IN' },
  { code: 'gu', label: 'Gujarati', native: 'ગુજરાતી', speech: 'gu-IN' },
  { code: 'pa', label: 'Punjabi', native: 'ਪੰਜਾਬੀ', speech: 'pa-IN' },
];

type Dict = Record<string, string | boolean>;

const DICTS: Record<SupportedLang, Dict> = { en, hi, mr, ta, te, bn, gu, pa };

interface I18nContextValue {
  lang: SupportedLang;
  setLang: (next: SupportedLang) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
  formatNumber: (n: number) => string;
  formatDate: (iso: string) => string;
  speechLocale: string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function readInitialLang(): SupportedLang {
  try {
    const saved = localStorage.getItem('nagarseva_lang');
    if (saved && saved in DICTS) return saved as SupportedLang;
    const match = document.cookie.match(/nagarseva_lang=([a-z]{2})/);
    if (match && match[1] in DICTS) return match[1] as SupportedLang;
  } catch {
    // ignore
  }
  return 'en';
}

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<SupportedLang>(readInitialLang);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: SupportedLang) => {
    setLangState(next);
    try {
      localStorage.setItem('nagarseva_lang', next);
      document.cookie = `nagarseva_lang=${next};path=/;max-age=31536000;SameSite=Lax`;
      const token = localStorage.getItem('nagarseva_token');
      fetch('/api/v1/users/language', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ lang: next }),
      }).catch(() => {});
    } catch {
      // ignore
    }
  }, []);

  const t = useCallback(
    (key: string, params?: Record<string, string | number>): string => {
      const dict = DICTS[lang] || DICTS.en;
      let raw = dict[key];
      if (typeof raw !== 'string') raw = DICTS.en[key];
      let text = typeof raw === 'string' ? raw : key;
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
        }
      }
      return text;
    },
    [lang]
  );

  const formatNumber = useCallback(
    (n: number) => {
      const opt = LANG_OPTIONS.find((l) => l.code === lang);
      return new Intl.NumberFormat(opt?.speech || 'en-IN').format(n);
    },
    [lang]
  );

  const formatDate = useCallback(
    (iso: string) => {
      if (!iso) return '';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return iso;
      const opt = LANG_OPTIONS.find((l) => l.code === lang);
      return new Intl.DateTimeFormat(opt?.speech || 'en-IN', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }).format(d);
    },
    [lang]
  );

  const speechLocale = LANG_OPTIONS.find((l) => l.code === lang)?.speech || 'en-IN';

  return (
    <I18nContext.Provider value={{ lang, setLang, t, formatNumber, formatDate, speechLocale }}>
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
