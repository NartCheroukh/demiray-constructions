import { sizeRule, sizeCounts, vestSku } from '@/lib/workwear';
import { prisma } from '@/lib/prisma';
import SizePicker from '@/components/store/size-picker';
import { estimateLineUnit, isEstimateLine } from '@/lib/estimate-cart';
import { customerDefaults } from '@/lib/customer-defaults';
import { checkout } from '@/lib/checkout';
import OrderForm from './order-form';
import { formatPrice } from '@/lib/utils';
import { cartQuote } from '@/lib/cart-quote';
import QuoteRequestForm from '@/components/store/quote-request-form';
import Link from 'next/link';
import { getProductHref } from '@/lib/product-links';
import { ArrowRight, Trash2 } from 'lucide-react';
import { getCartForCurrentVisitor } from '@/lib/cart';
import { Prisma } from '@prisma/client';
import { removeCartItem, updateCartQuantity } from './actions';
import LocaleText from '@/components/store/locale-text';
import ResilientImage from '@/components/store/resilient-image';
import LocalizedPrice from '@/components/store/localized-price';
import { getEurSalePrice } from '@/lib/sale-currency';
import { cartUnitMatches, isStockUnitCompatible } from '@/lib/sale-unit';

export const metadata = { title: 'Sepetim', robots: { index: false, follow: false } };

export default async function CartPage() {
  const { cart, isCustomer } = await getCartForCurrentVisitor();
  const contact = await customerDefaults(isCustomer ? cart?.userId : null, true);
  const order = checkout(cart);
  const quote = cartQuote(cart);
  const items = cart?.items ?? [];
  const visibleRows = items.filter((item,i) => !sizeRule(item.product.sku) ||
    items.findIndex(row=>row.productId === item.productId) === i);
  const wearIds = visibleRows.filter(item => sizeRule(item.product.sku)).map(item => item.productId);
  const inventory = wearIds.length ? await prisma.productVariant.findMany({
    where: { productId: { in: wearIds }, isActive: true },
    select: { productId: true, name: true, stock: true },
  }) : [];
  const hasEstimates = items.some(item => isEstimateLine(item.unitSnapshot));
  const total = items.reduce((sum, item) => {
    if (!isStockUnitCompatible(item.product.unit, item.product.stockUnit) || !cartUnitMatches(item.product.unit, item.unitSnapshot) || item.product.sku.startsWith('DEV-') || !item.product.isActive || (item.variantId && !item.variant?.isActive)) return sum;
    const price = getEurSalePrice(item.product, item.variant);
    return price ? sum.plus(price.mul(item.quantity)) : sum;
  }, new Prisma.Decimal(0));
  const hasPricedItems = items.some((item) => isStockUnitCompatible(item.product.unit, item.product.stockUnit) && cartUnitMatches(item.product.unit, item.unitSnapshot) && item.product.isActive && !item.product.sku.startsWith('DEV-') && (!item.variantId || item.variant?.isActive) && getEurSalePrice(item.product, item.variant));

  return (
    <div className="customer-cart-page">
      <header className="customer-account-heading">
        <p className="eyebrow"><span />DEMİRAY ALIŞVERİŞ</p>
        <h1><LocaleText>Alışveriş Sepeti</LocaleText></h1>
        <p><span data-no-translate>{visibleRows.length}</span> <LocaleText>ürün satırı</LocaleText></p>
      </header>
      {items.length ? (
        <div className="customer-cart-layout">
          <section className="customer-cart-items" aria-label="Sepet ürünleri">
            {visibleRows.map((item) => {
              const rule = sizeRule(item.product.sku);
              if (rule) {
                const group = items.filter(row => row.productId === item.productId);
                const counts = sizeCounts(item.product.sku,group);
                const price = getEurSalePrice(item.product);
                const ids = group.map(row=>row.id);
                const amount = group.reduce((sum,row)=>sum+row.quantity,0);
                return <article className="wear-cart" key={ids.join(':')}>
                  <div className="wear-cart-title">
                    <Link href={getProductHref(item.product.slug)}><strong><LocaleText productName>{item.product.name}</LocaleText></strong></Link>
                    <form action={removeCartItem}>
                      <input type="hidden" name="id" value={item.id}/>
                      <button className="customer-cart-remove" type="submit" aria-label="Sepetten kaldır"><Trash2 size={16}/></button>
                    </form>
                  </div>
                  {counts && price && <p data-no-translate>{amount} <LocaleText>adet</LocaleText> · <LocalizedPrice value={price.mul(amount).toNumber()} currency="EUR"/></p>}
                  {!counts && <p className="cart-stock-warning">{item.product.sku === vestSku ? <LocaleText>Yelek için model, renk ve beden dağılımını yeniden seçin.</LocaleText> : <LocaleText>Sepetteki bedenleri yeniden seçin.</LocaleText>}</p>}
                  {counts && <p data-no-translate>
                    {rule.sizes.flatMap((size,i) => counts[i] ? [{size, quantity: counts[i]}] : []).map(({size, quantity},index) => (
                      <span key={size}>{index > 0 && ' · '}<bdi><LocaleText>{size}</LocaleText></bdi> × {quantity}</span>
                    ))}
                  </p>}
                  {price && item.product.isActive ? <details open={!counts}>
                    <summary className="wear-edit">{item.product.sku === vestSku ? <LocaleText>Model, renk ve bedenleri düzenle</LocaleText> : <LocaleText>Beden ve miktarı düzenle</LocaleText>}</summary>
                    <SizePicker productId={item.productId} sku={item.product.sku}
                    price={price.toNumber()} stock={item.product.stockQuantity} initial={counts ?? undefined}
                    inventory={inventory.filter(v=>v.productId===item.productId)} replaceIds={ids}/></details> : <p><LocaleText>Siparişe uygun değil</LocaleText></p>}
                </article>;
              }
              const requestedUnit = estimateLineUnit(item);
              const detailHref = getProductHref(item.product.slug) + (item.variantId ? '?variant=' + encodeURIComponent(item.variantId) : '');
              const unitPrice = getEurSalePrice(item.product, item.variant);
              const stock = item.variant?.stock ?? item.product.stockQuantity;
              const image = item.product.images.find((entry) => entry.isPrimary) ?? item.product.images[0];
              const itemSku = item.variant?.sku ?? item.product.sku;
              const canOrderUnit = isStockUnitCompatible(item.product.unit, item.product.stockUnit) && cartUnitMatches(item.product.unit, item.unitSnapshot);
              const availableForSale = Boolean(unitPrice) && canOrderUnit && item.product.isActive && !item.product.sku.startsWith('DEV-') && (!item.variantId || Boolean(item.variant?.isActive));

              return (
                <article className="customer-cart-item" key={item.id}>
                  <Link className="customer-cart-image" href={detailHref}>
                    <ResilientImage src={(item.product.sku==='CG-050' ? item.variant?.imageUrl : null) ?? image?.url ?? '/product-image-placeholder-dark.svg'} fallbackSrc="/product-image-placeholder-dark.svg" showFailure alt={item.product.name} fill sizes="96px" />
                  </Link>
                  <div className="customer-cart-product">
                    <Link href={detailHref}><strong><LocaleText productName>{item.product.name}</LocaleText></strong></Link>
                    <small>
                      {item.variant ? <>{item.product.variantType && <><LocaleText>{item.product.variantType}</LocaleText>: </>}<LocaleText>{item.variant.name}</LocaleText> · </> : null}
                      SKU: <span data-no-translate>{itemSku}</span> · {requestedUnit ? <LocaleText>{requestedUnit}</LocaleText> : !canOrderUnit ? <LocaleText>Birim veya stok doğrulanmalı</LocaleText> : availableForSale && unitPrice ? <><LocalizedPrice value={unitPrice.toNumber()} currency="EUR" /> / <LocaleText>{item.product.unit}</LocaleText></> : <LocaleText>Fiyat İçin Teklif Al</LocaleText>}
                    </small>
                    {canOrderUnit && (!item.product.isActive || item.quantity > stock) ? (
                      <span className="cart-stock-warning">
                        <LocaleText>Stok miktarı güncellenmeli</LocaleText> · <LocaleText>mevcut</LocaleText> <span data-no-translate>{stock}</span>
                      </span>
                    ) : null}
                    {!requestedUnit && !canOrderUnit && <span className="cart-stock-warning"><LocaleText>Satış veya stok birimi değişti; ürünü sepetten kaldırıp yeniden kontrol edin.</LocaleText></span>}
                  </div>
                  {(requestedUnit || canOrderUnit) && <form action={updateCartQuantity} className="cart-quantity-form">
                    <input type="hidden" name="id" value={item.id} />
                    <label><LocaleText>Miktar</LocaleText> (<LocaleText>{requestedUnit ?? item.unitSnapshot ?? 'adet'}</LocaleText>)<input name="quantity" type="number" min="1" max={requestedUnit ? 1000 : Math.min(1000, Math.max(stock, 1))} defaultValue={item.quantity} /></label>
                    <button className="admin-status-button" type="submit"><LocaleText>Güncelle</LocaleText></button>
                  </form>}
                  <strong className={requestedUnit ? 'customer-cart-line-total estimate-request' : 'customer-cart-line-total'}>{requestedUnit ? <LocaleText>Fiyat ve stok teyidi</LocaleText> : availableForSale && canOrderUnit && unitPrice ? <LocalizedPrice value={unitPrice.mul(item.quantity).toNumber()} currency="EUR" /> : canOrderUnit ? <LocaleText>Fiyat İçin Teklif Al</LocaleText> : <LocaleText>Siparişe uygun değil</LocaleText>}</strong>
                  <form action={removeCartItem}>
                    <input type="hidden" name="id" value={item.id} />
                    <button className="customer-cart-remove" type="submit" aria-label="Sepetten kaldır"><Trash2 size={15} /></button>
                  </form>
                </article>
              );
            })}
          </section>
          <aside className="customer-cart-summary">
            <p className="eyebrow"><span /><LocaleText>SEPET ÖZETİ</LocaleText></p>
            {hasPricedItems && <div><span><LocaleText>{hasEstimates ? 'Fiyatı onaylı ürünler' : 'Ara Toplam'}</LocaleText> · EUR</span><strong><LocalizedPrice value={total.toNumber()} currency="EUR" /></strong></div>}
            <p><LocaleText>Sipariş veya teklif talebiniz için şimdi ödeme alınmaz.</LocaleText></p>
            {order ? <a className="button-gold" href="#siparis">Siparişe Geç <ArrowRight size={14} /></a>
              : hasEstimates && quote ? <p role="status"><LocaleText>Bazı ürünlerin fiyatı ve stoğu teyit edilecek. Sepetinizin tamamı için teklif isteyebilirsiniz.</LocaleText></p>
              : <p role="alert">Sipariş için ürün seçeneklerini, fiyatı ve stok miktarını kontrol edin.</p>}
            {quote ? (
              <a className={hasEstimates ? 'button-gold' : 'cart-continue-link'} href="#teklif-iste"><LocaleText>Teklif İste</LocaleText> <ArrowRight size={14} /></a>
            ) : <p role="alert"><LocaleText>Teklif istemeden önce geçersiz ürünleri sepetten kaldırın.</LocaleText></p>}
            <Link className="cart-continue-link" href="/urunler"><LocaleText>Alışverişe Devam Et</LocaleText></Link>
          </aside>
          {order && <OrderForm contact={contact} digest={order.digest} total={formatPrice(order.total, 'EUR')} />}
          {quote && <section className="cart-quote-panel">
            <h2><LocaleText>Teklif İste</LocaleText></h2>
            <QuoteRequestForm contact={contact} productName="Sepet teklifi" digest={quote.digest} />
          </section>}
        </div>
      ) : (
        <section className="customer-cart-empty">
          <p><LocaleText>Sepetiniz şu anda boş.</LocaleText></p>
          <Link href="/urunler" className="button-gold"><LocaleText>Ürünleri İncele</LocaleText> <ArrowRight size={14} /></Link>
        </section>
      )}
    </div>
  );
}
