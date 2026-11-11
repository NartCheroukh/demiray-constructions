import { createHash } from 'node:crypto';
import { isLocale } from './i18n';

function getDeepLTargetCode(locale: string) {
  if (!isLocale(locale) || locale === 'tr') return undefined;
  return locale === 'en' ? 'EN-US' : locale.toUpperCase();
}

export function hashTranslationSource(source: string) {
  return createHash('sha256').update(source).digest('hex');
}

export function countTranslationCharacters(source: string) {
  return Array.from(source).length;
}

function getDeepLConfiguration() {
  const apiKey = process.env.DEEPL_API_KEY;
  if (!apiKey) throw new Error('DeepL API anahtarı sunucu ortamında yapılandırılmamış.');

  const baseUrl = process.env.DEEPL_API_URL || 'https://api-free.deepl.com/v2';
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error('DEEPL_API_URL geçerli bir URL değil.');
  }
  if (
    url.protocol !== 'https:' ||
    !['api-free.deepl.com', 'api.deepl.com'].includes(url.hostname) ||
    url.pathname.replace(/\/+$/, '') !== '/v2'
  ) {
    throw new Error('DEEPL_API_URL yalnızca DeepL’in resmi /v2 API adresi olabilir.');
  }

  return { apiKey, baseUrl: url.toString().replace(/\/+$/, '') };
}

async function requestDeepL(path: string, init?: RequestInit, version: 'v2' | 'v3' = 'v2') {
  const { apiKey, baseUrl } = getDeepLConfiguration();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(`${baseUrl.replace(/\/v2$/, `/${version}`)}${path}`, {
      ...init,
      headers: {
        Authorization: `DeepL-Auth-Key ${apiKey}`,
        ...init?.headers,
      },
      signal: controller.signal,
      cache: 'no-store',
    });
    const traceId = response.headers.get('x-trace-id');
    const body = await response.json().catch(() => null) as { message?: unknown } | null;
    if (!response.ok) {
      const message = typeof body?.message === 'string' ? body.message : `DeepL API isteği başarısız oldu (${response.status}).`;
      const error = new Error(message) as Error & { statusCode?: number; traceId?: string };
      error.statusCode = response.status;
      error.traceId = traceId ?? undefined;
      throw error;
    }
    return { response, body, traceId };
  } finally {
    clearTimeout(timeout);
  }
}

type DeepLLanguage = { lang: string; usable_as_target: boolean; features?: { glossary?: unknown } };
let supportedTargetsCache: { expiresAt: number; codes: Set<string> } | null = null;
let glossaryTargets = new Set<string>();
let supportedTargetsRequest: Promise<Set<string>> | null = null;

async function getSupportedTargets() {
  if (supportedTargetsCache && supportedTargetsCache.expiresAt > Date.now()) {
    return supportedTargetsCache.codes;
  }
  if (!supportedTargetsRequest) {
    supportedTargetsRequest = (async () => {
      const { body } = await requestDeepL('/languages?resource=translate_text', undefined, 'v3');
      if (!Array.isArray(body) || body.some((language) => typeof language?.lang !== 'string' || typeof language?.usable_as_target !== 'boolean')) {
        throw new Error('DeepL hedef dil listesi beklenen biçimde değil.');
      }
      const codes = new Set(
        (body as DeepLLanguage[])
          .filter((language) => language.usable_as_target)
          .map((language) => language.lang.toUpperCase()),
      );
      glossaryTargets = new Set((body as DeepLLanguage[])
        .filter((language) => language.features?.glossary)
        .map((language) => language.lang.toUpperCase()));
      supportedTargetsCache = { codes, expiresAt: Date.now() + 10 * 60 * 1000 };
      return codes;
    })();
  }
  try {
    return await supportedTargetsRequest;
  } finally {
    supportedTargetsRequest = null;
  }
}

export async function isDeepLTargetSupported(locale: string) {
  const targetCode = getDeepLTargetCode(locale);
  return Boolean(targetCode && (await getSupportedTargets()).has(targetCode));
}

function escapeXml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function protectTerms(source: string, terms: string[]) {
  const uniqueTerms = Array.from(new Set([
    ...terms.filter((term) => term.trim().length > 1),
    ...source.match(/(?:https?:\/\/|www\.)[^\s<]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|(?<!\w)(?=[A-Za-z0-9._/-]*\d)[A-Za-z0-9][A-Za-z0-9._/-]*(?!\w)/g) ?? [],
    ...source.match(/(?<!\w)\d+(?:[.,]\d+)?\s?(?:mm|cm|m|km|mg|g|kg|ml|l|°C|V|A|W|kW|MPa|bar|%)(?!\w)/gi) ?? [],
    ...source.match(/(?<!\w)\d+(?:[.,]\d+)?\s?(?:₺|€|\$|£|USD|EUR|TRY|GBP)(?!\w)/gi) ?? [],
  ])).sort((left, right) => right.length - left.length);
  const matches = uniqueTerms
    .flatMap((term) => {
      const occurrences: { term: string; index: number }[] = [];
      let index = source.indexOf(term);
      while (index >= 0) {
        occurrences.push({ term, index });
        index = source.indexOf(term, index + term.length);
      }
      return occurrences;
    })
    .sort((left, right) => left.index - right.index || right.term.length - left.term.length);
  const selected: typeof matches = [];
  let end = -1;
  for (const match of matches) {
    if (match.index >= end) {
      selected.push(match);
      end = match.index + match.term.length;
    }
  }

  let text = '';
  let cursor = 0;
  const replacements = new Map<number, string>();
  selected.forEach(({ index, term }, position) => {
    text += escapeXml(source.slice(cursor, index)) + `<x id="${position}">${escapeXml(term)}</x>`;
    replacements.set(position, term);
    cursor = index + term.length;
  });
  text += escapeXml(source.slice(cursor));
  return { text, replacements };
}

export function getDeepLRequestCharacters(source: string, preserve: string[] = []) {
  return countTranslationCharacters(protectTerms(source, preserve).text);
}

type BatchEntry = {
  text: string;
  resolve: (value: { text: unknown; traceId: string | null }) => void;
  reject: (error: unknown) => void;
};
const pendingBatches = new Map<string, BatchEntry[]>();

async function sendBatch(targetCode: string, maxAttempts: number, entries: BatchEntry[]) {
  try {
    const glossaryId = process.env[`DEEPL_GLOSSARY_ID_${targetCode.split('-')[0]}`];
    if (glossaryId && (!glossaryTargets.has('TR') || !glossaryTargets.has(targetCode))) {
      throw new Error('Yapılandırılan DeepL sözlüğü bu dil çiftinde desteklenmiyor.');
    }
    const body = {
      text: entries.map((entry) => entry.text),
      source_lang: 'TR',
      target_lang: targetCode,
      tag_handling: 'xml',
      tag_handling_version: 'v2',
      ignore_tags: ['x'],
      context: 'Bu metinler inşaat malzemeleri, iş güvenliği ekipmanları, mimarlık ve proje yönetimi alanında faaliyet gösteren bir ticaret sitesine aittir. Şantiye, internet sitesi değil, inşaat sahası anlamındadır. Teknik ve sektörel terminolojiyi kullanın.',
      ...(glossaryId ? { glossary_id: glossaryId } : {}),
    };
    let result: Awaited<ReturnType<typeof requestDeepL>> | undefined;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        result = await requestDeepL('/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        break;
      } catch (error) {
        const status = (error as Error & { statusCode?: number }).statusCode;
        if (attempt === maxAttempts - 1 || (status !== undefined && status !== 429 && status < 500)) throw error;
        await new Promise((resolve) => setTimeout(resolve, 250 * (2 ** attempt)));
      }
    }
    const translations = (result?.body as { translations?: { text?: unknown }[] } | null)?.translations;
    if (!Array.isArray(translations) || translations.length !== entries.length) {
      throw new Error('DeepL toplu çeviri yanıtı beklenen biçimde değil.');
    }
    entries.forEach((entry, index) => entry.resolve({ text: translations[index]?.text, traceId: result?.traceId ?? null }));
  } catch (error) {
    entries.forEach((entry) => entry.reject(error));
  }
}

function enqueueTranslation(targetCode: string, maxAttempts: number, text: string) {
  const key = `${targetCode}:${maxAttempts}`;
  return new Promise<{ text: unknown; traceId: string | null }>((resolve, reject) => {
    let entries = pendingBatches.get(key);
    if (entries?.length && Buffer.byteLength(JSON.stringify([...entries.map((item) => item.text), text]), 'utf8') > 80_000) {
      pendingBatches.delete(key);
      void sendBatch(targetCode, maxAttempts, entries);
      entries = undefined;
    }
    if (!entries) {
      entries = [];
      pendingBatches.set(key, entries);
      const scheduled = entries;
      setTimeout(() => {
        if (pendingBatches.get(key) === scheduled) {
          pendingBatches.delete(key);
          if (scheduled.length) void sendBatch(targetCode, maxAttempts, scheduled);
        }
      }, 40);
    }
    entries.push({ text, resolve, reject });
    if (entries.length >= 20) {
      pendingBatches.delete(key);
      void sendBatch(targetCode, maxAttempts, entries);
    }
  });
}

export async function translateWithDeepL(
  source: string,
  locale: string,
  preserve: string[] = [],
  options: { maxAttempts?: number } = {},
) {
  const targetCode = getDeepLTargetCode(locale);
  if (!targetCode) throw new Error('Bu dil DeepL otomatik çevirisini desteklemiyor; yönetim panelinden manuel çeviri girin.');

  if (!await isDeepLTargetSupported(locale)) {
    throw new Error('DeepL bu hedef dili hesabınızda desteklemiyor; manuel çeviri kullanın.');
  }

  const protectedSource = protectTerms(source, preserve);
  const result = await enqueueTranslation(targetCode, options.maxAttempts ?? 3, protectedSource.text);
  const translated = result.text;
  if (typeof translated !== 'string' || !translated.trim()) {
    throw new Error('DeepL geçerli bir çeviri döndürmedi.');
  }

  const restoredIds = new Set<number>();
  const restored = translated.replace(/<x id="(\d+)">([\s\S]*?)<\/x>/g, (tag, id: string) => {
    const position = Number(id);
    const original = protectedSource.replacements.get(position);
    if (original === undefined || restoredIds.has(position)) return tag;
    restoredIds.add(position);
    return escapeXml(original);
  });
  if (/<x\b/.test(restored) || restoredIds.size !== protectedSource.replacements.size) {
    throw new Error('Çeviride korunan teknik değerler doğrulanamadı.');
  }

  return {
    value: restored.replace(/&(amp|lt|gt|quot|apos);/g, (entity) => ({
      '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'",
    })[entity] ?? entity),
    characters: countTranslationCharacters(source),
    traceId: result.traceId,
  };
}

export async function getDeepLUsage() {
  const { body, traceId } = await requestDeepL('/usage');
  const usage = body as {
    character_count?: unknown;
    character_limit?: unknown;
  } | null;
  if (
    !usage ||
    typeof usage.character_count !== 'number' ||
    typeof usage.character_limit !== 'number'
  ) {
    throw new Error('DeepL kota yanıtı beklenen biçimde değil.');
  }
  return {
    characterCount: usage.character_count,
    characterLimit: usage.character_limit,
    charactersRemaining: Math.max(0, usage.character_limit - usage.character_count),
    traceId,
  };
}
