'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { builtinTranslationSources, getBuiltinTranslations, supportedLocales, type Locale } from '@/lib/i18n';
import {
  deleteTranslation,
  getDeepLUsageForAdmin,
  saveTranslation,
  searchTranslatableContent,
  setLocaleActive,
  translateTextWithDeepL,
} from '@/app/admin/ceviriler/actions';

type TranslationEntry = { source: string; locale: string; value: string; isManual: boolean };
type LocaleEntry = { code: string; isActive: boolean };
type TranslationError = { id: string; locale: string; message: string; statusCode: number | null; traceId: string | null; createdAt: string };
type TranslatableContentItem = { label: string; source: string; preserve: string[] };

export default function TranslationEditor({
  initialTranslations,
  initialLocales,
  recentErrors,
  deeplConfigured,
}: {
  initialTranslations: TranslationEntry[];
  initialLocales: LocaleEntry[];
  recentErrors: TranslationError[];
  deeplConfigured: boolean;
}) {
  const [translations, setTranslations] = useState(initialTranslations);
  const [locales, setLocales] = useState(initialLocales);
  const [source, setSource] = useState('');
  const [locale, setLocale] = useState<Exclude<Locale, 'tr'>>('en');
  const [value, setValue] = useState('');
  const [search, setSearch] = useState('');
  const [contentSearch, setContentSearch] = useState('');
  const [contentItems, setContentItems] = useState<TranslatableContentItem[]>([]);
  const [selectedContent, setSelectedContent] = useState<TranslatableContentItem | null>(null);
  const [feedback, setFeedback] = useState<{ message: string; isError: boolean } | null>(null);
  const [usage, setUsage] = useState<{ characterCount: number; characterLimit: number; charactersRemaining: number } | null>(null);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const availableLocales = supportedLocales.filter(
    (language): language is (typeof supportedLocales)[number] & { code: Exclude<Locale, 'tr'> } => language.code !== 'tr',
  );
  const sources = useMemo(
    () => Array.from(new Set([...builtinTranslationSources, ...translations.map((entry) => entry.source)]))
      .sort((left, right) => left.localeCompare(right, 'tr')),
    [translations],
  );
  const filteredSources = sources.filter((item) => item.toLocaleLowerCase('tr').includes(search.toLocaleLowerCase('tr')));
  const selectedTranslation = translations.find((entry) => entry.source === source && entry.locale === locale);
  const savedTranslation = selectedTranslation?.value ?? '';

  useEffect(() => {
    setValue(savedTranslation || getBuiltinTranslations(locale)[source] || '');
  }, [locale, savedTranslation, source]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    const cleanSource = source.trim();
    try {
      const result = await saveTranslation({ source: cleanSource, locale, value });
      if (result.error) {
        setFeedback({ message: result.error, isError: true });
        return;
      }
      setTranslations((current) => [
        ...current.filter((entry) => entry.source !== cleanSource || entry.locale !== locale),
        { source: cleanSource, locale, value: value.trim(), isManual: true },
      ].sort((left, right) => left.source.localeCompare(right.source, 'tr') || left.locale.localeCompare(right.locale)));
      setSource(cleanSource);
      setFeedback({ message: result.success ?? 'Çeviri kaydedildi.', isError: false });
    } catch {
      setFeedback({ message: 'Çeviri kaydedilemedi. Lütfen tekrar deneyin.', isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeepLTranslate() {
    setBusy(true);
    setFeedback(null);
    try {
      const force = Boolean(
        selectedTranslation &&
        !selectedTranslation.isManual &&
        window.confirm('Bu kaynak metin için yeni bir DeepL isteği gönderilsin mi? Karakter kullanımı oluşur.'),
      );
      if (selectedTranslation && !selectedTranslation.isManual && !force) return;
      const result = await translateTextWithDeepL({ source, locale, preserve: selectedContent?.preserve ?? [], force });
      if (result.error || result.value === undefined) {
        setFeedback({ message: result.error ?? 'Çeviri alınamadı.', isError: true });
        return;
      }
      setValue(result.value);
      setTranslations((current) => [
        ...current.filter((entry) => entry.source !== source.trim() || entry.locale !== locale),
        { source: source.trim(), locale, value: result.value!, isManual: false },
      ].sort((left, right) => left.source.localeCompare(right.source, 'tr') || left.locale.localeCompare(right.locale)));
      setFeedback({
        message: result.characters
          ? `DeepL çevirisi kaydedildi. Bu istek ${result.characters} karakter kullandı.`
          : 'Kayıtlı çeviri kullanıldı; yeni DeepL isteği gönderilmedi.',
        isError: false,
      });
    } catch (error) {
      setFeedback({ message: error instanceof Error ? error.message : 'DeepL çevirisi başarısız oldu.', isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleSearchContent() {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await searchTranslatableContent(contentSearch);
      setContentItems(result.items);
      setSelectedContent(null);
      if (result.error) setFeedback({ message: result.error, isError: true });
    } catch {
      setFeedback({ message: 'İçerik aranamadı. Lütfen tekrar deneyin.', isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleUsage() {
    setBusy(true);
    setUsageError(null);
    try {
      const result = await getDeepLUsageForAdmin();
      if (result.error || result.characterCount === null || result.characterLimit === null || result.charactersRemaining === null) {
        setUsageError(result.error ?? 'DeepL kota bilgisi alınamadı.');
        return;
      }
      setUsage({
        characterCount: result.characterCount,
        characterLimit: result.characterLimit,
        charactersRemaining: result.charactersRemaining,
      });
    } catch (error) {
      setUsageError(error instanceof Error ? error.message : 'DeepL kota bilgisi alınamadı.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLocaleToggle(code: string, isActive: boolean) {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await setLocaleActive({ locale: code, isActive });
      if (result.error) {
        setFeedback({ message: result.error, isError: true });
        return;
      }
      setLocales((current) => current.map((item) => item.code === code ? { ...item, isActive } : item));
      setFeedback({ message: result.success ?? 'Dil ayarı güncellendi.', isError: false });
    } catch {
      setFeedback({ message: 'Dil ayarı kaydedilemedi.', isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await deleteTranslation({ source, locale });
      if (result.error) {
        setFeedback({ message: result.error, isError: true });
        return;
      }
      setTranslations((current) => current.filter((entry) => entry.source !== source || entry.locale !== locale));
      setFeedback({ message: result.success ?? 'Çeviri silindi.', isError: false });
    } catch {
      setFeedback({ message: 'Çeviri silinemedi. Lütfen tekrar deneyin.', isError: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="translation-editor-note" aria-labelledby="translation-settings-heading">
        <h2 id="translation-settings-heading">Diller ve DeepL</h2>
        <div className="translation-source-items">
          {supportedLocales.map((language) => {
            const enabled = locales.find((item) => item.code === language.code)?.isActive ?? false;
            return (
              <label className="translation-source-item" key={language.code}>
                <span>{language.name}</span>
                <input
                  type="checkbox"
                  checked={enabled}
                  disabled={busy || language.code === 'tr'}
                  onChange={(event) => void handleLocaleToggle(language.code, event.target.checked)}
                  aria-label={`${language.name} dilini ${enabled ? 'devre dışı bırak' : 'etkinleştir'}`}
                />
              </label>
            );
          })}
        </div>
        <div className="translation-editor-controls">
          <button type="button" disabled={busy || !deeplConfigured} onClick={() => void handleUsage()}>
            DeepL kotasını yenile
          </button>
          {!deeplConfigured && <span>DEEPL_API_KEY sunucu ortamında tanımlı değil.</span>}
          {usage && <span>Kullanılan: {usage.characterCount.toLocaleString()} / {usage.characterLimit.toLocaleString()} · Kalan: {usage.charactersRemaining.toLocaleString()}</span>}
          {usageError && <p role="alert">{usageError}</p>}
        </div>
      </section>

      <div className="translation-editor-layout">
      <section className="translation-source-list" aria-labelledby="translation-sources-heading">
        <h2 id="translation-sources-heading">Kaynak ifadeler</h2>
        <input
          className="translation-source-search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="İfade ara..."
          aria-label="Kaynak ifadelerde ara"
        />
        <div className="translation-source-items">
          {filteredSources.map((item) => {
            const count = new Set(translations.filter((entry) => entry.source === item).map((entry) => entry.locale)).size;
            return (
              <button
                className="translation-source-item"
                type="button"
                key={item}
                aria-pressed={source === item}
                onClick={() => { setSource(item); setFeedback(null); }}
              >
                <span>{item}</span>
                <small>{count}/{availableLocales.length}</small>
              </button>
            );
          })}
          {!filteredSources.length && <p className="translation-editor-note">Eşleşen ifade bulunamadı.</p>}
        </div>
      </section>

      <form className="translation-editor-form" onSubmit={handleSave}>
        <h2>Çeviriyi düzenle</h2>
        <label>
          Kaynak metin (Türkçe)
          <input value={source} onChange={(event) => setSource(event.target.value)} maxLength={4000} required />
        </label>
        <div className="translation-source-search">
          <label htmlFor="translation-content-search">Ürün veya kategori ara</label>
          <div className="translation-editor-controls">
            <input
              id="translation-content-search"
              value={contentSearch}
              onChange={(event) => setContentSearch(event.target.value)}
              placeholder="En az iki karakter"
              maxLength={100}
            />
            <button type="button" disabled={busy || contentSearch.trim().length < 2} onClick={() => void handleSearchContent()}>
              İçerik ara
            </button>
          </div>
          {contentItems.length > 0 && (
            <select
              aria-label="Çevrilecek ürün veya kategori alanı"
              value={selectedContent ? String(contentItems.indexOf(selectedContent)) : ''}
              onChange={(event) => {
                const item = contentItems[Number(event.target.value)];
                if (!item) return;
                setSelectedContent(item);
                setSource(item.source);
                setFeedback(null);
              }}
            >
              <option value="">Çevrilecek alanı seçin</option>
              {contentItems.map((item, index) => (
                <option key={`${item.label}-${index}`} value={index}>{item.label}</option>
              ))}
            </select>
          )}
        </div>
        <label>
          Hedef dil
          <select
            value={locale}
            onChange={(event) => {
              const selectedLocale = availableLocales.find((language) => language.code === event.target.value)?.code;
              if (selectedLocale) setLocale(selectedLocale);
            }}
          >
            {availableLocales.map((language) => <option key={language.code} value={language.code}>{language.name}</option>)}
          </select>
        </label>
        <label>
          Çeviri
          <textarea value={value} onChange={(event) => setValue(event.target.value)} maxLength={4000} required />
        </label>
        <div className="translation-editor-controls">
          <button type="submit" disabled={busy || !source.trim() || !value.trim()}>{busy ? 'Kaydediliyor...' : 'Kaydet'}</button>
          <button type="button" disabled={busy || !source.trim() || !deeplConfigured || !locales.find((item) => item.code === locale)?.isActive} onClick={() => void handleDeepLTranslate()}>
            {busy ? 'İşleniyor...' : 'DeepL ile çevir'}
          </button>
          {selectedTranslation && (
            <button className="translation-delete-button" type="button" disabled={busy} onClick={handleDelete}>
              Çeviriyi sil
            </button>
          )}
        </div>
        {selectedTranslation && (
          <p className="translation-editor-note">
            {selectedTranslation.isManual ? 'Manuel çeviri' : 'DeepL ile otomatik çevrildi'}
          </p>
        )}
        {feedback && <p className={`translation-editor-feedback${feedback.isError ? ' is-error' : ''}`} role={feedback.isError ? 'alert' : 'status'}>{feedback.message}</p>}
        <p className="translation-editor-note">
          Kaydedilen çeviri, sitede aynı kaynak metin bulunduğunda kullanılır. Manuel çeviriler otomatik olarak üzerine yazılmaz.
          Otomatik çeviri için kaynak metin {Array.from(source).length.toLocaleString()} karakterdir.
          {' DeepL hedef dil desteği istek sırasında doğrulanır; desteklenmeyen diller için manuel çeviri kullanın.'}
        </p>
      </form>
      </div>

      {recentErrors.length > 0 && (
        <section className="translation-editor-note" aria-labelledby="translation-errors-heading">
          <h2 id="translation-errors-heading">Son DeepL hataları</h2>
          <div className="translation-source-items">
            {recentErrors.map((item) => (
              <p className="translation-source-item" key={item.id}>
                <span>{item.createdAt} · {item.locale.toUpperCase()} · {item.statusCode ?? 'API'} · {item.message}</span>
                {item.traceId && <small>Trace: {item.traceId}</small>}
              </p>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
