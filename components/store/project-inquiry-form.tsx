'use client';

import { useState, type ChangeEvent, type FormEvent } from 'react';

const ACCEPTED = '.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.dwg,.dxf,.zip';

export default function ProjectInquiryForm({ categorySlug, limits }: { categorySlug: string; limits: { count: number; fileBytes: number; totalBytes: number } }) {
  const [files, setFiles] = useState<File[]>([]);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState(false);

  function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    const combined = [...files, ...selected];
    if (combined.length > limits.count) setMessage(`En fazla ${limits.count} dosya ekleyebilirsiniz.`);
    else if (combined.some((file) => file.size > limits.fileBytes) || combined.reduce((sum, file) => sum + file.size, 0) > limits.totalBytes) {
      setMessage(`Dosya başına ${(limits.fileBytes / 1024 / 1024).toFixed(0)} MB ve toplam ${(limits.totalBytes / 1024 / 1024).toFixed(0)} MB sınırını aşmayın.`);
    } else {
      setFiles(combined);
      setMessage('');
    }
    event.target.value = '';
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage('');
    const formData = new FormData(event.currentTarget);
    formData.delete('files');
    files.forEach((file) => formData.append('files', file));
    try {
      const response = await fetch('/api/project-inquiries', { method: 'POST', body: formData });
      const result = await response.json() as { success?: boolean; error?: string };
      if (!response.ok || !result.success) throw new Error(result.error ?? 'Talep gönderilemedi.');
      setSuccess(true);
      setFiles([]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Talep gönderilemedi. Bilgileriniz ve dosyalarınız korunmuştur.');
    } finally {
      setPending(false);
    }
  }

  if (success) return <p className="customer-form-success" role="status">Proje talebiniz alındı. Ekibimiz sizinle iletişime geçecek.</p>;

  return (
    <form className="project-inquiry-form" onSubmit={submit}>
      <input type="hidden" name="categorySlug" value={categorySlug} />
      <label className="project-inquiry-honeypot" aria-hidden="true">Web sitesi<input name="website" tabIndex={-1} autoComplete="off" /></label>
      <div className="project-inquiry-fields">
        <label>Ad<input name="name" required minLength={2} maxLength={80} autoComplete="given-name" /></label>
        <label>Soyad<input name="surname" required minLength={2} maxLength={80} autoComplete="family-name" /></label>
        <label>Telefon numarası<input name="phone" type="tel" required minLength={9} maxLength={24} autoComplete="tel" /></label>
        <label>E-posta adresi<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
      </div>
      <label className="project-inquiry-upload">Proje dosyalarınızı buraya ekleyin
        <span className="project-inquiry-picker">
          <span className="project-inquiry-picker-button">Dosyaları Seç</span>
          <span className="project-inquiry-picker-status">{files.length ? `${files.length} dosya seçildi` : 'Dosya seçilmedi'}</span>
          <input className="project-inquiry-picker-input" type="file" accept={ACCEPTED} multiple onChange={addFiles} aria-label="Proje dosyalarını seç" />
        </span>
        <small>PDF, görsel, Office, TXT, DWG, DXF veya ZIP · en fazla {limits.count} dosya · {(limits.totalBytes / 1024 / 1024).toFixed(0)} MB toplam. Dosyalar yalnızca yetkili ekip tarafından indirilebilir.</small>
      </label>
      {files.length > 0 && <ul className="project-inquiry-files">{files.map((file, index) => (
        <li key={`${file.name}-${index}`}><span>{file.name} · {(file.size / 1024).toFixed(0)} KB</span><button type="button" aria-label={`${file.name} dosyasını kaldır`} onClick={() => setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}>Kaldır</button></li>
      ))}</ul>}
      {message && <p className="customer-form-error" role="alert">{message}</p>}
      <button className="button-gold" type="submit" disabled={pending}>{pending ? 'Gönderiliyor...' : 'Proje Talebi Gönder'}</button>
    </form>
  );
}
