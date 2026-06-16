import { tr } from './tr';
import { en } from './en';

const translations: Record<string, Record<string, string>> = { tr, en };

let currentLocale = 'en';

export function setLocale(locale: 'auto' | 'tr' | 'en'): void {
  if (locale === 'auto') {
    const w = window as unknown as { moment?: { locale: () => string } };
    const loc = w.moment?.locale() ?? 'en';
    currentLocale = loc.startsWith('tr') ? 'tr' : 'en';
  } else {
    currentLocale = locale;
  }
}

export function t(key: string, vars?: Record<string, string | number>): string {
  let text = translations[currentLocale]?.[key] ?? translations['en']?.[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replace(`{${k}}`, String(v));
    }
  }
  return text;
}
