import { PrismaClient } from '@prisma/client';
import { slugify } from '../lib/utils';

const prisma = new PrismaClient();
const apply = process.argv.includes('--apply');

async function main() {
  const categories = await prisma.category.findMany({ select: { id: true, name: true, slug: true } });
  const used = new Set(categories.map((category) => category.slug));
  const changes = categories
    .map((category) => ({ ...category, next: slugify(category.slug) }))
    .filter((category) => category.next && category.next !== category.slug);

  for (const change of changes) {
    if (used.has(change.next)) {
      console.log(`SKIP (çakışma): "${change.slug}" -> "${change.next}"`);
      continue;
    }
    console.log(`${apply ? 'UPDATE' : 'DRY-RUN'}: "${change.slug}" -> "${change.next}"`);
    if (apply) {
      await prisma.category.update({ where: { id: change.id }, data: { slug: change.next } });
      used.add(change.next);
    }
  }
  if (!changes.length) console.log('Düzeltilecek slug yok.');
  if (!apply && changes.length) console.log('Uygulamak için --apply ekleyin.');
}

main().finally(() => prisma.$disconnect());
