import { prisma } from '@/lib/prisma';
import { buildCategoryTree } from '@/lib/categories';
import HeaderNavigation from '@/components/store/header-navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export default async function Header() {
  const [categories, session] = await Promise.all([
    prisma.category.findMany({
      where: { isActive: true, showInNavigation: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, slug: true, parentId: true, sortOrder: true, showInNavigation: true },
    }),
    getServerSession(authOptions),
  ]);
  const categoryTree = buildCategoryTree(categories);
  const canonicalSafetyCategory = categoryTree.find((category) => category.slug === 'is-guvenligi-ekipmanlar');
  const hardwareCategory = categoryTree.find((category) => category.slug === 'hirdavat');
  if (canonicalSafetyCategory && hardwareCategory) {
    hardwareCategory.children = hardwareCategory.children.filter(
      (category) => category.slug !== 'is-guvenligi-ekipmanlari',
    );
  }

  return (
    <>
      <div className="top-strip">
        <div className="header-shell flex h-full items-center">Türkiye genelinde hızlı teslimat&nbsp; · &nbsp;kaliteli inşaat malzemeleri</div>
      </div>
      <HeaderNavigation categories={categoryTree} accountUser={session?.user ? { name: session.user.name, role: session.user.role } : null} />
    </>
  );
}