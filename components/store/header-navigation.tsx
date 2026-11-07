'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, ChevronDown, ChevronRight, Globe2, Menu, Search, ShoppingCart, UserRound, X } from 'lucide-react';
import type { CategoryNode } from '@/lib/categories';
import { signOut } from 'next-auth/react';
import { supportedLocales } from '@/lib/i18n';
import { useSiteLocale } from '@/components/store/site-locale-provider';

function CategoryBranch({
  categories,
  path,
  activePath,
  setActivePath,
  onNavigate,
}: {
  categories: CategoryNode[];
  path: CategoryNode[];
  activePath: string[];
  setActivePath: (update: (current: string[]) => string[]) => void;
  onNavigate: () => void;
}) {
  return (
    <div className={path.length === 1 ? 'mega-menu-sections' : 'mega-submenu'}>
      {categories.filter((category) => category.showInNavigation).map((category) => {
        const nextPath = [...path, category];
        const expanded = activePath[path.length - 1] === category.id;

        return (
          <section className="mega-menu-section" key={category.id}>
            {category.children.some((child) => child.showInNavigation) ? (
              <button
                className="mega-category-trigger"
                type="button"
                aria-expanded={expanded}
                onClick={() => setActivePath((current) => expanded ? current.slice(0, path.length - 1) : [...path.slice(1).map((item) => item.id), category.id])}
              >
                <span>{category.name}</span>
                <ChevronRight size={11} />
              </button>
            ) : (
              <Link className="mega-category-link" href={getCategoryHref(nextPath)} onClick={onNavigate}>{category.name}</Link>
            )}
            {expanded && category.children.length > 0 && (
              <CategoryBranch
                categories={category.children}
                path={nextPath}
                activePath={activePath}
                setActivePath={setActivePath}
                onNavigate={onNavigate}
              />
            )}
          </section>
        );
      })}
    </div>
  );
}

function getCategoryHref(path: CategoryNode[]) {
  if (
    path.length === 2 &&
    path[0].slug === 'proje-yonetimi' &&
    ['mimari-tasarim', 'ic-mimari-tasarim'].includes(path[1].slug)
  ) {
    return `/proje-yonetimi/${encodeURIComponent(path[1].slug)}`;
  }
  const slugs = path.map((category) => encodeURIComponent(category.slug));
  return `/kategori/${slugs.join('/')}`;
}

export default function HeaderNavigation({
  categories,
  accountUser,
  brandName,
  brandSubtitle,
}: {
  categories: CategoryNode[];
  accountUser: { name: string | null; role: string } | null;
  brandName: string;
  brandSubtitle: string;
}) {
  const pathname = usePathname();
  const headerRef = useRef<HTMLElement>(null);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [activePath, setActivePath] = useState<string[]>([]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [languageError, setLanguageError] = useState<string | null>(null);
  const { locale, changeLocale, error: localeError } = useSiteLocale();

  function closeMenus() {
    setActiveMenu(null);
    setActivePath([]);
    setMobileOpen(false);
    setAccountOpen(false);
    setLanguageOpen(false);
  }

  useEffect(() => {
    setActiveMenu(null);
    setActivePath([]);
    setMobileOpen(false);
    setAccountOpen(false);
    setLanguageOpen(false);
  }, [pathname]);

  useEffect(() => {
    const close = () => {
      setActiveMenu(null);
      setActivePath([]);
      setMobileOpen(false);
      setAccountOpen(false);
      setLanguageOpen(false);
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) close();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  function toggleMenu(categoryId: string) {
    setActivePath([]);
    setActiveMenu((current) => current === categoryId ? null : categoryId);
  }

  const visibleCategories = categories.filter((category) => category.showInNavigation);

  return (
    <header className="site-header" ref={headerRef}>
      <div className="header-shell">
        <div className="site-header-row">
          <Link href="/" className="brand-lockup" aria-label="Demiraytedarik.com ana sayfa" onClick={closeMenus}>
            <span className="brand-mark brand-mark-header" aria-hidden="true">
              <svg viewBox="0 0 36 36" role="img" focusable="false">
                <defs>
                  <linearGradient id="header-mark-gold" x1="5" y1="5" x2="31" y2="31" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#f3d98a" />
                    <stop offset=".52" stopColor="#d4b05a" />
                    <stop offset="1" stopColor="#9b7835" />
                  </linearGradient>
                </defs>
                <circle cx="18" cy="18" r="15.25" fill="#080807" stroke="url(#header-mark-gold)" strokeWidth=".8" />
                <path d="m8.3 25.7 8.15-14.2 8.6 14.2" fill="none" stroke="url(#header-mark-gold)" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" />
                <path d="m15.1 25.7 5.2-9.25 6.05 9.25m-3.15-4.8 2.85-4.1 3.1 8.9" fill="none" stroke="url(#header-mark-gold)" strokeWidth=".9" strokeLinecap="round" strokeLinejoin="round" />
                <path d="m14.7 17.8 2.2 1.15 2.4-1.35m3.05 2.7 1.75 1.05" fill="none" stroke="#f4dc9b" strokeOpacity=".78" strokeWidth=".55" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span>
              <span className="brand-name block">{brandName}</span>
              <span className="brand-subtitle block">{brandSubtitle}</span>
            </span>
          </Link>

          <nav className="desktop-categories" aria-label="Ürün kategorileri">
            {visibleCategories.map((category) => {
              const isOpen = activeMenu === category.id;
              const categoryHref = getCategoryHref([category]);
              return (
                <div className="nav-menu" key={category.id}>
                  <button
                    className={isOpen ? 'nav-trigger is-active' : 'nav-trigger'}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`menu-${category.id}`}
                    onClick={() => toggleMenu(category.id)}
                  >
                    {category.name}<ChevronDown size={10} aria-hidden="true" />
                  </button>
                  <div className={isOpen ? 'mega-menu is-open' : 'mega-menu'} id={`menu-${category.id}`} aria-hidden={!isOpen}>
                    <div className="mega-menu-title">
                      <Link href={categoryHref} onClick={closeMenus}>{category.name}</Link>
                      <Link href="/urunler" onClick={closeMenus}>Tümünü gör</Link>
                    </div>
                    <CategoryBranch
                      categories={category.children}
                      path={[category]}
                      activePath={activePath}
                      setActivePath={setActivePath}
                      onNavigate={closeMenus}
                    />
                    <Link className="mega-menu-footer" href={categoryHref} onClick={closeMenus}>
                      Tüm {category.name} kataloğu <ArrowRight size={11} />
                    </Link>
                  </div>
                </div>
              );
            })}
          </nav>

          <div className="header-actions">
            <form action="/urunler" className="header-search">
              <input name="q" placeholder="Ürün ara..." aria-label="Ürün ara" />
              <button type="submit" aria-label="Ara"><Search size={13} /></button>
            </form>
            <Link className="header-icon" href="/sepet" aria-label="Alışveriş sepeti"><ShoppingCart size={15} strokeWidth={1.5} /></Link>
            <div className="language-switcher">
              <button
                className="header-icon language-switcher-trigger"
                type="button"
                aria-label="Dil seçimi"
                aria-expanded={languageOpen}
                onClick={() => { setLanguageError(null); setLanguageOpen((open) => !open); }}
              >
                <Globe2 size={15} strokeWidth={1.5} />
                <span>{locale.toUpperCase()}</span>
              </button>
              {languageOpen && (
                <div className="language-switcher-menu" role="menu" aria-label="Dil seçimi">
                  {supportedLocales.map((language) => (
                    <button
                      className="language-switcher-option"
                      type="button"
                      role="menuitemradio"
                      aria-checked={locale === language.code}
                      key={language.code}
                      onClick={() => {
                        setLanguageError(null);
                        void changeLocale(language.code)
                          .then(() => setLanguageOpen(false))
                          .catch((cause: unknown) => setLanguageError(cause instanceof Error ? cause.message : 'Dil değiştirilemedi.'));
                      }}
                    >
                      <span>{language.name}</span>
                      <small>{language.code.toUpperCase()}</small>
                    </button>
                  ))}
                  {(languageError || localeError) && <p className="language-switcher-error" role="alert">{languageError || localeError}</p>}
                </div>
              )}
            </div>
            <div className="account-menu-wrap">
              <button className="header-icon" type="button" aria-label="Hesap menüsü" aria-expanded={accountOpen} onClick={() => setAccountOpen((open) => !open)}><UserRound size={15} strokeWidth={1.5} /></button>
              {accountOpen && <div className="account-menu">
                {accountUser ? <>
                  <span className="account-menu-name">{accountUser.name ?? 'Hesabım'}</span>
                  <Link href={accountUser.role === 'CUSTOMER' ? '/hesabim' : '/admin'} onClick={() => setAccountOpen(false)}>{accountUser.role === 'CUSTOMER' ? 'Hesabım' : 'Yönetim Paneli'}</Link>
                  {accountUser.role === 'CUSTOMER' && <><Link href="/hesabim/siparisler" onClick={() => setAccountOpen(false)}>Siparişlerim</Link><Link href="/hesabim/favoriler" onClick={() => setAccountOpen(false)}>Favorilerim</Link></>}
                  <button type="button" onClick={() => signOut({ callbackUrl: '/' })}>Çıkış Yap</button>
                </> : <><Link href="/giris" onClick={() => setAccountOpen(false)}>Giriş Yap</Link><Link href="/kayit" onClick={() => setAccountOpen(false)}>Kayıt Ol</Link></>}
              </div>}
            </div>
          </div>

          <button className="mobile-menu-toggle" type="button" aria-label={mobileOpen ? 'Menüyü kapat' : 'Menüyü aç'} aria-expanded={mobileOpen} onClick={() => { setMobileOpen((open) => !open); setActiveMenu(null); setActivePath([]); }}>
            {mobileOpen ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>
        {mobileOpen && (
          <nav className="mobile-categories" aria-label="Mobil ürün kategorileri">
            {visibleCategories.map((category) => {
              const isOpen = activeMenu === category.id;
              return (
                <div className="mobile-category" key={category.id}>
                  <button className="mobile-category-trigger" type="button" aria-expanded={isOpen} onClick={() => toggleMenu(category.id)}>
                    {category.name}<ChevronDown size={13} />
                  </button>
                  {isOpen && (
                    <div className="mobile-category-content">
                      <CategoryBranch categories={category.children} path={[category]} activePath={activePath} setActivePath={setActivePath} onNavigate={closeMenus} />
                      <Link className="mega-menu-footer" href={getCategoryHref([category])} onClick={closeMenus}>Tüm kategoriyi gör <ArrowRight size={11} /></Link>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        )}
      </div>
    </header>
  );
}
