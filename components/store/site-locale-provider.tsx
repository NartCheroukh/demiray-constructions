'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { getBuiltinTranslations, type Locale, type TranslationMap } from '@/lib/i18n';

type LocaleContextValue = {
  locale: Locale;
  changeLocale: (locale: Locale) => Promise<void>;
  error: string | null;
};

type TranslationState = { source: string; translated: string };
type AttributeStates = Map<string, TranslationState>;

const LocaleContext = createContext<LocaleContextValue | null>(null);
const translatableAttributes = ['alt', 'aria-label', 'placeholder', 'title'] as const;
const ignoredTextParents = 'script,style,noscript,textarea,input,[contenteditable="true"],[data-no-translate]';

function normalizeText(value: string) {
  return value.trim().replace(/\s+/g, ' ');
}

function preserveWhitespace(source: string, translated: string) {
  const leading = source.match(/^\s*/)?.[0] ?? '';
  const trailing = source.match(/\s*$/)?.[0] ?? '';
  return `${leading}${translated}${trailing}`;
}

function readTranslationMap(value: unknown): TranslationMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Çeviri verisi geçersiz.');
  }
  const entries = Object.entries(value);
  if (entries.some(([source, translated]) => !source || typeof translated !== 'string')) {
    throw new Error('Çeviri verisi geçersiz.');
  }
  return Object.fromEntries(entries) as TranslationMap;
}

export function useSiteLocale() {
  const context = useContext(LocaleContext);
  if (!context) throw new Error('useSiteLocale, SiteLocaleProvider içinde kullanılmalıdır.');
  return context;
}

export default function SiteLocaleProvider({
  children,
  initialLocale,
  initialTranslations,
}: {
  children: React.ReactNode;
  initialLocale: Locale;
  initialTranslations: TranslationMap;
}) {
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const textStates = useRef(new WeakMap<Text, TranslationState>());
  const attributeStates = useRef(new WeakMap<Element, AttributeStates>());
  const localeRef = useRef(initialLocale);
  const [locale, setLocale] = useState(initialLocale);
  const [overrides, setOverrides] = useState(initialTranslations);
  const [error, setError] = useState<string | null>(null);
  localeRef.current = locale;
  const translations = useMemo(
    () => ({ ...getBuiltinTranslations(locale), ...overrides }),
    [locale, overrides],
  );

  const changeLocale = useCallback(async (nextLocale: Locale) => {
    setError(null);
    try {
      let nextTranslations: TranslationMap = {};
      if (nextLocale !== 'tr') {
        const response = await fetch(`/api/translations?locale=${encodeURIComponent(nextLocale)}`, {
          cache: 'no-store',
        });
        if (!response.ok) throw new Error('Çeviriler yüklenemedi. Lütfen tekrar deneyin.');
        nextTranslations = readTranslationMap(await response.json());
      }

      document.cookie = `site-locale=${nextLocale}; path=/; max-age=31536000; samesite=lax`;
      setOverrides(nextTranslations);
      setLocale(nextLocale);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Dil değiştirilemedi.';
      setError(message);
      if (nextLocale !== 'tr') {
        document.cookie = `site-locale=${nextLocale}; path=/; max-age=31536000; samesite=lax`;
        setOverrides({});
        setLocale(nextLocale);
      }
      throw cause;
    }
  }, []);

  useEffect(() => {
    if (initialLocale === 'tr') return;
    let active = true;
    void fetch(`/api/translations?locale=${encodeURIComponent(initialLocale)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Kaydedilmiş çeviriler yüklenemedi.');
        return readTranslationMap(await response.json());
      })
      .then((savedTranslations) => {
        if (active && localeRef.current === initialLocale) setOverrides(savedTranslations);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Kaydedilmiş çeviriler yüklenemedi.');
      });
    return () => { active = false; };
  }, [initialLocale]);

  useEffect(() => {
    const isAdmin = pathname.startsWith('/admin') || pathname === '/admin-login';
    document.documentElement.lang = isAdmin ? 'tr' : locale;
    document.documentElement.dir = !isAdmin && locale === 'ar' ? 'rtl' : 'ltr';
  }, [locale, pathname]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || pathname.startsWith('/admin') || pathname === '/admin-login') return;

    const translateText = (node: Text) => {
      const current = node.nodeValue ?? '';
      if (!current.trim() || node.parentElement?.closest(ignoredTextParents)) return;
      const previous = textStates.current.get(node);
      const source = previous?.translated === current ? previous.source : current;
      const translated = translations[normalizeText(source)];
      const output = translated ? preserveWhitespace(source, translated) : source;
      textStates.current.set(node, { source, translated: output });
      if (output !== current) node.nodeValue = output;
    };

    const translateAttribute = (element: Element, attribute: string) => {
      const current = element.getAttribute(attribute);
      if (!current) return;
      const states = attributeStates.current.get(element) ?? new Map<string, TranslationState>();
      const previous = states.get(attribute);
      const source = previous?.translated === current ? previous.source : current;
      const translated = translations[normalizeText(source)];
      const output = translated ? preserveWhitespace(source, translated) : source;
      states.set(attribute, { source, translated: output });
      attributeStates.current.set(element, states);
      if (output !== current) element.setAttribute(attribute, output);
    };

    const scan = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        translateText(node as Text);
        return;
      }
      if (!(node instanceof Element) || node.matches(ignoredTextParents)) return;
      for (const attribute of translatableAttributes) translateAttribute(node, attribute);
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      let textNode: Node | null;
      while ((textNode = walker.nextNode())) translateText(textNode as Text);
      node.querySelectorAll(translatableAttributes.map((attribute) => `[${attribute}]`).join(',')).forEach((element) => {
        for (const attribute of translatableAttributes) translateAttribute(element, attribute);
      });
    };

    scan(root);
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'characterData' && mutation.target instanceof Text) {
          translateText(mutation.target);
        } else if (mutation.type === 'attributes' && mutation.target instanceof Element && mutation.attributeName) {
          translateAttribute(mutation.target, mutation.attributeName);
        } else {
          mutation.addedNodes.forEach(scan);
        }
      }
    });
    observer.observe(root, {
      attributes: true,
      attributeFilter: [...translatableAttributes],
      characterData: true,
      childList: true,
      subtree: true,
    });
    return () => observer.disconnect();
  }, [locale, pathname, translations]);

  const value = useMemo(() => ({ locale, changeLocale, error }), [locale, changeLocale, error]);

  return (
    <LocaleContext.Provider value={value}>
      <div className="locale-site-root" ref={rootRef}>{children}</div>
    </LocaleContext.Provider>
  );
}
