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
  const safetyCategory = categoryTree.find((category) => category.slug === 'is-guvenligi-malzemeleri');
  if (safetyCategory) {
    const constructionCategory = categoryTree.find((category) => category.slug === 'kaba-insaat-malzemesi');
    const otherCategories = categoryTree.filter((category) =>
      category !== safetyCategory && category !== constructionCategory,
    );
    categoryTree.splice(0, categoryTree.length, safetyCategory, ...(constructionCategory ? [constructionCategory] : []), ...otherCategories);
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