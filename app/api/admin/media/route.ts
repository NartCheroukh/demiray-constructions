import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { projectPageImageSettingKeys } from '@/lib/project-pages';
import { getStorage } from '@/lib/storage';

export const runtime = 'nodejs';
const MAX_UPLOAD_BYTES = Number(process.env.MAX_IMAGE_UPLOAD_BYTES ?? 8 * 1024 * 1024);
const allowedFormats = new Map([['jpeg', 'image/jpeg'], ['png', 'image/png'], ['webp', 'image/webp']]);
const allowedExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp']);

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin();
    const formData = await request.formData();
    const file = formData.get('file');
    const altText = String(formData.get('altText') ?? '').trim().slice(0, 240) || null;
    const productId = String(formData.get('productId') ?? '').trim() || null;
    if (!(file instanceof File)) return NextResponse.json({ error: 'Görsel dosyası seçin.' }, { status: 400 });
    if (productId && !(await prisma.product.findUnique({ where: { id: productId }, select: { id: true } }))) {
      return NextResponse.json({ error: 'Görselin bağlanacağı ürün bulunamadı.' }, { status: 404 });
    }
    if (file.size < 1 || file.size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: `Dosya boyutu ${(MAX_UPLOAD_BYTES / (1024 * 1024)).toFixed(0)} MB sınırını aşamaz.` }, { status: 413 });
    if (!allowedExtensions.has(path.extname(file.name).toLowerCase())) return NextResponse.json({ error: 'JPG, PNG veya WEBP uzantılı görsel seçin.' }, { status: 415 });
    const input = Buffer.from(await file.arrayBuffer());
    const decoded = await (async () => {
      try {
        const metadata = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
        const expectedMime = metadata.format ? allowedFormats.get(metadata.format) : undefined;
        if (!expectedMime || file.type !== expectedMime || !metadata.width || !metadata.height) return null;
        const output = await sharp(input, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true }).webp({ quality: 86, effort: 4 }).toBuffer({ resolveWithObject: true });
        return { metadata, output };
      } catch {
        return null;
      }
    })();
    if (!decoded) return NextResponse.json({ error: 'Dosya geçerli bir JPG, PNG veya WEBP görseli değil.' }, { status: 415 });
    const { output } = decoded;
    const storageKey = `${randomUUID()}.webp`;
    const storage = getStorage();
    const stored = await storage.upload(storageKey, output.data);
    try {
      const asset = await prisma.$transaction(async (transaction) => {
        const created = await transaction.mediaAsset.create({
          data: { storageKey, url: stored.url, mimeType: 'image/webp', width: output.info.width, height: output.info.height, fileSize: output.data.length, uploadedById: admin.id, altText, productId },
          select: { id: true, storageKey: true, url: true, width: true, height: true, fileSize: true },
        });
        await transaction.auditLog.create({
          data: { userId: admin.id, action: 'media_uploaded', entity: 'MediaAsset', entityId: created.id, metadata: JSON.stringify({ storageKey, mimeType: 'image/webp', fileSize: output.data.length }) },
        });
        return created;
      });
      return NextResponse.json({ asset });
    } catch (error) {
      await storage.delete(storageKey);
      throw error;
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
    console.error('Admin media upload failed:', error);
    return NextResponse.json({ error: 'Görsel yüklenemedi. Dosya türünü ve boyutunu kontrol edin.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const admin = await requireAdmin();
    const { id } = await request.json() as { id?: unknown };
    if (typeof id !== 'string' || !id) return NextResponse.json({ error: 'Görsel kimliği gerekli.' }, { status: 400 });
    const asset = await prisma.mediaAsset.findUnique({ where: { id }, include: { productImages: { select: { id: true } } } });
    if (!asset) return NextResponse.json({ error: 'Görsel bulunamadı.' }, { status: 404 });
    const projectPageImage = await prisma.siteSetting.findFirst({
      where: { key: { in: projectPageImageSettingKeys }, value: id },
      select: { key: true },
    });
    if (asset.productImages.length || asset.productId || asset.categoryId || asset.brandId || projectPageImage) {
      return NextResponse.json({ error: 'Bu görsel kayıtlı bir içerikte kullanılıyor.' }, { status: 409 });
    }
    await getStorage().delete(asset.storageKey);
    await prisma.$transaction([
      prisma.mediaAsset.delete({ where: { id } }),
      prisma.auditLog.create({ data: { userId: admin.id, action: 'media_deleted', entity: 'MediaAsset', entityId: asset.id, metadata: JSON.stringify({ storageKey: asset.storageKey }) } }),
    ]);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
    return NextResponse.json({ error: 'Görsel silinemedi.' }, { status: 500 });
  }
}
