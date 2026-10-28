import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getProjectUploadLimits, allowProjectSubmission, inquiryFieldsSchema, isProjectSchemaUnavailable, validateProjectFile } from '@/lib/project-submission';
import { getStorage } from '@/lib/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function readLimitedForm(request: Request, maxBytes: number) {
  if (!request.body) throw new Error('Form body is missing.');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error('Upload limit exceeded.');
    }
    chunks.push(value);
  }
  const headers = new Headers(request.headers);
  headers.delete('content-length');
  const boundedRequest = new Request(request.url, {
    method: 'POST',
    headers,
    body: Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))),
  });
  return boundedRequest.formData();
}

export async function POST(request: Request) {
  const host = request.headers.get('x-forwarded-host')?.split(',')[0].trim() ?? request.headers.get('host');
  const origin = request.headers.get('origin');
  try {
    if (!host || !origin || new URL(origin).host !== host) return NextResponse.json({ error: 'İstek doğrulanamadı.' }, { status: 403 });
  } catch {
    return NextResponse.json({ error: 'İstek doğrulanamadı.' }, { status: 403 });
  }

  const forwardedIp = request.headers.get('x-forwarded-for')?.split(',')[0].trim();
  const rateKey = forwardedIp || request.headers.get('x-real-ip') || 'unknown';
  if (!allowProjectSubmission(`inquiry:${rateKey}`, 4)) return NextResponse.json({ error: 'Çok sayıda talep gönderildi. Lütfen daha sonra tekrar deneyin.' }, { status: 429 });

  const limits = getProjectUploadLimits();
  let formData: FormData;
  try {
    formData = await readLimitedForm(request, limits.totalBytes + 1024 * 1024);
  } catch {
    return NextResponse.json({ error: 'Gönderilen form okunamadı veya toplam yükleme boyutu sınırı aşıldı.' }, { status: 413 });
  }
  if (String(formData.get('website') ?? '').trim()) return NextResponse.json({ success: true });
  const fields = inquiryFieldsSchema.safeParse({
    categorySlug: formData.get('categorySlug'),
    name: formData.get('name'),
    surname: formData.get('surname'),
    phone: formData.get('phone'),
    email: formData.get('email'),
  });
  if (!fields.success) return NextResponse.json({ error: 'Ad, soyad, telefon ve e-posta bilgilerini kontrol edin.' }, { status: 400 });

  const files = formData.getAll('files').filter((file): file is File => file instanceof File && file.size > 0);
  if (files.length > limits.count) return NextResponse.json({ error: `En fazla ${limits.count} dosya ekleyebilirsiniz.` }, { status: 413 });
  if (files.some((file) => file.size > limits.fileBytes) || files.reduce((total, file) => total + file.size, 0) > limits.totalBytes) {
    return NextResponse.json({ error: `Dosyalar dosya başına ${limits.fileBytes / 1024 / 1024} MB ve toplam ${limits.totalBytes / 1024 / 1024} MB sınırını aşamaz.` }, { status: 413 });
  }

  const prepared: Array<{ key: string; fileName: string; contentType: string; bytes: Buffer }> = [];
  for (const file of files) {
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!validateProjectFile(file, bytes)) return NextResponse.json({ error: `${file.name} desteklenen güvenli bir dosya değil veya içeriği uzantısıyla eşleşmiyor.` }, { status: 415 });
    const extension = path.extname(file.name).toLowerCase();
    const fileName = path.basename(file.name).replace(/[\u0000-\u001f\u007f/\\]/g, '_').slice(0, 180) || `project-file${extension}`;
    prepared.push({ key: `${randomUUID()}${extension}`, fileName, contentType: file.type || 'application/octet-stream', bytes });
  }

  let storage: ReturnType<typeof getStorage>;
  try {
    storage = getStorage();
  } catch (error) {
    console.error('Project inquiry storage configuration failed:', error);
    return NextResponse.json({ error: 'Dosya yükleme şu anda kullanılamıyor. Lütfen daha sonra tekrar deneyin.' }, { status: 503 });
  }
  const storedKeys: string[] = [];
  try {
    for (const file of prepared) {
      await storage.uploadPrivate(file.key, file.bytes, file.contentType);
      storedKeys.push(file.key);
    }
    const inquiry = await prisma.projectInquiry.create({
      data: {
        ...fields.data,
        attachments: {
          create: prepared.map((file) => ({
            storageKey: file.key,
            fileName: file.fileName,
            contentType: file.contentType,
            fileSize: file.bytes.length,
          })),
        },
      },
      select: { id: true },
    });
    return NextResponse.json({ success: true, id: inquiry.id });
  } catch (error) {
    const cleanup = await Promise.allSettled(storedKeys.map((key) => storage.deletePrivate(key)));
    if (cleanup.some((result) => result.status === 'rejected')) console.error('Project inquiry file cleanup failed.');
    console.error('Project inquiry submission failed:', error);
    if (isProjectSchemaUnavailable(error)) {
      return NextResponse.json({ error: 'Proje talepleri geçici olarak kaydedilemiyor. Lütfen daha sonra tekrar deneyin.' }, { status: 503 });
    }
    return NextResponse.json({ error: 'Talep kaydedilemedi. Bilgilerinizi ve dosyalarınızı kontrol edip tekrar deneyin.' }, { status: 500 });
  }
}
