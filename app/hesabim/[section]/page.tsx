import { retryDatabaseRead } from '@/lib/database-connection';
import AccountEditor from '@/components/store/account-editor';
import { statusLabels } from '@/lib/order-labels';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ProductCard, { productCardSelect } from '@/components/store/product-card';
import { updateCustomerProfile, saveCustomerAddress, deleteCustomerAddress, removeFavorite, changeCustomerPassword } from '@/app/hesabim/actions';
import { requireCustomer } from '@/lib/customer-access';
import { prisma } from '@/lib/prisma';
import LocaleText from '@/components/store/locale-text';
import LocalizedPrice from '@/components/store/localized-price';

const sections: Record<string, string> = { profil: 'Profilim', siparisler: 'Siparişlerim', adresler: 'Adreslerim', favoriler: 'Favorilerim', teklifler: 'Teklif Taleplerim', ayarlar: 'Hesap Ayarları' };

export default async function CustomerAccountSection(props: { params: Promise<{ section: string }> }) {
  const params = await props.params;
  const user = await requireCustomer();
  const title = Object.prototype.hasOwnProperty.call(sections, params.section) ? sections[params.section] : undefined;
  if (!title) notFound();
  const base = 'customer-account-page';

  if (params.section === 'ayarlar') return <div className={base}><AccountHeading title={title} /><section className="customer-account-section"><h2>Şifre Değiştir</h2><AccountEditor action={changeCustomerPassword} className="customer-account-form"><label className="account-form-wide">Mevcut Şifre<input name="currentPassword" type="password" autoComplete="current-password" required /></label><label>Yeni Şifre<input name="newPassword" type="password" minLength={10} autoComplete="new-password" required /></label><label>Şifre Tekrar<input name="confirmation" type="password" minLength={10} autoComplete="new-password" required /></label><button className="button-gold" type="submit">Şifreyi Güncelle</button></AccountEditor><p className="muted-copy">E-posta değişikliği için müşteri desteği üzerinden kimlik doğrulaması gerekir.</p></section></div>;

  if (params.section === 'profil') {
    const profile = await retryDatabaseRead(() => prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { name: true, firstName: true, lastName: true, email: true, phone: true, companyName: true } }));
    const [legacyFirstName = '', ...legacyLastName] = (profile.name ?? '').split(' ');
    const firstName = profile.firstName ?? legacyFirstName;
    const lastName = profile.lastName ?? legacyLastName.join(' ');
    return <div className={base}><AccountHeading title={title} /><AccountEditor action={updateCustomerProfile} className="customer-account-form"><label>Ad<input name="firstName" defaultValue={firstName} required /></label><label>Soyad<input name="lastName" defaultValue={lastName} required /></label><label>E-posta<input value={profile.email ?? ''} readOnly /></label><label>Telefon<input name="phone" type="tel" maxLength={24} defaultValue={profile.phone ?? ''} required /></label><label className="account-form-wide">Firma<input name="companyName" defaultValue={profile.companyName ?? ''} /></label><button className="button-gold" type="submit">Profili Kaydet</button></AccountEditor></div>;
  }
  if (params.section === 'adresler') {
    const addresses = await retryDatabaseRead(() => prisma.address.findMany({ where: { userId: user.id }, orderBy: [{ isDefault: 'desc' }, { id: 'desc' }],
      select: { id: true, label: true, firstName: true, lastName: true, phone: true, city: true, district: true,
        neighborhood: true, addressLine1: true, postalCode: true, company: true, taxOffice: true, taxNumber: true,
        isDefault: true, isDefaultBilling: true },
    })).catch((error: unknown) => {
      console.error('Address list failed', error && typeof error === 'object' && 'code' in error ? error.code : 'unknown');
      return null;
    });
    if (!addresses) return <div className={base}><AccountHeading title={title} /><p role="alert">Adresler yüklenemedi. <Link href="/hesabim/adresler?retry=1" prefetch={false}>Tekrar deneyin</Link></p></div>;
    return <div className={base}><AccountHeading title={title} /><details className="customer-address-create"><summary>Yeni Adres Ekle</summary><AddressForm action={saveCustomerAddress} /></details><div className="customer-address-grid">{addresses.map((address) => <article className="customer-address-card" key={address.id}><header><strong>{address.label}</strong>{address.isDefault && <span>TESLİMAT</span>}{address.isDefaultBilling && <span>FATURA</span>}</header><p>{address.firstName} {address.lastName}<br />{address.addressLine1}<br />{address.district}, {address.city} {address.postalCode}</p><details><summary>Düzenle</summary><AddressForm action={saveCustomerAddress} address={address} /></details><AccountEditor action={deleteCustomerAddress}><input type="hidden" name="id" value={address.id} /><button className="text-action" type="submit">Adresi Sil</button></AccountEditor></article>)}</div></div>;
  }
  if (params.section === 'siparisler') {
    const orders = await prisma.order.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, include: { payment: true } });
    return <div className={base}><AccountHeading title={title} /><div className="customer-order-list">{orders.map((order) => <Link className="customer-order-row" href={`/hesabim/siparisler/${order.id}`} key={order.id}><span><strong>{order.orderNumber}</strong><small>{order.createdAt.toLocaleDateString('tr-TR')} · <LocaleText>{statusLabels[order.status]}</LocaleText> · <LocaleText>Ödeme:</LocaleText> <LocaleText>{order.payment?.status ?? (order.status === 'ODENDI' ? 'Ödendi' : order.status === 'ODEME_BEKLENIYOR' ? 'Bekleniyor' : 'Bilgi yok')}</LocaleText></small></span><strong><LocalizedPrice value={order.total} currency={order.currencyCode} /></strong></Link>)}{!orders.length && <p className="customer-empty-state"><LocaleText>Siparişiniz bulunmuyor.</LocaleText></p>}</div></div>;
  }
  if (params.section === 'favoriler') {
    const wishlist = await prisma.wishlist.findUnique({
      where: { userId: user.id },
      select: {
        items: {
          select: {
            id: true,
            product: { select: productCardSelect },
          },
        },
      },
    });
    return <div className={base}><AccountHeading title={title} /><div className="product-grid">{wishlist?.items.filter((item) => item.product.isActive).map(({ product }) => <div key={product.id}><ProductCard product={product} /><form action={removeFavorite} className="favorite-remove"><input type="hidden" name="productId" value={product.id} /><button className="text-action" type="submit"><LocaleText>Favorilerden Kaldır</LocaleText></button></form></div>)}</div>{!wishlist?.items.length && <p className="customer-empty-state"><LocaleText>Henüz favori ürün eklemediniz.</LocaleText></p>}</div>;
  }
  const quotes = await prisma.quoteRequest.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
  return <div className={base}><AccountHeading title={title} /><div className="customer-order-list">{quotes.map((quote) => <article className="customer-order-row" key={quote.id}><span><strong><LocaleText>{quote.productName}</LocaleText></strong><small>{quote.createdAt.toLocaleDateString('tr-TR')}{!quote.id.startsWith('cart-') && <> · {quote.requestedQty} <LocaleText>adet</LocaleText></>} · <LocaleText>{quote.status}</LocaleText></small>{quote.id.startsWith('cart-') && <small className="admin-quote-description">{quote.description}</small>}</span><span>{quote.company ?? 'Bireysel'}</span></article>)}{!quotes.length && <p className="customer-empty-state"><LocaleText>Teklif talebiniz bulunmuyor.</LocaleText></p>}</div></div>;
}

function AccountHeading({ title }: { title: string }) { return <header className="customer-account-heading"><p className="eyebrow"><span /><LocaleText>HESABIM</LocaleText></p><h1><LocaleText>{title}</LocaleText></h1></header>; }

function AddressForm({ action, address }: { action: (formData: FormData) => Promise<string | undefined>; address?: { id: string; label: string; firstName: string; lastName: string; phone: string | null; city: string; district: string; neighborhood: string | null; addressLine1: string; postalCode: string | null; company: string | null; taxOffice: string | null; taxNumber: string | null; isDefault: boolean; isDefaultBilling: boolean } }) {
  return <AccountEditor action={action} className="customer-account-form customer-address-form">{address && <input type="hidden" name="id" value={address.id} />}<label>Adres Başlığı<input name="label" defaultValue={address?.label} required /></label><label>Ad<input name="firstName" defaultValue={address?.firstName} required /></label><label>Soyad<input name="lastName" defaultValue={address?.lastName} required /></label><label>Telefon<input name="phone" type="tel" maxLength={24} defaultValue={address?.phone ?? ''} required /></label><label>İl<input name="city" defaultValue={address?.city} required /></label><label>İlçe<input name="district" defaultValue={address?.district} required /></label><label>Mahalle<input name="neighborhood" defaultValue={address?.neighborhood ?? ''} /></label><label>Posta Kodu<input name="postalCode" defaultValue={address?.postalCode ?? ''} /></label><label className="account-form-wide">Açık Adres<textarea name="addressLine1" defaultValue={address?.addressLine1} required minLength={8} /></label><label>Firma<input name="company" defaultValue={address?.company ?? ''} /></label><label>Vergi Dairesi<input name="taxOffice" defaultValue={address?.taxOffice ?? ''} /></label><label>Vergi Numarası<input name="taxNumber" defaultValue={address?.taxNumber ?? ''} /></label><label className="account-check"><input type="checkbox" name="isDefault" defaultChecked={address?.isDefault} /> Varsayılan teslimat</label><label className="account-check"><input type="checkbox" name="isDefaultBilling" defaultChecked={address?.isDefaultBilling} /> Varsayılan fatura</label><button className="button-gold" type="submit">{address ? 'Adresi Kaydet' : 'Adres Oluştur'}</button></AccountEditor>;
}
