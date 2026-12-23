import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { isLocale } from '@/lib/i18n';
import { getDeepLRequestCharacters, hashTranslationSource, isDeepLTargetSupported, translateWithDeepL } from '@/lib/deepl';
import { translationKey } from '@/lib/translation-lookup';
import { prisma } from '@/lib/prisma';
import { invalidateStoredTranslations } from '@/lib/site-translations';

const translateSchema = z.object({
  source: z.string().min(1).max(4000).refine((value) => Boolean(value.trim())),
  locale: z.string().refine(isLocale).refine((value) => value !== 'tr'),
  preserve: z.array(z.string().max(200)).max(30).optional(),
  force: z.boolean().optional(),
});

function isUniqueConstraintError(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}

export function errorMetadata(error: unknown) {
  const record = typeof error === 'object' && error !== null ? error : null;
  const statusCode = record && 'statusCode' in record && typeof record.statusCode === 'number' && Number.isFinite(record.statusCode)
    ? record.statusCode : null;
  const traceId = record && 'traceId' in record && typeof record.traceId === 'string' ? record.traceId : null;
  const message = error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : record && 'message' in record && typeof record.message === 'string'
        ? record.message
        : '';
  return {
    statusCode,
    message: message || 'DeepL isteği başarısız oldu.',
    traceId,
  };
}

export async function recordTranslationError(locale: string, sourceHash: string, error: unknown) {
  const details = errorMetadata(error);
  try {
    await prisma.translationError.create({
      data: { locale, sourceHash, ...details },
    });
  } catch (logError) {
    console.error('Translation error could not be recorded:', logError);
  }
}

async function readFreshTranslation(source: string, locale: string, sourceHash: string) {
  const translation = await prisma.siteTranslation.findUnique({
    where: { source_locale: { source, locale } },
  });
  if (translation?.isManual || (translation?.sourceHash === sourceHash && translation.value.trim())) return translation;
  return null;
}

async function claimTranslationLock(key: string, owner: string) {
  const now = new Date();
  const leaseUntil = new Date(now.getTime() + 60_000);
  try {
    await prisma.translationLock.create({ data: { key, owner, leaseUntil } });
    return true;
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error;
  }

  for (let attempt = 0; attempt < 40; attempt += 1) {
    const lock = await prisma.translationLock.findUnique({ where: { key } });
    if (!lock) {
      try {
        await prisma.translationLock.create({ data: { key, owner, leaseUntil: new Date(Date.now() + 60_000) } });
        return true;
      } catch (error) {
        if (!isUniqueConstraintError(error)) throw error;
      }
    } else if (lock.leaseUntil.getTime() <= Date.now()) {
      const claimed = await prisma.translationLock.updateMany({
        where: { key, leaseUntil: { lte: new Date() } },
        data: { owner, leaseUntil: new Date(Date.now() + 60_000) },
      });
      if (claimed.count) return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

async function persistAutomaticTranslation(source: string, locale: string, sourceHash: string, value: string, provider: string) {
  const where = { source_locale: { source, locale } };
  const existing = await prisma.siteTranslation.findUnique({ where });
  if (existing?.isManual) return existing.value;
  if (existing) {
    const updated = await prisma.siteTranslation.updateMany({
      where: { id: existing.id, isManual: false },
      data: { value, sourceHash, provider, translatedAt: new Date() },
    });
    if (updated.count) return value;
    const latest = await prisma.siteTranslation.findUnique({ where });
    if (latest?.isManual) return latest.value;
    throw new Error('Çeviri önbelleği eşzamanlı olarak değişti; lütfen tekrar deneyin.');
  }

  try {
    await prisma.siteTranslation.create({
      data: { source, locale, value, sourceHash, isManual: false, provider, translatedAt: new Date() },
    });
    return value;
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error;
    const latest = await prisma.siteTranslation.findUnique({ where });
    if (latest?.isManual) return latest.value;
    if (!latest) throw error;
    const updated = await prisma.siteTranslation.updateMany({
      where: { id: latest.id, isManual: false },
      data: { value, sourceHash, provider, translatedAt: new Date() },
    });
    if (updated.count) return value;
    const newest = await prisma.siteTranslation.findUnique({ where });
    if (newest?.isManual) return newest.value;
    throw new Error('Çeviri önbelleği eşzamanlı olarak değişti; lütfen tekrar deneyin.');
  }
}

async function reserveDailyBudget(characters: number, limit: number) {
  if (characters > limit) return false;
  const key = `deepl-product-budget:${new Date().toISOString().slice(0, 10)}`;
  const id = randomUUID();
  const rows = await prisma.$queryRaw<{ value: string }[]>`
    INSERT INTO "SiteSetting" ("id", "key", "value", "createdAt", "updatedAt")
    VALUES (${id}, ${key}, ${String(characters)}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT ("key") DO UPDATE
      SET "value" = (CAST("SiteSetting"."value" AS integer) + ${characters})::text,
          "updatedAt" = CURRENT_TIMESTAMP
      WHERE CAST("SiteSetting"."value" AS integer) + ${characters} <= ${limit}
    RETURNING "value"
  `;
  return rows.length === 1;
}

export async function translateTextWithDeepLService(input: unknown, options: { dailyLimit?: number; retryUntranslatedProductName?: boolean } = {}): Promise<{
  value?: string;
  characters?: number;
  sourceHash?: string;
  error?: string;
}> {
  const result = translateSchema.safeParse(input);
  if (!result.success) return { error: result.error.issues[0]?.message ?? 'Çeviri bilgilerini kontrol edin.' };
  const { source, locale, preserve = [], force = false } = result.data;
  const sourceHash = hashTranslationSource(source);

  const localeSetting = await prisma.siteLocale.findUnique({ where: { code: locale }, select: { isActive: true } });
  if (!localeSetting?.isActive) return { error: 'Bu dil şu anda pasif. Önce Dil ve Çeviri Yönetimi bölümünden etkinleştirin.' };

  const cached = await readFreshTranslation(source, locale, sourceHash);
  const needsProductNameRetry = (translation: typeof cached) => Boolean(
    options.retryUntranslatedProductName && translation && !translation.isManual &&
    translation.provider === 'DEEPL' && translationKey(translation.value) === translationKey(source),
  );
  if (cached?.isManual) {
    if (cached.sourceHash === sourceHash && cached.value.trim()) return { value: cached.value, characters: 0, sourceHash };
    return { error: 'Manuel çevirinin kaynak sürümü geçerli değil; yönetici tarafından güncellenmesi gerekiyor.' };
  }
  if (cached && !force && !needsProductNameRetry(cached)) {
    return { value: cached.value, characters: 0, sourceHash };
  }

  const lockKey = createHash('sha256').update(`${locale}\0${sourceHash}`).digest('hex');
  const owner = randomUUID();
  try {
    const acquired = await claimTranslationLock(lockKey, owner);
    if (!acquired) {
      const shared = await readFreshTranslation(source, locale, sourceHash);
      if (shared?.sourceHash === sourceHash && shared.value.trim()) return { value: shared.value, characters: 0, sourceHash };
      throw new Error('Aynı metnin çevirisi başka bir istekte sürüyor. Biraz sonra tekrar deneyin.');
    }

    const afterLock = await readFreshTranslation(source, locale, sourceHash);
    if (afterLock?.isManual && (afterLock.sourceHash !== sourceHash || !afterLock.value.trim())) {
      return { error: 'Manuel çevirinin kaynak sürümü geçerli değil; yönetici tarafından güncellenmesi gerekiyor.' };
    }
    if (afterLock?.isManual || (afterLock && !force && !needsProductNameRetry(afterLock))) {
      return { value: afterLock.value, characters: 0, sourceHash };
    }

    if (!await isDeepLTargetSupported(locale)) {
      return { error: 'DeepL bu hedef dili desteklemiyor. Çeviriyi yönetim panelinden manuel olarak girebilirsiniz.' };
    }
    if (options.dailyLimit !== undefined) {
      const reserved = await reserveDailyBudget(getDeepLRequestCharacters(source, preserve), options.dailyLimit);
      if (!reserved) return { error: 'Günlük otomatik çeviri sınırına ulaşıldı.' };
    }
    const translated = await translateWithDeepL(source, locale, preserve, options.dailyLimit === undefined ? {} : { maxAttempts: 1 });
    await persistAutomaticTranslation(source, locale, sourceHash, translated.value, options.retryUntranslatedProductName ? 'DEEPL_PRODUCT_NAME' : 'DEEPL');
    invalidateStoredTranslations(locale);
    const saved = await readFreshTranslation(source, locale, sourceHash);
    if (!saved || saved.sourceHash !== sourceHash || !saved.value.trim()) {
      return { error: 'Çeviri kaydı güncellendi; kaynak metin gösteriliyor.' };
    }
    return { value: saved.value, characters: translated.characters, sourceHash };
  } catch (error) {
    await recordTranslationError(locale, sourceHash, error);
    const details = errorMetadata(error);
    return { error: details.message };
  } finally {
    await prisma.translationLock.deleteMany({ where: { key: lockKey, owner } });
  }
}
