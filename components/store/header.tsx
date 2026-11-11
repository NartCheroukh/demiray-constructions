import { prisma } from '@/lib/prisma';
import { buildCategoryTree, type CategoryNode } from '@/lib/categories';
import HeaderNavigation from '@/components/store/header-navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getSiteContactSettings } from '@/lib/site-settings';
import LocaleText from '@/components/store/locale-text';

export default async function Header() {
  const [categories, session, settings] = await Promise.all([
    prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, slug: true, parentId: true, sortOrder: true, showInNavigation: true },
    }),
    getServerSession(authOptions),
    getSiteContactSettings(),
  ]);
  const categoryTree = buildCategoryTree(categories);

  function takeCategory(nodes: CategoryNode[], slug: string): CategoryNode | undefined {
    const index = nodes.findIndex((category) => category.slug === slug);
    if (index >= 0) return nodes.splice(index, 1)[0];
    for (const category of nodes) {
      const nested = takeCategory(category.children, slug);
      if (nested) return nested;
    }
  }

  const projectCategory = takeCategory(categoryTree, 'proje-yonetimi') ?? {
    id: 'navigation-project-management',
    name: 'Proje Yönetimi',
    slug: 'proje-yonetimi',
    parentId: null,
    sortOrder: 0,
    showInNavigation: true,
    children: [],
  };
  const expectedChildren = [
    { name: 'Mimari Tasarım', slug: 'mimari-tasarim' },
    { name: 'İç Mimari Tasarım', slug: 'ic-mimari-tasarim' },
  ];
  projectCategory.name = 'Proje Yönetimi';
  projectCategory.parentId = null;
  projectCategory.showInNavigation = true;
  projectCategory.children = expectedChildren.map(({ name, slug }, sortOrder) => {
    const existing = projectCategory.children.find((child) => child.slug === slug);
    return {
      id: existing?.id ?? `navigation-${slug}`,
      name,
      slug,
      parentId: projectCategory.id,
      sortOrder,
      showInNavigation: true,
      children: [],
    };
  });

  const safetyCategoryIndex = categoryTree.findIndex((category) => category.slug === 'is-guvenligi-ekipmanlari');
  const safetyCategory = safetyCategoryIndex >= 0 ? categoryTree.splice(safetyCategoryIndex, 1)[0] : undefined;
  categoryTree.unshift(projectCategory);
  if (safetyCategory) categoryTree.splice(1, 0, safetyCategory);

  return (
    <>
      <div className="top-strip">
        <div className="header-shell top-strip-content flex h-full items-center"><LocaleText>{settings.headerAnnouncement}</LocaleText></div>
      </div>
      <HeaderNavigation
        categories={categoryTree}
        accountUser={session?.user ? { name: session.user.name, role: session.user.role } : null}
        brandName={settings.brandName}
        brandSubtitle={settings.brandSubtitle}
      />
    </>
  );
}