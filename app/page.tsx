"use client";

import Image from "next/image";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Category = "الكل" | "الإكسسوارات" | "المكملات الغذائية" | "مستحضرات التجميل" | "الملابس والأحذية" | "المصاحف" | "أطقم الهدايا" | "الصدقة الجارية" | "هدايا قرآنية";
type Product = { id: string; variantId: string; name: string; category: Exclude<Category, "الكل">; price: number; oldPrice?: number; tag?: string; icon: string; image?: string; priceOnRequest?: boolean; description: string; stock: number; active: boolean };
type CartLine = { productId: string; qty: number };
type Page = "home" | "category" | "product" | "cart" | "checkout" | "success";

const initialProducts: Product[] = [];
const STORE_TIKTOK_URL = "https://www.tiktok.com/@seram_off";

const categories: { name: Exclude<Category, "الكل">; icon: string; tint: string }[] = [
  { name: "الإكسسوارات", icon: "✦", tint: "lavender" },
  { name: "المكملات الغذائية", icon: "✚", tint: "peach" },
  { name: "مستحضرات التجميل", icon: "✿", tint: "pink" },
  { name: "الملابس والأحذية", icon: "◇", tint: "lilac" },
  { name: "المصاحف", icon: "📖", tint: "lavender" },
  { name: "أطقم الهدايا", icon: "🎁", tint: "peach" },
  { name: "الصدقة الجارية", icon: "♡", tint: "pink" },
  { name: "هدايا قرآنية", icon: "📖", tint: "lilac" },
];

const wilayas = ["أدرار", "الشلف", "الأغواط", "أم البواقي", "باتنة", "بجاية", "بسكرة", "بشار", "البليدة", "البويرة", "تمنراست", "تبسة", "تلمسان", "تيارت", "تيزي وزو", "الجزائر", "الجلفة", "جيجل", "سطيف", "سعيدة", "سكيكدة", "سيدي بلعباس", "عنابة", "قالمة", "قسنطينة", "المدية", "مستغانم", "المسيلة", "معسكر", "ورقلة", "وهران", "البيض", "إليزي", "برج بوعريريج", "بومرداس", "الطارف", "تندوف", "تيسمسيلت", "الوادي", "خنشلة", "سوق أهراس", "تيبازة", "ميلة", "عين الدفلى", "النعامة", "عين تموشنت", "غرداية", "غليزان", "تيميمون", "برج باجي مختار", "أولاد جلال", "بني عباس", "عين صالح", "عين قزام", "تقرت", "جانت", "المغير", "المنيعة"];

const mushafGallery = Array.from({ length: 24 }, (_, index) => `/mushaf/mushaf-${String(index + 1).padStart(2, "0")}.jpg`);

const money = (value: number) => `${new Intl.NumberFormat("fr-DZ").format(value)} دج`;

function resolveProductImage(imageUrl?: string | null): string | undefined {
  if (!imageUrl) return undefined;

  // The catalogue records use /products/00.jpg ... /products/23.jpg,
  // while the committed image gallery is stored as /mushaf/mushaf-01.jpg ... -24.jpg.
  const match = imageUrl.match(/^\/products\/(\d{2})\.jpg$/i);
  if (!match) return imageUrl;

  const sourceIndex = Number(match[1]) + 1;
  if (sourceIndex < 1 || sourceIndex > 24) return imageUrl;

  return `/mushaf/mushaf-${String(sourceIndex).padStart(2, "0")}.jpg`;
}

export default function Home() {
  const [ready, setReady] = useState(false);
  const [page, setPage] = useState<Page>("home");
  const [language, setLanguage] = useState<"ar" | "fr">("ar");
  const [category, setCategory] = useState<Category>("الكل");
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [toast, setToast] = useState("");
  const [orderNumber, setOrderNumber] = useState("SE-10457");
  const [customer, setCustomer] = useState({ name: "", phone: "", wilaya: "", municipality: "", address: "", delivery: "home", note: "" });
  const [deliveryRates, setDeliveryRates] = useState<Array<{ wilaya_name: string; commune_name: string | null; territory_level: string; delivery_type: string; price_dzd: number }>>([]);
  const [whatsappPhone, setWhatsappPhone] = useState("");
  const [supportEmail, setSupportEmail] = useState("");

  useEffect(() => {
    const stored = window.localStorage.getItem("seam-cart");
    if (stored) { try { setCart(JSON.parse(stored) as CartLine[]); } catch { /* Ignore invalid cart data. */ } }
    const loadCloudProducts = async () => {
      try {
        const supabase = createClient();
        const [{ data: categoryRows, error: categoryError }, { data: rows, error }] = await Promise.all([
          supabase.from("categories").select("id,name").eq("active", true).order("sort_order"),
          supabase.from("products").select("id,name,description,category_id,active,created_at,product_variants(id,label,price_dzd,compare_at_price_dzd,stock,active,sort_order),product_images(image_url,sort_order)").eq("active", true).order("created_at", { ascending: false }),
        ]);
        if (categoryError) throw categoryError;
        if (error) throw error;
        const { data: settings } = await supabase.from("store_settings").select("whatsapp_phone,support_email").eq("id", 1).maybeSingle();
        if (settings) {
          setWhatsappPhone(settings.whatsapp_phone ?? "");
          setSupportEmail(settings.support_email ?? "");
        }
        const { data: rateRows, error: rateError } = await supabase
          .from("delivery_rates")
          .select("wilaya_name,commune_name,territory_level,delivery_type,price_dzd")
          .eq("provider_code", "zr_express");
        if (!rateError && rateRows) {
          setDeliveryRates(rateRows.map((row) => ({
            wilaya_name: row.wilaya_name,
            commune_name: row.commune_name ?? null,
            territory_level: row.territory_level,
            delivery_type: row.delivery_type,
            price_dzd: Number(row.price_dzd),
          })));
        }
        const categoryMap = new Map((categoryRows ?? []).map((item) => [item.id, item.name]));
        setProducts((rows ?? []).map((row) => {
          const variants = [...(row.product_variants ?? [])].filter((item) => item.active).sort((a, b) => a.sort_order - b.sort_order);
          const variant = variants[0];
          const images = [...(row.product_images ?? [])].sort((a, b) => b.sort_order - a.sort_order);
          const price = Number(variant?.price_dzd ?? 0);
          return {
            id: row.id,
            variantId: variant?.id ?? "",
            name: row.name,
            category: (categoryMap.get(row.category_id) || "الإكسسوارات") as Exclude<Category, "الكل">,
            price,
            oldPrice: variant?.compare_at_price_dzd == null ? undefined : Number(variant.compare_at_price_dzd),
            icon: "✦",
            image: resolveProductImage(images[0]?.image_url),
            priceOnRequest: !variant || price <= 0,
            description: row.description || "",
            stock: variant?.stock ?? -1,
            active: row.active,
          };
        }));
      } catch (error) {
        console.error("Could not load Séram catalogue from Supabase", error);
        setToast("تعذر تحميل المنتجات السحابية. تأكد من إعداد Supabase وتشغيل ترحيل قاعدة البيانات.");
      } finally {
        setReady(true);
      }
    };
    void loadCloudProducts();
  }, []);
  useEffect(() => { if (ready) { try { window.localStorage.setItem("seam-cart", JSON.stringify(cart)); } catch { /* Local cart storage may be full. */ } } }, [cart, ready]);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(""), 2600); return () => window.clearTimeout(timer); }, [toast]);

  const filtered = useMemo(() => products.filter((p) => p.active && (category === "الكل" || p.category === category) && p.name.toLowerCase().includes(query.toLowerCase())), [products, category, query]);
  const cartDetails = cart.map((line) => ({ ...line, product: products.find((p) => p.id === line.productId) })).filter((line): line is CartLine & { product: Product } => Boolean(line.product));
  const cartCount = cart.reduce((sum, line) => sum + line.qty, 0);
  const subtotal = cartDetails.reduce((sum, line) => sum + line.product.price * line.qty, 0);
  const selectedDeliveryType = customer.delivery === "office" ? "pickup-point" : "home";
  const availableMunicipalities = Array.from(new Set(
    deliveryRates
      .filter((rate) => rate.wilaya_name.trim() === customer.wilaya.trim() && rate.territory_level === "commune" && rate.commune_name)
      .map((rate) => String(rate.commune_name).trim())
      .filter(Boolean),
  )).sort((a, b) => a.localeCompare(b, "ar"));
  const selectedDeliveryRate =
    deliveryRates.find((rate) =>
      rate.wilaya_name.trim() === customer.wilaya.trim() &&
      rate.territory_level === "commune" &&
      rate.commune_name?.trim() === customer.municipality.trim() &&
      rate.delivery_type === selectedDeliveryType
    ) ??
    deliveryRates.find((rate) =>
      rate.wilaya_name.trim() === customer.wilaya.trim() &&
      rate.territory_level === "wilaya" &&
      rate.delivery_type === selectedDeliveryType
    );
  const deliveryFee = selectedDeliveryRate?.price_dzd ?? 0;
  const total = subtotal + deliveryFee;

  function addToCart(product: Product) {
    setCart((current) => {
      const exists = current.find((line) => line.productId === product.id);
      return exists ? current.map((line) => line.productId === product.id ? { ...line, qty: line.qty + 1 } : line) : [...current, { productId: product.id, qty: 1 }];
    });
    setToast("تمت إضافة المنتج إلى السلة");
  }
  function changeQty(id: string, delta: number) { setCart((current) => current.map((line) => line.productId === id ? { ...line, qty: Math.max(1, line.qty + delta) } : line)); }
  function removeLine(id: string) { setCart((current) => current.filter((line) => line.productId !== id)); }
  function openProduct(product: Product) { setSelectedProduct(product); setPage("product"); window.scrollTo({ top: 0, behavior: "smooth" }); }
  function chooseCategory(value: Category) { setCategory(value); setPage("category"); window.scrollTo({ top: 0, behavior: "smooth" }); }
  function showPage(value: Page) { setPage(value); window.scrollTo({ top: 0, behavior: "smooth" }); }
  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cartDetails.length === 0) { setToast("السلة فارغة"); return; }
    if (!customer.wilaya) { setToast("اختر الولاية لحساب رسوم التوصيل."); return; }
    if (!selectedDeliveryRate) { setToast("تعذر العثور على تعريفة ZR Express لهذه الولاية وطريقة الاستلام. يرجى التواصل مع المتجر قبل إرسال الطلب."); return; }
    try {
      const supabase = createClient();
      const orderItems = cartDetails.map((line) => ({
        product_id: line.product.id,
        variant_id: line.product.variantId,
        quantity: line.qty,
      }));
      if (orderItems.some((item) => !item.variant_id)) throw new Error("أحد المنتجات لا يحتوي على خيار شراء متاح حالياً.");
      const { data, error } = await supabase.rpc("place_order", {
        payload: {
          customer_name: customer.name,
          phone: customer.phone,
          wilaya: customer.wilaya,
          commune: customer.municipality,
          address: customer.address,
          delivery_provider: "zr_express",
          delivery_type: selectedDeliveryType,
          notes: [customer.delivery === "office" ? "طريقة الاستلام: مكتب التوصيل" : "طريقة الاستلام: توصيل للمنزل", customer.note.trim()].filter(Boolean).join(" — "),
          submission_key: crypto.randomUUID(),
          items: orderItems,
        },
      });
      if (error) throw error;
      const orderResult = data as { reference?: string } | null;
      setOrderNumber(String(orderResult?.reference ?? "SR-RECEIVED"));
      setCart([]);
      showPage("success");
    } catch (error) {
      console.error("Order submission failed", error);
      setToast(error instanceof Error ? error.message : "تعذر إرسال الطلب. حاول مرة أخرى.");
    }
  }

  const isFrench = language === "fr";
  const t = (ar: string, fr: string) => isFrench ? fr : ar;

  return (
    <main dir={isFrench ? "ltr" : "rtl"} className="app-shell">
      <div className="topline"><span>✦ {t("توصيل إلى 58 ولاية", "Livraison dans les 58 wilayas")}</span><i /> <span>▣ {t("الدفع عند الاستلام", "Paiement à la livraison")}</span><i /> <span>♢ {t("منتجات مختارة بعناية", "Sélection soigneuse")}</span></div>
      <header className="site-header">
        <button className="mobile-menu" aria-label="القائمة" onClick={() => showPage("category")}>☰</button>
        <button className="brand" onClick={() => showPage("home")} aria-label="Séram الرئيسية"><Image src="/seam-logo-purple.png" alt="Séram Store" width={156} height={48} priority /></button>
        <div className="search"><span>⌕</span><input aria-label={t("ابحث عن منتج", "Rechercher un produit")} value={query} onChange={(e) => { setQuery(e.target.value); setPage("category"); }} placeholder={t("ابحث عن منتج، فئة أو علامة تجارية...", "Rechercher un produit, une catégorie...")} /><button onClick={() => showPage("category")}>⌕</button></div>
        <div className="header-actions">
          <button className="lang-switch" onClick={() => setLanguage(isFrench ? "ar" : "fr")}>{isFrench ? "عربي" : "FR"}</button>
          <button aria-label="المفضلة" onClick={() => setToast(t("قائمة المفضلة ستتوفر بعد ربط الحسابات", "Les favoris seront disponibles après connexion."))}>♡</button>
          <button className="cart-action" onClick={() => showPage("cart")}>♧ <b>{cartCount}</b></button>
        </div>
      </header>
      <nav className="desktop-nav">
        <button className={page === "home" ? "active" : ""} onClick={() => showPage("home")}>{t("الرئيسية", "Accueil")}</button>
        <button onClick={() => chooseCategory("الكل")}>{t("جميع الفئات", "Toutes les catégories")}</button>
        <button onClick={() => { setCategory("الكل"); setQuery(""); showPage("category"); }}>{t("كل المنتجات", "Tous les produits")}</button>
        <button onClick={() => setToast(t("العروض ستُحدّث عند إدخال المنتجات الحقيقية", "Les offres seront mises à jour avec les vrais produits."))}>{t("العروض", "Promotions")}</button>
        <button onClick={() => document.querySelector(".site-footer")?.scrollIntoView({ behavior: "smooth" })}>{t("اتصل بنا", "Contact")}</button>
      </nav>

      {page === "home" && <>
        <section className="hero wrap" aria-label="Séram"><div className="hero-copy"><span className="eyebrow">SÉRAM STORE</span><h1>كل ما تحتاجه في مكان واحد</h1><p>اكتشف مجموعة مختارة من المنتجات التي تحتاجها، وتسوق بسهولة مع الدفع عند الاستلام داخل الجزائر.</p><button className="btn orange" onClick={() => chooseCategory("الكل")}>تسوّق الآن ←</button></div><div className="hero-art" aria-hidden="true"><div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" /><div className="hero-bag"><strong>Séram</strong><small>STORE</small></div></div></section>
        <section className="wrap section-block"><div className="section-heading"><div><span className="section-kicker">DISCOVER</span><h2>{t("تسوّق حسب الفئة", "Shop by category")} <i /></h2></div><button className="text-link" onClick={() => chooseCategory("الكل")}>{t("عرض جميع الفئات", "Voir tout")} ←</button></div><div className="category-grid">{categories.map((c) => {
          const categoryProduct = products.find((product) => product.active && product.category === c.name && product.image);
          const categoryLabel = isFrench ? ({"الإكسسوارات":"Accessoires","المكملات الغذائية":"Compléments","مستحضرات التجميل":"Cosmétiques","الملابس والأحذية":"Mode & chaussures","المصاحف":"Corans","أطقم الهدايا":"Coffrets cadeaux","الصدقة الجارية":"Sadaqa jariya","هدايا قرآنية":"Cadeaux coraniques"} as Record<string,string>)[c.name] : c.name;
          return <button key={c.name} className={`category-tile ${c.tint}`} onClick={() => chooseCategory(c.name)}>
            {categoryProduct?.image ? <span className="category-visual"><Image src={categoryProduct.image} alt="" fill sizes="(max-width: 600px) 44vw, 230px" unoptimized={!categoryProduct.image.startsWith("/")}/></span> : <span className="category-icon">{c.icon}</span>}
            <span className="category-copy"><strong>{categoryLabel}</strong><small>{t("اكتشف المجموعة", "Explorer la collection")} ↗</small></span>
          </button>;
        })}</div></section>
        <section className="wrap promo-grid"><article className="promo promo-orange"><div><h3>عروض مميزة</h3><p>اكتشف اختياراتنا الجديدة.</p><button onClick={() => chooseCategory("الكل")}>تسوّق الآن ←</button></div><span className="promo-symbol">S</span></article><article className="promo promo-purple"><div><h3>الأناقة تبدأ من هنا</h3><p>تصفح الملابس والأحذية.</p><button onClick={() => chooseCategory("الملابس والأحذية")}>اكتشف المجموعة ←</button></div><span className="promo-symbol">Séram</span></article></section>
        {products.some((p) => p.active) && <section className="wrap section-block home-products-section">
          <div className="section-heading"><div><span className="section-kicker">NEW ARRIVALS</span><h2>{t("وصل حديثاً", "Nouveautés")} <i /></h2></div><button className="text-link" onClick={() => chooseCategory("الكل")}>{t("عرض جميع المنتجات", "Voir tous les produits")} ←</button></div>
          <ProductGrid products={products.filter((p) => p.active).slice(0,8)} onOpen={openProduct} onAdd={addToCart} money={money} t={t}/>
        </section>}
        {products.some((p) => p.active && p.category === "المصاحف") && <section className="wrap section-block mushaf-featured"><div className="section-heading"><div><span className="section-kicker">QURAN COLLECTION</span><h2>{t("ركن المصاحف", "Collection Corans")} <i /></h2></div><button className="text-link" onClick={() => chooseCategory("المصاحف")}>{t("اكتشف المصاحف", "Découvrir")} ←</button></div><ProductGrid products={products.filter((p) => p.active && p.category === "المصاحف").slice(0,4)} onOpen={openProduct} onAdd={addToCart} money={money} t={t}/><p className="catalog-note">{t("تُستكمل الأسعار والتفاصيل قبل فتح الطلبات على هذه المنتجات.", "Les prix et détails seront ajoutés avant l’ouverture des commandes.")}</p></section>}
        <TrustStrip t={t}/>
      </>}

      {page === "category" && <section className="wrap inner-page"><div className="breadcrumb">{t("الرئيسية", "Accueil")} / {t("المتجر", "Boutique")}</div><div className="page-title-row"><div><span className="section-kicker">COLLECTIONS</span><h1>{category === "المصاحف" ? t("المصاحف", "Corans") : category === "الكل" ? t("كل المنتجات", "Tous les produits") : category}</h1></div><span className="result-count">{filtered.length} {t("منتجات", "produits")}</span></div><div className="filter-row"><div className="chips"><button className={category === "الكل" ? "selected" : ""} onClick={() => setCategory("الكل")}>{t("الكل", "Tout")}</button>{categories.map((c) => <button key={c.name} className={category === c.name ? "selected" : ""} onClick={() => setCategory(c.name)}>{isFrench ? ({"الإكسسوارات":"Accessoires","المكملات الغذائية":"Compléments","مستحضرات التجميل":"Cosmétiques","الملابس والأحذية":"Mode","المصاحف":"Corans"} as Record<string,string>)[c.name] : c.name}</button>)}</div><select aria-label="ترتيب المنتجات"><option>{t("الأكثر صلة", "Pertinence")}</option><option>{t("السعر: الأقل أولاً", "Prix croissant")}</option><option>{t("السعر: الأعلى أولاً", "Prix décroissant")}</option></select></div><ProductGrid products={filtered} onOpen={openProduct} onAdd={addToCart} money={money} t={t}/>{filtered.length===0 && <div className="empty-state">{t("لا توجد منتجات مطابقة. جرّب بحثاً آخر.", "Aucun produit trouvé. Essayez une autre recherche.")}</div>}{category === "المصاحف" && <section className="mushaf-photo-gallery"><div className="section-heading"><div><span className="section-kicker">PHOTO COLLECTION</span><h2>{t("صور المصاحف المرفقة", "Photos des Corans")}</h2></div><span className="result-count">24 صورة</span></div><div className="mushaf-gallery-grid">{mushafGallery.map((src, index) => <div className="mushaf-gallery-item" key={src}><Image src={src} alt={`صورة مصحف ${index + 1}`} fill sizes="(max-width: 600px) 44vw, 220px"/></div>)}</div></section>}</section>}

      {page === "product" && selectedProduct && <section className="wrap inner-page"><div className="breadcrumb"><button onClick={() => showPage("home")}>{t("الرئيسية", "Accueil")}</button> / {selectedProduct.category} / {selectedProduct.name}</div><div className="product-detail"><div className="detail-art">{selectedProduct.image ? <Image src={selectedProduct.image} alt={selectedProduct.name} fill sizes="(max-width: 900px) 100vw, 50vw" className="detail-product-image" unoptimized={!selectedProduct.image.startsWith("/")}/> : <div className="product-emoji large">{selectedProduct.icon}</div>}</div><div className="detail-info"><span className="section-kicker">{selectedProduct.category}</span><h1>{selectedProduct.name}</h1><div className="rating">★★★★★ <small>{t("تقييمات تجريبية غير منشورة", "Avis de démonstration")}</small></div><div className="detail-price">{selectedProduct.priceOnRequest ? t("السعر يحدد عند الطلب", "Prix sur demande") : money(selectedProduct.price)} {selectedProduct.oldPrice && <del>{money(selectedProduct.oldPrice)}</del>}</div><p>{selectedProduct.description}</p><div className="option-label">{t("الكمية", "Quantité")}</div><div className="quantity-control"><button onClick={() => setToast(t("حدد الكمية من السلة", "Modifiez la quantité dans le panier"))}>−</button><b>1</b><button onClick={() => setToast(t("تُزاد الكمية بعد الإضافة للسلة", "Augmentez la quantité après ajout au panier"))}>+</button></div><button className="btn primary full" disabled={selectedProduct.priceOnRequest} onClick={() => { addToCart(selectedProduct); showPage("cart"); }}>{selectedProduct.priceOnRequest ? t("السعر والتوفر قريباً", "Prix bientôt disponible") : t("أضف إلى السلة", "Ajouter au panier")} <span>♧</span></button><div className="detail-benefits"><span>✓ {t("الدفع عند الاستلام", "Paiement à la livraison")}</span><span>✓ {t("التوصيل داخل الجزائر", "Livraison en Algérie")}</span></div></div></div></section>}

      {page === "cart" && <section className="wrap inner-page"><div className="breadcrumb">{t("الرئيسية", "Accueil")} / {t("سلة التسوق", "Panier")}</div><div className="page-title-row"><div><span className="section-kicker">YOUR SELECTION</span><h1>{t("سلة التسوق", "Votre panier")}</h1></div><span className="result-count">{cartCount} {t("منتجات", "articles")}</span></div>{cartDetails.length===0 ? <div className="empty-state"><div className="empty-icon">♧</div><h3>{t("سلتك فارغة حالياً", "Votre panier est vide")}</h3><p>{t("اكتشف المنتجات وأضف ما يعجبك إلى سلتك.", "Découvrez nos produits et ajoutez vos favoris.")}</p><button className="btn primary" onClick={() => chooseCategory("الكل")}>{t("متابعة التسوق", "Continuer vos achats")}</button></div> : <div className="cart-layout"><div className="cart-lines">{cartDetails.map((line) => <div className="cart-line" key={line.productId}><div className="mini-product-art">{line.product.icon}</div><div className="cart-line-info"><strong>{line.product.name}</strong><small>{line.product.category}</small><b>{money(line.product.price)}</b></div><div className="qty-stepper"><button onClick={() => changeQty(line.productId,-1)}>−</button><b>{line.qty}</b><button onClick={() => changeQty(line.productId,1)}>+</button></div><button className="remove" onClick={() => removeLine(line.productId)}>×</button></div>)}</div><OrderSummary subtotal={subtotal} deliveryFee={deliveryFee} total={total} money={money} t={t} action={() => showPage("checkout")}/></div>}</section>}

      {page === "checkout" && <section className="wrap inner-page"><div className="breadcrumb">{t("السلة", "Panier")} / {t("إتمام الطلب", "Finaliser la commande")}</div><div className="page-title-row"><div><span className="section-kicker">CASH ON DELIVERY</span><h1>{t("إتمام الطلب", "Finaliser la commande")}</h1></div><span className="cod-pill">▣ {t("الدفع عند الاستلام", "Paiement à la livraison")}</span></div><div className="checkout-layout"><form className="checkout-form" onSubmit={submitOrder}><h3>{t("معلومات التوصيل", "Informations de livraison")}</h3><div className="form-grid"><label>{t("الاسم الكامل", "Nom complet")}<input required value={customer.name} onChange={(e)=>setCustomer({...customer,name:e.target.value})} placeholder={t("اكتب اسمك الكامل", "Votre nom complet")}/></label><label>{t("رقم الهاتف", "Téléphone")}<input required inputMode="tel" pattern="0[567][0-9]{8}" value={customer.phone} onChange={(e)=>setCustomer({...customer,phone:e.target.value})} placeholder="05 / 06 / 07 XX XX XX XX"/><small>يُقبل رقم جزائري يبدأ بـ 05 أو 06 أو 07</small></label><label>{t("الولاية", "Wilaya")}<select required value={customer.wilaya} onChange={(e)=>setCustomer({...customer,wilaya:e.target.value,municipality:""})}><option value="">{t("اختر الولاية", "Choisir la wilaya")}</option>{wilayas.map((w)=> <option key={w}>{w}</option>)}</select></label><label>{t("البلدية", "Commune")}{availableMunicipalities.length > 0 ? <select required value={customer.municipality} onChange={(e)=>setCustomer({...customer,municipality:e.target.value})}><option value="">{t("اختر البلدية", "Choisir la commune")}</option>{availableMunicipalities.map((commune)=> <option key={commune} value={commune}>{commune}</option>)}</select> : <input required value={customer.municipality} onChange={(e)=>setCustomer({...customer,municipality:e.target.value})} placeholder={t("اسم البلدية", "Nom de la commune")}/>}</label><label className="wide">{t("العنوان بالتفصيل", "Adresse détaillée")}<input required value={customer.address} onChange={(e)=>setCustomer({...customer,address:e.target.value})} placeholder={t("الحي، الشارع، رقم المنزل...", "Quartier, rue, numéro...")}/></label></div><h3>{t("طريقة الاستلام", "Mode de livraison")}</h3><div className="delivery-options"><label className={customer.delivery === "home" ? "chosen" : ""}><input type="radio" name="delivery" value="home" checked={customer.delivery==="home"} onChange={()=>setCustomer({...customer,delivery:"home"})}/><span>⌂</span><b>{t("توصيل للمنزل", "À domicile")}</b></label><label className={customer.delivery === "office" ? "chosen" : ""}><input type="radio" name="delivery" value="office" checked={customer.delivery==="office"} onChange={()=>setCustomer({...customer,delivery:"office"})}/><span>▤</span><b>{t("مكتب التوصيل", "Point relais")}</b></label></div><label className="notes-label">{t("ملاحظات (اختياري)", "Note (facultative)")}<textarea value={customer.note} onChange={(e)=>setCustomer({...customer,note:e.target.value})} rows={3} placeholder={t("أي معلومات إضافية حول الطلب...", "Informations complémentaires...")}/></label><button className="btn primary full" type="submit">{t("تأكيد الطلب", "Confirmer la commande")} <span>←</span></button><p className="form-note">لن يتم تحصيل أي مبلغ عبر الإنترنت. الدفع يكون عند استلام الطلب.</p>{customer.wilaya && !selectedDeliveryRate && <p className="form-note">لا توجد تعريفة ZR Express لهذه البلدية وطريقة الاستلام في الوقت الحالي، لذلك لن يُرسل الطلب حتى تتوفر تعريفة صحيحة.</p>}</form><OrderSummary subtotal={subtotal} deliveryFee={deliveryFee} total={total} money={money} t={t}/></div></section>}

      {page === "success" && <section className="wrap success-page"><div className="success-check">✓</div><span className="section-kicker">ORDER RECEIVED</span><h1>{t("تم استلام طلبك بنجاح!", "Votre commande est confirmée !")}</h1><p>{t("شكراً لثقتك في Séram. سنتواصل معك لتأكيد تفاصيل الطلب وموعد التوصيل.", "Merci pour votre confiance. Nous vous contacterons pour confirmer votre commande et la livraison.")}</p><div className="order-number"><small>{t("رقم الطلب", "Numéro de commande")}</small><strong>#{orderNumber}</strong></div><button className="btn primary" onClick={()=>showPage("home")}>{t("متابعة التسوق", "Continuer vos achats")} ←</button></section>}


      <footer className="site-footer"><div className="footer-top"><div className="footer-brand"><div className="footer-logo"><Image src="/seam-logo.png" alt="Séram Store" width={142} height={44} /></div><p>{t("كل ما تحتاجه في مكان واحد. تسوّق بسهولة وادفع عند الاستلام.", "Tout ce qu’il vous faut, au même endroit. Commandez facilement et payez à la livraison.")}</p></div><div><h4>{t("روابط سريعة", "Liens rapides")}</h4><button onClick={()=>showPage("home")}>{t("الرئيسية", "Accueil")}</button><button onClick={()=>chooseCategory("الكل")}>{t("المتجر", "Boutique")}</button><button onClick={()=>showPage("cart")}>{t("السلة", "Panier")}</button></div><div><h4>{t("خدمة العملاء", "Service client")}</h4><span>{t("سياسة الاستبدال والاسترجاع", "Échange et retour")}</span><span>{t("الشحن والتوصيل", "Livraison")}</span><span>{t("الأسئلة الشائعة", "FAQ")}</span>{whatsappPhone && <a className="footer-contact-link" href={`https://wa.me/${whatsappPhone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">{t("تواصل عبر واتساب", "Contact via WhatsApp")}</a>}{supportEmail && <a className="footer-contact-link" href={`mailto:${supportEmail}`}>{supportEmail}</a>}<a className="footer-contact-link" href={STORE_TIKTOK_URL} target="_blank" rel="noopener noreferrer">TikTok · @seram_off</a></div><div className="footer-news"><h4>{t("ابقَ على اطلاع", "Restez informé")}</h4><p>{t("العروض والمنتجات الجديدة قريباً.", "Offres et nouveautés bientôt.")}</p><div><input placeholder={t("بريدك الإلكتروني", "Votre e-mail")}/><button onClick={()=>setToast(t("سيتم تفعيل النشرة البريدية لاحقاً", "La newsletter sera activée plus tard."))}>←</button></div></div></div><div className="footer-bottom"><span>© 2026 Séram. {t("جميع الحقوق محفوظة", "Tous droits réservés")}</span><span>{t("الدفع عند الاستلام داخل الجزائر", "Paiement à la livraison en Algérie")}</span></div></footer>
      <div className="mobile-bottom"><button onClick={()=>showPage("home")}>⌂<small>{t("الرئيسية", "Accueil")}</small></button><button onClick={()=>chooseCategory("الكل")}>▦<small>{t("التصنيفات", "Catégories")}</small></button><button onClick={()=>showPage("cart")}>♧<small>{t("السلة", "Panier")} ({cartCount})</small></button></div>
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}

function ProductGrid({ products, onOpen, onAdd, money, t }: { products: Product[]; onOpen: (product: Product)=>void; onAdd: (product: Product)=>void; money: (n:number)=>string; t:(ar:string,fr:string)=>string }) {
  return <div className="product-grid">{products.map((p)=><article className="product-card" key={p.id}><button className="product-image" onClick={()=>onOpen(p)} aria-label={`${t("عرض", "Voir")} ${p.name}`}>{p.image ? <Image src={p.image} alt={p.name} fill sizes="(max-width: 600px) 46vw, 260px" className="catalog-product-image" unoptimized={!p.image.startsWith("/")}/> : <span className="product-emoji">{p.icon}</span>}{p.tag && <b className="product-tag">{p.tag}</b>}</button><div className="product-content"><small>{p.category}</small><button className="product-name" onClick={()=>onOpen(p)}>{p.name}</button><div className="product-price"><strong>{p.priceOnRequest ? t("السعر يحدد عند الطلب", "Prix sur demande") : money(p.price)}</strong>{p.oldPrice && <del>{money(p.oldPrice)}</del>}</div><button className="add-cart" disabled={p.priceOnRequest} onClick={()=>onAdd(p)}>{p.priceOnRequest ? t("قريباً", "Bientôt") : p.stock === 0 ? t("غير متوفر", "Indisponible") : t("أضف للسلة", "Ajouter au panier")} <span>＋</span></button></div></article>)}</div>;
}
function OrderSummary({ subtotal, deliveryFee, total, money, t, action }: { subtotal:number; deliveryFee:number; total:number; money:(n:number)=>string; t:(ar:string,fr:string)=>string; action?:()=>void }) {
  return <aside className="order-summary"><h3>{t("ملخص الطلب", "Résumé de la commande")}</h3><div><span>{t("مجموع المنتجات", "Sous-total")}</span><b>{money(subtotal)}</b></div><div><span>{t("رسوم التوصيل", "Livraison")}</span><b>{deliveryFee ? money(deliveryFee) : t("تُحدد لاحقاً", "À confirmer")}</b></div><div className="summary-total"><span>{t("المجموع", "Total")}</span><strong>{money(total)}*</strong></div><small>* {t("رسوم التوصيل حسب التعريفة المتزامنة مع ZR Express.", "Frais calculés selon le tarif synchronisé avec ZR Express.")}</small>{action && <button className="btn primary full" onClick={action}>{t("إتمام الطلب", "Passer la commande")} ←</button>}</aside>;
}
function TrustStrip({ t }: { t:(ar:string,fr:string)=>string }) {
  return <section className="wrap trust-strip"><div><b>⌁</b><span><strong>{t("توصيل داخل الجزائر", "Livraison en Algérie")}</strong><small>{t("حسب تغطية شركة التوصيل", "Selon la couverture du transporteur")}</small></span></div><div><b>▣</b><span><strong>{t("الدفع عند الاستلام", "Paiement à la livraison")}</strong><small>{t("ادفع عند وصول طلبك", "Payez à la réception")}</small></span></div><div><b>◇</b><span><strong>{t("منتجات مختارة", "Sélection soignée")}</strong><small>{t("تفاصيل واضحة لكل منتج", "Informations claires")}</small></span></div><div><b>☏</b><span><strong>{t("خدمة العملاء", "Service client")}</strong><small>{t("مساعدة عند الحاجة", "À votre écoute")}</small></span></div></section>;
}
