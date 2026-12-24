import type { Locale } from './i18n-core';

type StorefrontCopy = {
  skip: string; searching: string; empty: string; unavailable: string;
  retry: string; failed: string; quantity: string; close: string; results: string;
};

export const storefrontCopy: Record<Locale, StorefrontCopy> = {
  tr: { skip:'İçeriğe geç', searching:'Aranıyor…', empty:'Ürün bulunamadı. Başka bir kelime deneyin.', unavailable:'Öneriler yüklenemedi. Aramak için Enter tuşuna basın.', retry:'Tekrar dene', failed:'İşlem tamamlanamadı. Lütfen tekrar deneyin.', quantity:'Miktar', close:'Kapat', results:'Tüm sonuçları gör' },
  en: { skip:'Skip to content', searching:'Searching…', empty:'No products found. Try another keyword.', unavailable:'Suggestions unavailable. Press Enter to search.', retry:'Try again', failed:'Could not complete the request. Please try again.', quantity:'Quantity', close:'Close', results:'View all results' },
  ar: { skip:'تخط إلى المحتوى', searching:'جارٍ البحث…', empty:'لم يتم العثور على منتجات. جرّب كلمة أخرى.', unavailable:'الاقتراحات غير متاحة. اضغط على Enter للبحث.', retry:'حاول مجدداً', failed:'تعذر إكمال الطلب. يرجى المحاولة مجدداً.', quantity:'الكمية', close:'إغلاق', results:'عرض جميع النتائج' },
  bs: { skip:'Pređi na sadržaj', searching:'Pretraživanje…', empty:'Nema proizvoda. Pokušajte s drugom riječi.', unavailable:'Prijedlozi nisu dostupni. Pritisnite Enter za pretragu.', retry:'Pokušajte ponovo', failed:'Zahtjev nije dovršen. Pokušajte ponovo.', quantity:'Količina', close:'Zatvori', results:'Svi rezultati' },
  hr: { skip:'Idi na sadržaj', searching:'Pretraživanje…', empty:'Nema proizvoda. Pokušajte s drugom riječi.', unavailable:'Prijedlozi nisu dostupni. Pritisnite Enter za pretraživanje.', retry:'Pokušajte ponovno', failed:'Zahtjev nije dovršen. Pokušajte ponovno.', quantity:'Količina', close:'Zatvori', results:'Svi rezultati' },
  sr: { skip:'Пређи на садржај', searching:'Претрага…', empty:'Нема производа. Покушајте с другом речи.', unavailable:'Предлози нису доступни. Притисните Enter за претрагу.', retry:'Покушајте поново', failed:'Захтев није довршен. Покушајте поново.', quantity:'Количина', close:'Затвори', results:'Сви резултати' },
  ro: { skip:'Sari la conținut', searching:'Se caută…', empty:'Nu am găsit produse. Încercați alt cuvânt.', unavailable:'Sugestiile nu sunt disponibile. Apăsați Enter pentru a căuta.', retry:'Reîncercați', failed:'Cererea nu a putut fi finalizată. Încercați din nou.', quantity:'Cantitate', close:'Închide', results:'Toate rezultatele' },
  de: { skip:'Zum Inhalt', searching:'Suche läuft…', empty:'Keine Produkte gefunden. Anderen Suchbegriff versuchen.', unavailable:'Vorschläge nicht verfügbar. Mit Enter suchen.', retry:'Erneut versuchen', failed:'Die Anfrage konnte nicht abgeschlossen werden. Bitte erneut versuchen.', quantity:'Menge', close:'Schließen', results:'Alle Ergebnisse' },
  fr: { skip:'Aller au contenu', searching:'Recherche…', empty:'Aucun produit trouvé. Essayez un autre mot.', unavailable:'Suggestions indisponibles. Appuyez sur Entrée pour rechercher.', retry:'Réessayer', failed:'La demande a échoué. Veuillez réessayer.', quantity:'Quantité', close:'Fermer', results:'Voir tous les résultats' },
};
