import { buildCategoryTree, type CategoryNode } from '@/lib/categories';
import { getActiveCategoryRecords } from '@/lib/categories-server';
import HeaderNavigation from '@/components/store/header-navigation';
import { getCartQuantity } from '@/lib/cart';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getIstanbulOffice, getSiteContactSettings } from '@/lib/site-settings';
import { getPhoneHref } from '@/lib/contact-links';
import LocaleText from '@/components/store/locale-text';
import { Headset, Mail, MapPin } from 'lucide-react';

export default async function Header() {
  const sessionPromise = getServerSession(authOptions);
  const [categories, session, settings, cartQuantity] = await Promise.all([
    getActiveCategoryRecords(),
    sessionPromise,
    getSiteContactSettings({ useDefaultAddress: false }),
    sessionPromise.then(current => getCartQuantity(current?.user?.role === 'CUSTOMER' ? current.user.id : null)),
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
    { name: 'Maliyet Yönetimi', slug: 'maliyet-yonetimi' },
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

  const phone = settings.phoneContacts.find((contact) => contact.countryCode === 'TR' && contact.phone.trim())
    ?? settings.phoneContacts.find((contact) => contact.phone.trim());
  const email = settings.emails.find((value) => value.trim());
  const office = settings.offices.find((value) => value.address.trim());
  const location = office && getIstanbulOffice(office);

  return (
    <>
      <div className="top-strip">
        <div className="header-shell top-strip-content">
          <span className="top-strip-message"><LocaleText>{settings.headerAnnouncement}</LocaleText></span>
          <div className="top-strip-contacts">
            {phone && <a href={getPhoneHref(phone)}><Headset size={13} aria-hidden="true" /><bdi>{phone.phone}</bdi></a>}
            {email && <a className="top-strip-email" href={`mailto:${email}`}><Mail size={13} aria-hidden="true" /><bdi>{email}</bdi></a>}
            {office && (location
              ? <a className="top-strip-office" href={location.mapUrl} target="_blank" rel="noopener noreferrer" title={location.address}><MapPin size={13} aria-hidden="true" /><span>{office.address}</span></a>
              : <span className="top-strip-office" title={office.address}><MapPin size={13} aria-hidden="true" /><span>{office.address}</span></span>)}
          </div>
        </div>
      </div>
      <HeaderNavigation
        categories={categoryTree}
        cartQuantity={cartQuantity}
        accountUser={session?.user ? { name: session.user.name, role: session.user.role } : null}
        brandName={settings.brandName}
        brandSubtitle={settings.brandSubtitle}
      />
    </>
  );
}