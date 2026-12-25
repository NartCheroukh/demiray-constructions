'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { ArrowRight, Check, ChevronDown, ChevronRight, Globe2, Menu, ShoppingCart, UserRound, X } from 'lucide-react';
import { getCategoryHref, type CategoryNode } from '@/lib/categories';
import { signOut } from 'next-auth/react';
import { supportedLocales } from '@/lib/i18n-core';
import { useSiteLocale } from '@/components/store/site-locale-provider';
import LiquidGlass from '@/components/store/liquid-glass';
import './cart-badge.css';
import SmartSearch from '@/components/store/smart-search';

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
  const { translate } = useSiteLocale();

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
                <span>{translate(category.name)}</span>
                <ChevronRight size={11} />
              </button>
            ) : (
              <Link className="mega-category-link" href={getCategoryHref(nextPath)} onClick={onNavigate}>{translate(category.name)}</Link>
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


export default function HeaderNavigation({
  categories,
  cartQuantity = 0,
  accountUser,
  brandName,
  brandSubtitle,
}: {
  categories: CategoryNode[];
  cartQuantity?: number;
  accountUser: { name: string | null; role: string } | null;
  brandName: string;
  brandSubtitle: string;
}) {
  const pathname = usePathname();
  const headerRef = useRef<HTMLElement>(null);
  const languageRef = useRef<HTMLDivElement>(null);
  const languageTriggerRef = useRef<HTMLButtonElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const accountTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [activePath, setActivePath] = useState<string[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileActiveCategory, setMobileActiveCategory] = useState<string | null>(null);
  const [mobileActivePath, setMobileActivePath] = useState<string[]>([]);
  const [isScrolled, setIsScrolled] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [languageError, setLanguageError] = useState<string | null>(null);
  const { locale, activeLocales, loadingTranslations, changeLocale, translate, error: localeError } = useSiteLocale();
  const languages = supportedLocales.filter((language) => activeLocales.includes(language.code));

  useEffect(() => {
    const updateScrollState = () => setIsScrolled(window.scrollY > 12);
    updateScrollState();
    window.addEventListener('scroll', updateScrollState, { passive: true });
    return () => window.removeEventListener('scroll', updateScrollState);
  }, []);


  function closeMenus() {
    setActiveMenu(null);
    setActivePath([]);
    setMobileMenuOpen(false);
    setMobileActiveCategory(null);
    setMobileActivePath([]);
    setAccountOpen(false);
    setLanguageOpen(false);
  }

  useEffect(() => {
    setActiveMenu(null);
    setActivePath([]);
    setMobileMenuOpen(false);
    setMobileActiveCategory(null);
    setMobileActivePath([]);
    setAccountOpen(false);
    setLanguageOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (languageOpen) {
      languageRef.current?.querySelector<HTMLButtonElement>('[role="menuitemradio"][aria-checked="true"]')?.focus();
    }
  }, [languageOpen]);

  useEffect(() => {
    const close = () => {
      setActiveMenu(null);
      setActivePath([]);
      setMobileMenuOpen(false);
      setMobileActiveCategory(null);
      setMobileActivePath([]);
      setAccountOpen(false);
      setLanguageOpen(false);
    };
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (headerRef.current && !headerRef.current.contains(target)) {
        close();
        return;
      }
      if (!languageRef.current?.contains(target)) setLanguageOpen(false);
      if (!accountRef.current?.contains(target)) setAccountOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (languageRef.current?.contains(document.activeElement)) languageTriggerRef.current?.focus();
      else if (accountRef.current?.contains(document.activeElement)) accountTriggerRef.current?.focus();
      else if (mobileMenuOpen) mobileMenuTriggerRef.current?.focus();
      else if (document.activeElement?.closest('.mega-menu')) headerRef.current?.querySelector<HTMLButtonElement>('.nav-trigger[aria-expanded="true"]')?.focus();
      close();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  function toggleMenu(categoryId: string) {
    setLanguageOpen(false);
    setAccountOpen(false);
    setActivePath([]);
    setMobileMenuOpen(false);
    setActiveMenu((current) => current === categoryId ? null : categoryId);
  }

  const visibleCategories = categories.filter((category) => category.showInNavigation);

  return (
    <header className={isScrolled ? 'site-header is-scrolled' : 'site-header'} ref={headerRef}>
      <LiquidGlass className="header-glass">
        <div className="header-shell">
          <div className="site-header-row">
          <Link href="/" className="brand-lockup" aria-label="Demiraytedarik.com ana sayfa" onClick={closeMenus}>
            <span className="brand-mark brand-mark-header" aria-hidden="true">
              <Image src="/demiray-logo.svg" width={36} height={36} alt="" aria-hidden="true" />
            </span>
            <span>
              <span className="brand-name block">{brandName}</span>
              <span className="brand-subtitle block">{brandSubtitle}</span>
            </span>
          </Link>

          <nav className="desktop-categories" aria-label={translate('Ürün kategorileri')}>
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
                    <span className="nav-trigger-label">{translate(category.name)}</span><ChevronDown size={13} aria-hidden="true" />
                  </button>
                  <LiquidGlass className={isOpen ? 'mega-menu is-open' : 'mega-menu'} id={`menu-${category.id}`} aria-hidden={!isOpen}>
                    <div className="mega-menu-title">
                      <Link href={categoryHref} onClick={closeMenus}>{translate(category.name)}</Link>
                      <Link href={categoryHref} onClick={closeMenus}>{translate('Tümünü gör')}</Link>
                    </div>
                    <CategoryBranch
                      categories={category.children}
                      path={[category]}
                      activePath={activePath}
                      setActivePath={setActivePath}
                      onNavigate={closeMenus}
                    />
                    <Link className="mega-menu-footer" href={categoryHref} onClick={closeMenus}>
                      {translate('Tüm')} {translate(category.name)} {translate('kataloğu')} <ArrowRight size={11} />
                    </Link>
                  </LiquidGlass>
                </div>
              );
            })}
          </nav>

          <div className="header-actions">
            <button
              ref={mobileMenuTriggerRef}
              className="mobile-menu-toggle"
              type="button"
              aria-label={translate('Kategoriler')}
              aria-controls="mobile-categories"
              aria-expanded={mobileMenuOpen}
              onClick={() => {
                setActiveMenu(null);
                setActivePath([]);
                setAccountOpen(false);
                setLanguageOpen(false);
                setMobileMenuOpen((open) => !open);
              }}
            >
              {mobileMenuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </button>
            <SmartSearch />
            <Link className="header-icon header-cart" href="/sepet"
              aria-label={cartQuantity > 0 ? `${translate('Alışveriş sepeti')}, ${cartQuantity} ${translate('adet')}` : translate('Alışveriş sepeti')}>
              <ShoppingCart size={15} strokeWidth={1.5} aria-hidden="true" />
              <span className="header-cart-count" data-no-translate aria-live="polite" aria-atomic="true" dir="ltr">
                {cartQuantity > 0 ? cartQuantity : null}
              </span>
            </Link>
            <div className="language-switcher" ref={languageRef}>
              <button
                ref={languageTriggerRef}
                className="header-icon language-switcher-trigger"
                type="button"
                aria-label={translate('Dil seçimi')}
                aria-haspopup="menu"
                aria-controls="language-switcher-menu"
                aria-expanded={languageOpen}
                onClick={() => { setLanguageError(null); setAccountOpen(false); setActiveMenu(null); setMobileMenuOpen(false); setLanguageOpen((open) => !open); }}
              >
                <Globe2 size={15} strokeWidth={1.5} />
                <span>{locale.toUpperCase()}</span>{loadingTranslations && <span aria-live="polite">…</span>}
              </button>
              {languageOpen && (
                <LiquidGlass
                  className="language-switcher-menu"
                  id="language-switcher-menu"
                  role="menu"
                  aria-label={translate('Dil seçimi')}
                  onKeyDown={(event: React.KeyboardEvent<HTMLDivElement>) => {
                    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
                    const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'));
                    if (!options.length) return;
                    event.preventDefault();
                    const current = options.indexOf(document.activeElement as HTMLButtonElement);
                    const next = event.key === 'Home' ? 0
                      : event.key === 'End' ? options.length - 1
                        : (current + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
                    options[next]?.focus();
                  }}
                >
                  {languages.map((language) => (
                    <button
                      className="language-switcher-option"
                      type="button"
                      role="menuitemradio"
                      aria-checked={locale === language.code}
                      key={language.code}
                      onClick={() => {
                        setLanguageError(null);
                        setLanguageOpen(false);
                        languageTriggerRef.current?.focus();
                        void changeLocale(language.code)
                          .catch((cause: unknown) => {
                            setLanguageError(cause instanceof Error ? cause.message : 'Dil değiştirilemedi.');
                            setLanguageOpen(true);
                          });
                      }}
                    >
                      <span>{language.name}</span>
                      <span className="language-switcher-meta" aria-hidden="true">
                        <small>{language.code.toUpperCase()}</small>
                        {locale === language.code && <Check size={15} />}
                      </span>
                    </button>
                  ))}
                  {(languageError || localeError) && <p className="language-switcher-error" role="alert">{languageError || localeError}</p>}
                </LiquidGlass>
              )}
            </div>
            <div className="account-menu-wrap" ref={accountRef}>
              <button ref={accountTriggerRef} className="header-icon" type="button" aria-label={translate('Hesap menüsü')} aria-expanded={accountOpen} onClick={() => { setLanguageOpen(false); setActiveMenu(null); setMobileMenuOpen(false); setAccountOpen((open) => !open); }}><UserRound size={15} strokeWidth={1.5} /></button>
              {accountOpen && <LiquidGlass className="account-menu">
                {accountUser ? <>
                  <span className="account-menu-name">{accountUser.name ?? 'Hesabım'}</span>
                  <Link href={accountUser.role === 'CUSTOMER' ? '/hesabim' : '/admin'} onClick={() => setAccountOpen(false)}>{accountUser.role === 'CUSTOMER' ? 'Hesabım' : 'Yönetim Paneli'}</Link>
                  {accountUser.role === 'CUSTOMER' && <><Link href="/hesabim/siparisler" onClick={() => setAccountOpen(false)}>Siparişlerim</Link><Link href="/hesabim/favoriler" onClick={() => setAccountOpen(false)}>Favorilerim</Link></>}
                  <button type="button" onClick={() => signOut({ redirect: false, callbackUrl: '/' }).then(() => window.location.replace('/'))}>Çıkış Yap</button>
                </> : <><Link href="/giris" onClick={() => setAccountOpen(false)}>Giriş Yap</Link><Link href="/kayit" onClick={() => setAccountOpen(false)}>Kayıt Ol</Link></>}
              </LiquidGlass>}
            </div>
          </div>

          <SmartSearch mobile />
          </div>
          {mobileMenuOpen && (
            <nav id="mobile-categories" className="mobile-categories" aria-label={translate('Ürün kategorileri')}>
              {visibleCategories.map((category) => {
                const hasChildren = category.children.some((child) => child.showInNavigation);
                const expanded = mobileActiveCategory === category.id;
                const categoryHref = getCategoryHref([category]);

                return (
                  <section className="mobile-category" key={category.id}>
                    {hasChildren ? (
                      <>
                        <button
                          className="mobile-category-trigger"
                          type="button"
                          aria-expanded={expanded}
                          aria-controls={`mobile-category-${category.id}`}
                          onClick={() => {
                            setMobileActiveCategory((current) => current === category.id ? null : category.id);
                            setMobileActivePath([]);
                          }}
                        >
                          <span>{translate(category.name)}</span>
                          {expanded ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
                        </button>
                        {expanded && (
                          <div className="mobile-category-content" id={`mobile-category-${category.id}`}>
                            <Link className="mega-menu-title" href={categoryHref} onClick={closeMenus}>
                              {translate(category.name)} {translate('kataloğu')}
                            </Link>
                            <CategoryBranch
                              categories={category.children}
                              path={[category]}
                              activePath={mobileActivePath}
                              setActivePath={setMobileActivePath}
                              onNavigate={closeMenus}
                            />
                          </div>
                        )}
                      </>
                    ) : (
                      <Link className="mobile-category-trigger" href={categoryHref} onClick={closeMenus}>
                        <span>{translate(category.name)}</span>
                        <ChevronRight size={16} aria-hidden="true" />
                      </Link>
                    )}
                  </section>
                );
              })}
            </nav>
          )}
        </div>
      </LiquidGlass>
    </header>
  );
}
