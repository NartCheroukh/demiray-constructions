import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const SYSTEM_ACTOR_EMAIL = 'nart@demiray.local';
const sourceDir = path.join(process.cwd(), 'public', 'uploads', 'products');
const storageRoot = path.join(process.cwd(), 'public', 'uploads');
const allowedFormats = new Map([['jpeg', 'image/jpeg'], ['png', 'image/png'], ['webp', 'image/webp']]);

type ImportEntry = { file: string; slug: string; altText: string; galleryOnly?: boolean };

const imports: ImportEntry[] = [
  { file: 'playwood.jpg', slug: 'playwood-hus-agaci-kalip-kontrplaki', altText: 'Playwood huş kalıp kontrplağı', galleryOnly: true },
  { file: 'kereste.jpg', slug: 'kereste', altText: 'İnşaat kerestesi' },
  { file: 'teleskopik-direk.jpg', slug: 'teleskopik-direk', altText: 'Teleskopik kalıp direği' },
  { file: 'h-tipi-kalip-iskelesi.jpg', slug: 'h-tipi-kalip-iskelesi', altText: 'H tipi kalıp iskelesi' },
  { file: 'tayrot-demiri.jpg', slug: 'tayrot-demiri', altText: 'Tayrot demiri' },
  { file: 'kalip-cirozu.jpg', slug: 'kalip-cirozu', altText: 'Kalıp çirozu' },
  { file: 'insaat-civisi.jpg', slug: 'insaat-civisi', altText: 'İnşaat çivisi' },
  { file: 'cimento.jpg', slug: 'cimento', altText: 'İnşaat çimentosu' },
  { file: 'kirec.jpg', slug: '50-kg-kirec', altText: '50 kg kireç' },
  { file: 'nervurlu-insaat-demiri.jpg', slug: 'nervurlu-insaat-demiri', altText: 'Nervürlü inşaat demiri' },
  { file: 'insaat-teli.jpg', slug: 'insaat-bag-teli', altText: 'İnşaat bağ teli' },
  { file: 'hasir-sehpasi.jpg', slug: 'hasir-sehpasi', altText: 'Hasır sehpası' },
  { file: 'tugla.jpg', slug: 'insaat-tuglasi', altText: 'İnşaat tuğlası' },
  { file: 'gazbeton.jpg', slug: 'gazbeton', altText: 'Gazbeton blok' },
  { file: 'bims.jpg', slug: 'bims-blok', altText: 'Bims blok' },
  { file: 'gazbeton-yapistiricisi.jpg', slug: 'gazbeton-yapistiricisi', altText: 'Gazbeton yapıştırıcısı' },
];

async function main() {
  const actor = await prisma.user.findUniqueOrThrow({ where: { email: SYSTEM_ACTOR_EMAIL }, select: { id: true } });
  await mkdir(storageRoot, { recursive: true });

  let created = 0;
  let skippedExisting = 0;
  const problems: string[] = [];

  for (const entry of imports) {
    const sourcePath = path.join(sourceDir, entry.file);
    if (!existsSync(sourcePath)) {
      problems.push(`${entry.file}: dosya bulunamadı (${sourcePath})`);
      continue;
    }

    const product = await prisma.product.findUnique({ where: { slug: entry.slug }, include: { images: { orderBy: { sortOrder: 'asc' } } } });
    if (!product) {
      problems.push(`${entry.file}: '${entry.slug}' slug'ına sahip ürün bulunamadı`);
      continue;
    }

    if (product.images.some((image) => image.altText === entry.altText)) {
      skippedExisting += 1;
      continue;
    }

    const input = await readFile(sourcePath);
    const metadata = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
    const expectedMime = metadata.format ? allowedFormats.get(metadata.format) : undefined;
    if (!expectedMime || !metadata.width || !metadata.height) {
      problems.push(`${entry.file}: geçerli bir JPG/PNG/WEBP görseli olarak okunamadı`);
      continue;
    }
    const output = await sharp(input, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86, effort: 4 })
      .toBuffer({ resolveWithObject: true });

    const storageKey = `${randomUUID()}.webp`;
    await writeFile(path.join(storageRoot, storageKey), output.data, { flag: 'wx' });
    const url = `/uploads/${encodeURIComponent(storageKey)}`;

    const hasExistingPrimary = product.images.some((image) => image.isPrimary);
    const isPrimary = !entry.galleryOnly && !hasExistingPrimary;
    const sortOrder = product.images.length;

    await prisma.$transaction(async (transaction) => {
      const asset = await transaction.mediaAsset.create({
        data: { storageKey, url, mimeType: 'image/webp', width: output.info.width, height: output.info.height, fileSize: output.data.length, uploadedById: actor.id, altText: entry.altText },
        select: { id: true },
      });
      await transaction.productImage.create({
        data: { productId: product.id, mediaAssetId: asset.id, url, storageKey, altText: entry.altText, sortOrder, isPrimary, width: output.info.width, height: output.info.height },
      });
      await transaction.mediaAsset.update({ where: { id: asset.id }, data: { productId: product.id } });
      await transaction.auditLog.create({ data: { userId: actor.id, action: 'media_uploaded', entity: 'MediaAsset', entityId: asset.id, metadata: JSON.stringify({ storageKey, productSlug: entry.slug, source: 'attach-product-images-script' }) } });
    });
    created += 1;
  }

  console.log(`Image attach complete: ${created} created, ${skippedExisting} already attached, ${problems.length} problem(s).`);
  for (const problem of problems) console.log(`PROBLEM: ${problem}`);
}

main()
  .then(async () => { await prisma.$disconnect(); })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
