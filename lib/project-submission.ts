import { validPhone, validName } from '@/lib/store-input';
import { z } from 'zod';
import type { ProjectPageSlug } from '@/lib/project-pages';

const mimeByExtension: Record<string, string[]> = {
  pdf: ['application/pdf'],
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
  png: ['image/png'],
  webp: ['image/webp'],
  doc: ['application/msword', 'application/octet-stream'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip', 'application/octet-stream'],
  xls: ['application/vnd.ms-excel', 'application/octet-stream'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip', 'application/octet-stream'],
  ppt: ['application/vnd.ms-powerpoint', 'application/octet-stream'],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/zip', 'application/octet-stream'],
  txt: ['text/plain', 'application/octet-stream'],
  dwg: ['application/acad', 'image/vnd.dwg', 'application/octet-stream'],
  dxf: ['application/dxf', 'image/vnd.dxf', 'application/octet-stream'],
  zip: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'],
};

export const inquiryFieldsSchema = z.object({
  categorySlug: z.enum(['mimari-tasarim', 'ic-mimari-tasarim', 'maliyet-yonetimi']),
  name: z.string().trim().refine(validName),
  surname: z.string().trim().refine(validName),
  phone: z.string().trim().refine(validPhone),
  email: z.string().trim().email().max(254),
});

export const reviewSchema = z.object({
  categorySlug: z.enum(['mimari-tasarim', 'ic-mimari-tasarim', 'maliyet-yonetimi']).optional(),
  productId: z.string().min(1).optional(),
  rating: z.number().int().min(1).max(5),
  reviewerName: z.string().trim().max(80).optional(),
  content: z.string().trim().min(5).max(3000),
}).refine((value) => Boolean(value.categorySlug) !== Boolean(value.productId));

export function isProjectSchemaUnavailable(error: unknown) {
  return Boolean(error && typeof error === 'object' && 'code' in error && (error.code === 'P2021' || error.code === 'P2022'));
}

export function projectReviewScope(target: { categorySlug?: string; productId?: string }) {
  if (Boolean(target.categorySlug) === Boolean(target.productId)) throw new Error('Review target must be exactly one product or project category.');
  return target.categorySlug ? { categorySlug: target.categorySlug } : { productId: target.productId };
}

function boundedEnvNumber(key: string, fallback: number, max: number) {
  const parsed = Number(process.env[key] ?? fallback);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(1, parsed)) : fallback;
}

export function getProjectUploadLimits() {
  return {
    count: boundedEnvNumber('PROJECT_INQUIRY_MAX_FILES', 5, 10),
    fileBytes: boundedEnvNumber('PROJECT_INQUIRY_MAX_FILE_MB', 10, 20) * 1024 * 1024,
    totalBytes: boundedEnvNumber('PROJECT_INQUIRY_MAX_TOTAL_MB', 20, 50) * 1024 * 1024,
  };
}

export function validateProjectFile(file: File, bytes: Buffer) {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  const allowedMimes = mimeByExtension[extension];
  if (!allowedMimes || (file.type && !allowedMimes.includes(file.type))) return false;
  const starts = (...signature: number[]) => signature.every((value, index) => bytes[index] === value);
  switch (extension) {
    case 'pdf': return bytes.subarray(0, 5).toString('ascii') === '%PDF-';
    case 'jpg':
    case 'jpeg': return starts(0xff, 0xd8, 0xff);
    case 'png': return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case 'webp': return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
    case 'doc':
    case 'xls':
    case 'ppt': return starts(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
    case 'docx': return bytes.subarray(0, 4).toString('ascii') === 'PK\u0003\u0004' && bytes.includes(Buffer.from('word/document.xml'));
    case 'xlsx': return bytes.subarray(0, 4).toString('ascii') === 'PK\u0003\u0004' && bytes.includes(Buffer.from('xl/workbook.xml'));
    case 'pptx': return bytes.subarray(0, 4).toString('ascii') === 'PK\u0003\u0004' && bytes.includes(Buffer.from('ppt/presentation.xml'));
    case 'zip': return bytes.subarray(0, 2).toString('ascii') === 'PK';
    case 'dwg': return /^AC10\d{2}$/.test(bytes.toString('ascii', 0, 6));
    case 'dxf': return bytes.toString('ascii', 0, Math.min(256, bytes.length)).includes('SECTION');
    case 'txt':
      try { return !bytes.includes(0) && new TextDecoder('utf-8', { fatal: true }).decode(bytes).length > 0; }
      catch { return false; }
    default: return false;
  }
}

const rateEvents = new Map<string, number[]>();
export function allowProjectSubmission(key: string, limit = 5) {
  const now = Date.now();
  const recent = (rateEvents.get(key) ?? []).filter((time) => now - time < 60 * 60 * 1000);
  if (recent.length >= limit) return false;
  recent.push(now);
  rateEvents.set(key, recent);
  return true;
}

export function isProjectSlug(value: string): value is ProjectPageSlug {
  return value === 'mimari-tasarim' || value === 'ic-mimari-tasarim' || value === 'maliyet-yonetimi';
}
