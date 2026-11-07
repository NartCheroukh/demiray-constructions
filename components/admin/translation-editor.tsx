'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { builtinTranslationSources, getBuiltinTranslations, supportedLocales, type Locale } from '@/lib/i18n';
import { deleteTranslation, saveTranslation } from '@/app/admin/ceviriler/actions';

type TranslationEntry = { source: string; locale: string; value: string };

export default function TranslationEditor({ initialTranslations }: { initialTranslations: TranslationEntry[] }) {
  const [translations, setTranslations] = useState(initialTranslations);
  const [source, setSource] = useState('');
  const [locale, setLocale] = useState<Exclude<Locale, 'tr'>>('en');
  const [value, setValue] = useState('');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ message: string; isError: boolean } | null>(null);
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
        { source: cleanSource, locale, value: value.trim() },
      ].sort((left, right) => left.source.localeCompare(right.source, 'tr') || left.locale.localeCompare(right.locale)));
      setSource(cleanSource);
      setFeedback({ message: result.success ?? 'Çeviri kaydedildi.', isError: false });
    } catch {
      setFeedback({ message: 'Çeviri kaydedilemedi. Lütfen tekrar deneyin.', isError: true });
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
                <small>{count}/8</small>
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
          {selectedTranslation && (
            <button className="translation-delete-button" type="button" disabled={busy} onClick={handleDelete}>
              Çeviriyi sil
            </button>
          )}
        </div>
        {feedback && <p className={`translation-editor-feedback${feedback.isError ? ' is-error' : ''}`} role={feedback.isError ? 'alert' : 'status'}>{feedback.message}</p>}
        <p className="translation-editor-note">
          Kaydedilen çeviri, sitede aynı kaynak metin bulunduğunda kullanılır. Ürün veya kategori metinlerini çevirmek için kaynak alanına içerikte görünen metni yazın.
        </p>
      </form>
    </div>
  );
}
