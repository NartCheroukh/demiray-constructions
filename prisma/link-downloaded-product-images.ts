import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const SYSTEM_ACTOR_EMAIL = 'nart@demiray.local';
const sourceDir = path.join(process.cwd(), 'public', 'uploads', 'products');
const mimeByFormat = new Map([
  ['jpeg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
]);

// file -> one or more product name(s); multiple names resolve ambiguous duplicate product names
type MappingEntry = { file: string; names: string[] };

const mappings: MappingEntry[] = [
  { file: 'kereste-5x5.jpg', names: ['Kereste 5x5'] },
  { file: 'kereste-10x10.jpg', names: ['Kereste 10x10'] },
  { file: 'membran.png', names: ['Membran'] },
  { file: 'nem-bariyeri.jpg', names: ['Nem Bariyeri'] },
  { file: 'kiremit.jpg', names: ['Kiremit'] },
  { file: 'baca-tuglasi.jpg', names: ['Baca Tuğlası'] },
  { file: 'tas-yunu.jpg', names: ['Taş Yünü'] },
  { file: 'eps.jpg', names: ['EPS'] },
  { file: 'xps.jpg', names: ['XPS'] },
  { file: 'fiber-sement.jpg', names: ['Fiber Sement'] },
  { file: 'sove.jpg', names: ['Söve'] },
  { file: 'fuga.png', names: ['Fuga'] },
  { file: 'seramik.png', names: ['Seramik'] },
  { file: 'kompozit.jpg', names: ['Kompozit'] },
  { file: 'alci-siva.jpg', names: ['Alçı Sıva'] },
  { file: 'kaba-alci.png', names: ['Kaba Alçı'] },
  { file: 'saten-alci.jpg', names: ['Saten Alçı'] },
  { file: 'bordex.jpg', names: ['Bordex'] },
  { file: 'dis-cephe-boyasi.jpg', names: ['Dış Cephe Boyası'] },
  { file: 'pis-su.jpg', names: ['Pis Su Malzemeleri'] },
  { file: 'temiz-su.webp', names: ['Temiz Su Malzemeleri'] },
  { file: 'altyapi-malzemeleri.jpg', names: ['Alt Yapı Malzemeleri'] },
  { file: 'elektrik-altyapi.webp', names: ['Elektrik Alt Yapı Malzemeleri'] },
  { file: 'pvc-dograma-cam.png', names: ['PVC Doğrama & Camlar'] },
  { file: 'aluminyum-dograma-cam.jpg', names: ['Alüminyum Doğrama & Camlar'] },
  { file: 'seramik-kaplama.png', names: ['Seramik Kaplama'] },
  { file: 'parke-kaplama.jpg', names: ['Parke Kaplama'] },
  { file: 'kaba-saten-kaplama.png', names: ['Kaba & Saten Kaplama'] },
  { file: 'tesisat-malzemeleri.webp', names: ['Tesisat Malzemeleri'] },
  { file: 'elektrik-tesisat-malzemeleri.webp', names: ['Elektrik Tesisat Malzemeleri'] },
  { file: 'mutfak.png', names: ['Mutfak'] },
  { file: 'kapilar.png', names: ['Kapılar'] },
  { file: 'dovme-celik-cekic-keskiler.jpeg', names: ['Dövme Çelik Çekiç & Keskiler'] },
  { file: 'kombine-anahtar-lokma.webp', names: ['Kombine Anahtar & Lokma Takımları'] },
  { file: 'manyetik-su-terazisi.jpg', names: ['Manyetik Profesyonel Su Terazileri'] },
  { file: '18v-komursuz-darbeli-matkap.png', names: ['18V Kömürsüz Akülü Darbeli Matkap & Vidalama'] },
  { file: 'sds-max-kirici-delici.jpg', names: ['Ağır Hizmet SDS-Max Kırıcı Delici'] },
  { file: 'avuc-taslama.jpg', names: ['Elektronik Hız Ayarlı Avuç Taşlama'] },
  { file: 'agir-yuk-celik-dubel.jpg', names: ['Gömlekli Ağır Yük Çelik Dübelleri'] },
  { file: 'epoksi-ankraj.jpg', names: ['Epoksi Ankraj Kimyasal Dübel Kartuşu'] },
  { file: '88-galvaniz-civata-somun.jpg', names: ['8.8 Kalite Galvanizli Cıvata & Somun Takımları'] },
  { file: 'muhendis-bareti.jpg', names: ['Çerçeveli Havalandırmalı Mühendis Bareti'] },
  { file: 's3-is-ayakkabisi.jpg', names: ['S3 SRC Kompozit Burunlu Su Geçirmez İş Ayakkabısı'] },
  { file: 'z-profil.jpg', names: ['Z Profil Galvanizli Çatı Aşığı'] },
  { file: 'c-profil.webp', names: ['C Profil Galvanizli Cephe Aşığı'] },
  { file: 'sigma-profil.jpg', names: ['Sigma Profil Güçlendirilmiş Aşık Sistemleri'] },
  { file: 'hea-heb-profilleri.jpg', names: ['HEA & HEB Geniş Başlıklı Çelik Kolon Profilleri'] },
  { file: 'ipe-npi-profilleri.jpeg', names: ['IPE & NPI Çelik Kiriş Profilleri'] },
  { file: 'npu-u-profilleri.jpeg', names: ['NPU Çelik U-Profilleri'] },
  { file: 'siyah-dkp-sac.jpg', names: ['Siyah & DKP Sıcak Haddelenmiş Saclar'] },
  { file: 'galvanizli-duz-sac.jpg', names: ['Sıcak Daldırma Galvanizli Düz Sac Levhalar'] },
  { file: 'gozyasi-baklavali-sac.webp', names: ['Gözyaşı & Baklavalı Kaydırmaz Çelik Saclar'] },
  { file: 'q188-q335-celik-hasir.png', names: ['Q188 - Q335 Donatılı Çelik Hasırlar'] },
];

function altTextFor(name: string) {
  return `${name} ürün görseli`;
}

async function main() {
  const actor = await prisma.user.findUniqueOrThrow({ where: { email: SYSTEM_ACTOR_EMAIL }, select: { id: true } });

  let imagesLinked = 0;
  let mediaAssetCreated = 0;
  let mediaAssetReused = 0;
  let productImageCreated = 0;
  let productImageReused = 0;
  const missingFiles: string[] = [];
  const productsNotFound: string[] = [];
  const unsupportedFiles: string[] = [];

  for (const entry of mappings) {
    const sourcePath = path.join(sourceDir, entry.file);
    if (!existsSync(sourcePath)) {
      missingFiles.push(entry.file);
      continue;
    }

    const products = await prisma.product.findMany({
      where: { name: { in: entry.names } },
      include: { images: { orderBy: { sortOrder: 'asc' } } },
    });

    if (products.length === 0) {
      productsNotFound.push(`${entry.file} -> ${entry.names.join(' / ')}`);
      continue;
    }

    const url = `/uploads/products/${entry.file}`;
    const storageKey = `products/${entry.file}`;
    const metadata = await sharp(sourcePath, { limitInputPixels: 40_000_000 })
      .metadata()
      .catch(() => null);
    if (!metadata) {
      unsupportedFiles.push(entry.file);
      continue;
    }
    const mimeType = metadata.format ? mimeByFormat.get(metadata.format) ?? `image/${metadata.format}` : 'application/octet-stream';
    const fileSize = statSync(sourcePath).size;

    for (const product of products) {
      let asset = await prisma.mediaAsset.findUnique({ where: { storageKey } });
      if (!asset) {
        asset = await prisma.mediaAsset.create({
          data: {
            storageKey,
            url,
            mimeType,
            width: metadata.width ?? 0,
            height: metadata.height ?? 0,
            fileSize,
            altText: altTextFor(product.name),
            uploadedById: actor.id,
            productId: product.id,
          },
        });
        mediaAssetCreated += 1;
      } else {
        mediaAssetReused += 1;
      }

      const existingImage = await prisma.productImage.findFirst({
        where: { productId: product.id, OR: [{ url }, { mediaAssetId: asset.id }] },
      });

      if (existingImage) {
        productImageReused += 1;
      } else {
        const hasExistingPrimary = product.images.some((img) => img.isPrimary);
        await prisma.productImage.create({
          data: {
            productId: product.id,
            mediaAssetId: asset.id,
            url,
            storageKey,
            altText: altTextFor(product.name),
            sortOrder: product.images.length,
            isPrimary: !hasExistingPrimary,
            width: metadata.width ?? null,
            height: metadata.height ?? null,
          },
        });
        productImageCreated += 1;
      }

      imagesLinked += 1;
    }
  }

  console.log('--- LINK RESULT ---');
  console.log(`imagesLinked:${imagesLinked}`);
  console.log(`mediaAssetCreated:${mediaAssetCreated}`);
  console.log(`mediaAssetReused:${mediaAssetReused}`);
  console.log(`productImageCreated:${productImageCreated}`);
  console.log(`productImageReused:${productImageReused}`);
  console.log(`missingFiles:${JSON.stringify(missingFiles)}`);
  console.log(`productsNotFound:${JSON.stringify(productsNotFound)}`);
  console.log(`unsupportedFiles:${JSON.stringify(unsupportedFiles)}`);
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
