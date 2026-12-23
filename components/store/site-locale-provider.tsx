'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { getLocaleDirection, type Locale, type TranslationMap } from '@/lib/i18n-core';
import { createTranslationLookup } from '@/lib/translation-lookup';

type LocaleContextValue = {
  locale: Locale;
  activeLocales: Locale[];
  loadingTranslations: boolean;
  changeLocale: (locale: Locale) => Promise<void>;
  mergeTranslations: (locale: Locale, translations: TranslationMap) => void;
  translate: (source: string) => string;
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

function makeTranslator(translations: TranslationMap) {
  const lookup = createTranslationLookup(translations);
  const templates = Object.entries(translations).flatMap(([template, translated]) => {
    const placeholders = [...template.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
    if (!placeholders.length) return [];
    const pattern = template.split(/\{\w+\}/g).map((part, index, parts) => {
      const escaped = part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return index < parts.length - 1 ? `${escaped}(\\d+)` : escaped;
    }).join('');
    return [{ regex: new RegExp(`^${pattern}$`), placeholders, translated }];
  });
  const memo = new Map<string, string>();
  return (source: string) => {
  const existing = memo.get(source);
  if (existing !== undefined) return existing;
  const normalized = normalizeText(source);
  const exact = lookup(source);
  if (exact) {
    const output = preserveWhitespace(source, exact);
    memo.set(source, output);
    return output;
  }

  for (const { regex, placeholders, translated } of templates) {
    const match = normalized.match(regex);
    if (!match) continue;

    const values = new Map<string, string>();
    placeholders.forEach((key, index) => {
      if (key) values.set(key, match[index + 1] ?? '');
    });
    const output = translated.replace(/\{(\w+)\}/g, (token, key: string) => values.get(key) ?? token);
    const result = preserveWhitespace(source, output);
    memo.set(source, result);
    return result;
  }
  memo.set(source, source);
  return source;
  };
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

function sameTranslations(left: TranslationMap, right: TranslationMap) {
  if (left === right) return true;
  const leftKeys = Object.keys(left);
  if (leftKeys.length !== Object.keys(right).length) return false;
  return leftKeys.every((key) => left[key] === right[key]);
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
  activeLocales,
}: {
  children: React.ReactNode;
  initialLocale: Locale;
  initialTranslations: TranslationMap;
  activeLocales: Locale[];
}) {
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const textStates = useRef(new WeakMap<Text, TranslationState>());
  const attributeStates = useRef(new WeakMap<Element, AttributeStates>());
  const localeRef = useRef(initialLocale);
  const changeSequence = useRef(0);
  const localeCache = useRef<Partial<Record<Locale, TranslationMap>>>({ [initialLocale]: initialTranslations });
  const [locale, setLocale] = useState(initialLocale);
  const [overrides, setOverrides] = useState(initialTranslations);
  const [error, setError] = useState<string | null>(null);
  const [loadingTranslations, setLoadingTranslations] = useState(false);
  localeRef.current = locale;
  // The server supplies fully merged (builtin + stored) maps, so the client no
  // longer bundles the per-locale dictionaries.
  const translations = overrides;
  const translate = useMemo(() => makeTranslator(translations), [translations]);

  const requests = useRef(new Map<Locale, Promise<TranslationMap>>());
  const loadedAt = useRef<Partial<Record<Locale, number>>>({});
  const loadLocale = useCallback((target: Locale) => {
    if (target === 'tr') return Promise.resolve({});
    const existing = requests.current.get(target);
    if (existing) return existing;
    const request = fetch(`/api/translations?locale=${encodeURIComponent(target)}`)
      .then(async response => {
        if (!response.ok) throw new Error('Çeviriler yüklenemedi. Lütfen tekrar deneyin.');
        const map = readTranslationMap(await response.json());
        localeCache.current[target] = map;
        loadedAt.current[target] = Date.now();
        return map;
      }).finally(() => requests.current.delete(target));
    requests.current.set(target, request);
    return request;
  }, []);

  // Warm the language maps after the first render, two requests at a time.
  useEffect(() => {
    loadedAt.current[initialLocale] ??= Date.now();
    let stopped = false;
    const queue = activeLocales.filter(code => code !== 'tr' && code !== initialLocale);
    const timer = window.setTimeout(() => {
      async function warm() {
        while (!stopped && queue.length) {
          const code = queue.shift();
          if (code && !localeCache.current[code]) await loadLocale(code).catch(() => {});
        }
      }
      void Promise.all([warm(), warm()]);
    }, 1200);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [activeLocales, initialLocale, loadLocale]);

  const changeLocale = useCallback(async (nextLocale: Locale) => {
    if (!activeLocales.includes(nextLocale)) throw new Error('Bu dil şu anda etkin değil.');
    const sequence = ++changeSequence.current;
    setError(null);
    const cached = nextLocale === 'tr' ? {} : localeCache.current[nextLocale];
    setLoadingTranslations(!cached);
    const apply = (map: TranslationMap) => {
      if (sequence !== changeSequence.current) return;
      localeRef.current = nextLocale;
      document.cookie = `site-locale=${nextLocale}; path=/; max-age=31536000; samesite=lax`;
      setLocale(nextLocale);
      setOverrides(current => sameTranslations(current, map) ? current : map);
    };
    if (cached) apply(cached);
    try {
      if (nextLocale !== 'tr' && (!cached || Date.now() - (loadedAt.current[nextLocale] ?? 0) > 60_000)) {
        const map = await loadLocale(nextLocale);
        apply(map);
      }
    } catch (cause) {
      if (sequence !== changeSequence.current) return;
      if (!cached) {
        setError(cause instanceof Error ? cause.message : 'Dil değiştirilemedi.');
        throw cause;
      }
    } finally {
      if (sequence === changeSequence.current) setLoadingTranslations(false);
    }
  }, [activeLocales, loadLocale]);

  // Refresh published background translations when the customer returns to a
  // tab or navigates, without discarding the currently displayed language.
  useEffect(() => {
    const refresh = () => {
      const target=localeRef.current;
      if(target==='tr' || Date.now()-(loadedAt.current[target]??0)<60_000 || document.visibilityState==='hidden') return;
      void loadLocale(target).then(map=>{
        if(localeRef.current===target) setOverrides(current=>sameTranslations(current,map)?current:map);
      }).catch(()=>{});
    };
    refresh();
    window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
  },[pathname,loadLocale]);

  useEffect(() => {
    const isAdmin = pathname.startsWith('/admin') || pathname === '/admin-login';
    document.documentElement.lang = isAdmin ? 'tr' : locale;
    document.documentElement.dir = isAdmin ? 'ltr' : getLocaleDirection(locale);
  }, [locale, pathname]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || pathname.startsWith('/admin') || pathname === '/admin-login') return;

    const translateText = (node: Text) => {
      const current = node.nodeValue ?? '';
      if (!current.trim() || node.parentElement?.closest(ignoredTextParents)) return;
      const previous = textStates.current.get(node);
      const source = previous?.translated === current ? previous.source : current;
      const output = translate(source);
      textStates.current.set(node, { source, translated: output });
      if (output !== current) node.nodeValue = output;
    };

    const translateAttribute = (element: Element, attribute: string) => {
      if (element.closest('[data-no-translate]')) return;
      const current = element.getAttribute(attribute);
      if (!current) return;
      const states = attributeStates.current.get(element) ?? new Map<string, TranslationState>();
      const previous = states.get(attribute);
      const source = previous?.translated === current ? previous.source : current;
      const output = translate(source);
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
          if (textStates.current.get(mutation.target)?.translated !== mutation.target.nodeValue) translateText(mutation.target);
        } else if (mutation.type === 'attributes' && mutation.target instanceof Element && mutation.attributeName) {
          if (attributeStates.current.get(mutation.target)?.get(mutation.attributeName)?.translated !== mutation.target.getAttribute(mutation.attributeName)) translateAttribute(mutation.target, mutation.attributeName);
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
  }, [locale, pathname, translate]);
  const mergeTranslations = useCallback((targetLocale: Locale, additions: TranslationMap) => {
    if (localeRef.current === targetLocale) {
      setOverrides((current) => {
        if (localeRef.current !== targetLocale) return current;
        // Skip no-op merges so repeat loader responses do not trigger DOM re-scans.
        if (Object.entries(additions).every(([source, value]) => current[source] === value)) return current;
        const merged = { ...current, ...additions };
        localeCache.current[targetLocale] = merged;
        return merged;
      });
    }
  }, []);
  const value = useMemo(
    () => ({ locale, activeLocales, loadingTranslations, changeLocale, mergeTranslations, translate, error }),
    [locale, activeLocales, loadingTranslations, changeLocale, mergeTranslations, translate, error],
  );

  return (
    <LocaleContext.Provider value={value}>
      <div className="locale-site-root" ref={rootRef}>{children}</div>
    </LocaleContext.Provider>
  );
}
