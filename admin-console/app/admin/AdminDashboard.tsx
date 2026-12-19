"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Category = { id: string; name: string; slug: string };
type Product = { id: string; name: string; description: string; price: number; compare_at_price: number | null; stock: number | null; image_url: string | null; active: boolean; category_id: string | null; created_at: string; variant_id: string | null };
type OrderItem = { product_name: string; variant_label: string; quantity: number; unit_price_dzd: number; line_total_dzd: number };
type Order = { id: string; reference: string; customer_name: string; phone: string; wilaya: string; commune: string; address: string; notes: string; subtotal_dzd: number; delivery_fee_dzd: number; total_dzd: number; status: string; created_at: string; order_items: OrderItem[] };

type Tab = "overview" | "products" | "orders" | "shipping";
const STORE_URL = process.env.NEXT_PUBLIC_STORE_URL || "https://seram-store.vercel.app";
const money = (value: number) => `${new Intl.NumberFormat("fr-DZ").format(value)} دج`;
const orderStatuses = [
  { value: "new", label: "طلب جديد" },
  { value: "confirmed", label: "تم التأكيد" },
  { value: "preparing", label: "قيد التحضير" },
  { value: "shipped", label: "قيد التوصيل" },
  { value: "delivered", label: "تم التسليم" },
  { value: "cancelled", label: "ملغى" },
];

export default function AdminDashboard({ adminRole, adminEmail }: { adminRole: string; adminEmail: string }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<Tab>("overview");
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [syncingZR, setSyncingZR] = useState(false);
  const [zrWilayaCount, setZrWilayaCount] = useState<number | null>(null);
  const [zrCommuneCount, setZrCommuneCount] = useState<number | null>(null);
  const [zrRateCount, setZrRateCount] = useState<number | null>(null);
  const [zrSyncedAt, setZrSyncedAt] = useState<string | null>(null);
  const [testingWorld, setTestingWorld] = useState(false);
  const [worldConnection, setWorldConnection] = useState<{ checkedAt: string; wilayaCount: number | null } | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVariantId, setEditingVariantId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", category_id: "", price: "", compare_at_price: "", stock: "", description: "" });

  async function refreshData() {
    setLoading(true);
    const [{ data: categoryRows, error: categoryError }, { data: productRows, error: productError }, { data: orderRows, error: orderError }] = await Promise.all([
      supabase.from("categories").select("id,name,slug").eq("active", true).order("sort_order"),
      supabase.from("products").select("id,name,description,category_id,active,created_at,product_variants(id,label,price_dzd,compare_at_price_dzd,stock,active,sort_order),product_images(image_url,sort_order)").order("created_at", { ascending: false }),
      supabase.from("orders").select("id,reference,customer_name,phone,wilaya,commune,address,notes,subtotal_dzd,delivery_fee_dzd,total_dzd,status,created_at,order_items(product_name,variant_label,quantity,unit_price_dzd,line_total_dzd)").order("created_at", { ascending: false }).limit(100),
    ]);
    if (categoryError || productError || orderError) {
      setNotice(categoryError?.message || productError?.message || orderError?.message || "تعذر تحميل بيانات المتجر.");
    } else {
      setCategories((categoryRows ?? []) as Category[]);
      setProducts((productRows ?? []).map((row: any) => {
        const variants = [...(row.product_variants ?? [])].sort((a: any, b: any) => Number(b.active) - Number(a.active) || a.sort_order - b.sort_order);
        const variant = variants[0];
        const images = [...(row.product_images ?? [])].sort((a: any, b: any) => b.sort_order - a.sort_order);
        return {
          id: row.id, name: row.name, description: row.description ?? "", category_id: row.category_id,
          price: Number(variant?.price_dzd ?? 0), compare_at_price: variant?.compare_at_price_dzd == null ? null : Number(variant.compare_at_price_dzd),
          stock: variant?.stock ?? null, image_url: images[0]?.image_url ?? null, active: Boolean(row.active),
          created_at: row.created_at, variant_id: variant?.id ?? null,
        } as Product;
      }));
      setOrders((orderRows ?? []) as Order[]);
      if (!form.category_id && categoryRows?.[0]) setForm((current) => ({ ...current, category_id: categoryRows[0].id }));
    }
    setLoading(false);
  }

  useEffect(() => { void refreshData(); /* initial cloud load */ }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const activeProducts = products.filter((product) => product.active).length;
  const newOrders = orders.filter((order) => order.status === "new").length;
  const revenue = orders.filter((order) => order.status !== "cancelled").reduce((sum, order) => sum + Number(order.total_dzd), 0);
  const categoryCounts = useMemo(() => categories.map((category) => ({ ...category, count: products.filter((product) => product.category_id === category.id).length })), [categories, products]);

  async function handleImage(event: ChangeEvent<HTMLInputElement>) {
    setImageFile(event.target.files?.[0] ?? null);
  }

  async function addProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setNotice("");
    try {
      if (!form.name.trim() || !form.category_id) throw new Error("أدخل اسم المنتج واختر التصنيف.");
      const price = Number(form.price);
      if (!Number.isInteger(price) || price <= 0) throw new Error("أدخل سعراً صحيحاً بالدينار الجزائري.");
      const compareAt = form.compare_at_price ? Number(form.compare_at_price) : null;
      if (compareAt !== null && (!Number.isInteger(compareAt) || compareAt < price)) throw new Error("سعر ما قبل التخفيض يجب أن يكون أكبر من أو يساوي السعر الحالي.");
      const stock = form.stock === "" ? null : Number(form.stock);
      if (stock !== null && (!Number.isInteger(stock) || stock < 0)) throw new Error("قيمة المخزون غير صحيحة.");

      let imageUrl: string | null = null;
      if (imageFile) {
        if (!imageFile.type.startsWith("image/")) throw new Error("الملف المختار ليس صورة.");
        if (imageFile.size > 5 * 1024 * 1024) throw new Error("الحد الأقصى للصورة 5 ميغابايت.");
        const extension = imageFile.name.split(".").pop()?.toLowerCase() || "jpg";
        const path = `products/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from("seram-products").upload(path, imageFile, { upsert: false, contentType: imageFile.type });
        if (uploadError) throw uploadError;
        imageUrl = supabase.storage.from("seram-products").getPublicUrl(path).data.publicUrl;
      }

      let productId = editingId;
      const productPayload = {
        name: form.name.trim(), description: form.description.trim(), short_description: form.description.trim().slice(0, 240),
        category_id: form.category_id, updated_at: new Date().toISOString(),
      };
      if (productId) {
        const { error } = await supabase.from("products").update(productPayload).eq("id", productId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from("products").insert({
          ...productPayload, slug: `product-${crypto.randomUUID().slice(0, 12)}`, active: false, featured: false,
        }).select("id").single();
        if (error) throw error;
        productId = data.id;
      }

      const variantPayload = { label: "الافتراضي", price_dzd: price, compare_at_price_dzd: compareAt, stock, active: true, sort_order: 0 };
      if (editingVariantId) {
        const { error } = await supabase.from("product_variants").update(variantPayload).eq("id", editingVariantId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("product_variants").insert({ ...variantPayload, product_id: productId });
        if (error) throw error;
      }
      if (imageUrl) {
        const { error } = await supabase.from("product_images").insert({ product_id: productId, image_url: imageUrl, alt_text: form.name.trim(), sort_order: Date.now() });
        if (error) throw error;
      }

      setForm({ name: "", category_id: categories[0]?.id ?? "", price: "", compare_at_price: "", stock: "", description: "" });
      setImageFile(null);
      setEditingId(null);
      setEditingVariantId(null);
      setNotice(editingId ? "تم تحديث المنتج في قاعدة البيانات." : "تم حفظ المنتج كمسودة. انشره بعد مراجعة معلوماته.");
      await refreshData();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "تعذر إضافة المنتج.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleProduct(product: Product) {
    const { error } = await supabase.from("products").update({ active: !product.active, updated_at: new Date().toISOString() }).eq("id", product.id);
    setNotice(error ? error.message : product.active ? "تم إخفاء المنتج." : "تم نشر المنتج.");
    if (!error) await refreshData();
  }

  function editProduct(product: Product) {
    setEditingId(product.id);
    setEditingVariantId(product.variant_id);
    setForm({
      name: product.name,
      category_id: product.category_id ?? categories[0]?.id ?? "",
      price: String(product.price),
      compare_at_price: product.compare_at_price == null ? "" : String(product.compare_at_price),
      stock: product.stock == null ? "" : String(product.stock),
      description: product.description,
    });
    setImageFile(null);
    setTab("products");
    setNotice("عدّل البيانات ثم احفظ التغييرات.");
  }

  async function deleteProduct(product: Product) {
    if (!window.confirm(`هل تريد حذف «${product.name}»؟`)) return;
    const { error } = await supabase.from("products").delete().eq("id", product.id);
    setNotice(error ? error.message : "تم حذف المنتج.");
    if (!error) await refreshData();
  }

  async function updateOrderStatus(orderId: string, status: string) {
    const { error } = await supabase.from("orders").update({ status, updated_at: new Date().toISOString() }).eq("id", orderId);
    setNotice(error ? error.message : "تم تحديث حالة الطلب.");
    if (!error) await refreshData();
  }

  async function syncZRExpressRates() {
    setSyncingZR(true);
    setNotice("");
    try {
      const response = await fetch("/api/shipping/zr/sync-rates", { method: "POST" });
      const result = await response.json();
      if (!response.ok || !result?.ok) {
        throw new Error(result?.error || "تعذر مزامنة أسعار ZR Express.");
      }
      setZrWilayaCount(Number(result.wilayaCount ?? 0));
      setZrCommuneCount(Number(result.communeCount ?? 0));
      setZrRateCount(Number(result.rateCount ?? 0));
      setZrSyncedAt(String(result.syncedAt ?? new Date().toISOString()));
      setNotice(`تم تحديث أسعار ZR Express: ${result.wilayaCount} ولاية و${result.communeCount ?? 0} بلدية و${result.rateCount} تعريفة.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "تعذر الاتصال بـ ZR Express.");
    } finally {
      setSyncingZR(false);
    }
  }

  async function testWorldExpress() {
    setTestingWorld(true);
    setNotice("");
    try {
      const response = await fetch("/api/shipping/world/test", { method: "POST" });
      const result = await response.json();
      if (!response.ok || !result?.ok) {
        throw new Error(result?.error || "تعذر الاتصال بـ World Express.");
      }
      setWorldConnection({
        checkedAt: String(result.checkedAt ?? new Date().toISOString()),
        wilayaCount: typeof result.wilayaCount === "number" ? result.wilayaCount : null,
      });
      setNotice(result.wilayaCount == null
        ? "نجح الاتصال بـ World Express، لكن صيغة قائمة الولايات لم تُعرف بعد."
        : `نجح الاتصال بـ World Express، ووجدنا ${result.wilayaCount} ولاية في حساب التاجر.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "تعذر الاتصال بـ World Express.");
    } finally {
      setTestingWorld(false);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <main className="seam-admin" dir="rtl">
      <aside className="admin-sidebar">
        <a className="admin-brand" href={STORE_URL} aria-label="العودة إلى المتجر"><Image src="/seam-logo.png" alt="Séram Store" width={145} height={45} priority /><span>ADMIN PANEL</span></a>
        <div className="admin-profile"><span className="admin-avatar">S</span><div><b>إدارة Séram</b><small>{adminEmail || adminRole}</small></div></div>
        <nav className="admin-side-nav" aria-label="قائمة الإدارة">
          <button className={tab === "overview" ? "active" : ""} onClick={() => setTab("overview")}>▦ <span>نظرة عامة</span></button>
          <button className={tab === "products" ? "active" : ""} onClick={() => setTab("products")}>▣ <span>المنتجات</span></button>
          <button className={tab === "orders" ? "active" : ""} onClick={() => setTab("orders")}>▤ <span>الطلبات</span></button>
          <button className={tab === "shipping" ? "active" : ""} onClick={() => setTab("shipping")}>⌁ <span>شركات التوصيل</span></button>
        </nav>
        <button className="admin-back-store" onClick={signOut}>↪ تسجيل الخروج</button>
      </aside>

      <section className="admin-main">
        <header className="admin-topbar"><div><span className="admin-eyebrow">Séram / CLOUD MANAGEMENT</span><h1>{tab === "overview" ? "نظرة عامة" : tab === "products" ? "إدارة المنتجات" : tab === "orders" ? "إدارة الطلبات" : "إعدادات التوصيل"}</h1></div><a href={STORE_URL} className="admin-store-link">عرض المتجر ↗</a></header>
        {notice && <div className="admin-notice" role="status">{notice}<button onClick={() => setNotice("")}>×</button></div>}

        {tab === "overview" && <>
          <div className="admin-welcome"><div><span>مرحباً بك في لوحة الإدارة</span><h2>متجرك الآن متصل بالسحابة.</h2><p>المنتجات والطلبات تُحفظ في Supabase ويمكن إدارتها من أي جهاز.</p></div><span className="admin-welcome-mark">S</span></div>
          <div className="admin-metrics">
            <article><span>▣</span><small>إجمالي المنتجات</small><strong>{products.length}</strong></article>
            <article><span>✓</span><small>المنتجات المنشورة</small><strong>{activeProducts}</strong></article>
            <article><span>▤</span><small>الطلبات الجديدة</small><strong>{newOrders}</strong></article>
            <article><span>دج</span><small>قيمة الطلبات غير الملغاة</small><strong>{money(revenue)}</strong></article>
          </div>
          <div className="admin-overview-grid">
            <section className="admin-card"><div className="admin-card-heading"><div><small>CATALOG</small><h3>المنتجات حسب الفئة</h3></div><button onClick={() => setTab("products")}>إدارة المنتجات ←</button></div>{categoryCounts.map(({ id, name, count }) => <div className="category-stat" key={id}><span>{name}</span><b>{count}</b></div>)}</section>
            <section className="admin-card"><div className="admin-card-heading"><div><small>RECENT ORDERS</small><h3>أحدث الطلبات</h3></div><button onClick={() => setTab("orders")}>عرض الكل ←</button></div>{orders.length === 0 ? <div className="admin-empty">لا توجد طلبات مسجلة بعد.</div> : orders.slice(0, 5).map((order) => <div className="recent-order" key={order.id}><div><b>#{order.reference}</b><small>{order.customer_name} · {order.wilaya}</small></div><strong>{money(Number(order.total_dzd))}</strong></div>)}</section>
          </div>
        </>}

        {tab === "products" && <div className="admin-products-layout">
          <section className="admin-card admin-products-card"><div className="admin-card-heading"><div><small>CLOUD PRODUCT CATALOG</small><h3>قائمة المنتجات</h3></div><span className="admin-count">{products.length} منتج</span></div>
            {products.length === 0 ? <div className="admin-empty">لا توجد منتجات في قاعدة البيانات بعد. أضيفي أول منتج من النموذج.</div> : products.map((product) => <article className="managed-product" key={product.id}><div className="managed-product-image">{product.image_url ? <img src={product.image_url} alt={product.name}/> : <span>✦</span>}</div><div className="managed-product-info"><b>{product.name}</b><small>{money(Number(product.price))} · {product.stock === null ? "مخزون غير محدد" : `المخزون ${product.stock}`}</small><span className={product.active ? "product-status live" : "product-status hidden"}>{product.active ? "منشور" : "مسودة / مخفي"}</span></div><div className="managed-product-actions"><button onClick={() => editProduct(product)}>تعديل</button><button onClick={() => toggleProduct(product)}>{product.active ? "إخفاء" : "نشر"}</button><button className="danger" onClick={() => deleteProduct(product)}>حذف</button></div></article>)}
          </section>
          <form className="admin-card admin-add-form" onSubmit={addProduct}><div className="admin-card-heading"><div><small>{editingId ? "UPDATE CLOUD ITEM" : "ADD TO CLOUD"}</small><h3>{editingId ? "تعديل المنتج" : "إضافة منتج جديد"}</h3></div><span className="form-plus">＋</span></div>
            <label>اسم المنتج<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="مثال: مصحف بغلاف أخضر" /></label>
            <label>التصنيف<select required value={form.category_id} onChange={(event) => setForm({ ...form, category_id: event.target.value })}><option value="">اختر التصنيف</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
            <div className="admin-form-row"><label>السعر بالدينار<input type="number" min="1" step="1" required value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} placeholder="السعر" /></label><label>سعر قبل التخفيض<input type="number" min="1" step="1" value={form.compare_at_price} onChange={(event) => setForm({ ...form, compare_at_price: event.target.value })} placeholder="اختياري" /></label></div>
            <label>المخزون<input type="number" min="0" step="1" value={form.stock} onChange={(event) => setForm({ ...form, stock: event.target.value })} placeholder="اتركيه فارغاً لمخزون غير محدد" /></label>
            <label>صورة المنتج<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={handleImage} /></label>
            {imageFile && <small>{imageFile.name} · {(imageFile.size / 1024).toFixed(0)} KB</small>}
            <label>وصف المنتج<textarea rows={4} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="اكتبي وصفاً واضحاً للمنتج..." /></label>
            <button type="submit" className="admin-primary-button" disabled={saving || loading}>{saving ? "جارٍ الحفظ..." : editingId ? "حفظ التعديلات" : "＋ حفظ المنتج كمسودة"}</button>
            {editingId && <button type="button" className="account-secondary" onClick={() => { setEditingId(null); setEditingVariantId(null); setForm({ name: "", category_id: categories[0]?.id ?? "", price: "", compare_at_price: "", stock: "", description: "" }); setImageFile(null); }}>إلغاء التعديل</button>}
          </form>
        </div>}

        {tab === "orders" && <section className="admin-card"><div className="admin-card-heading"><div><small>CLOUD ORDER MANAGEMENT</small><h3>الطلبات الواردة</h3></div><span className="admin-count">{orders.length} طلب</span></div>{orders.length === 0 ? <div className="admin-empty">لا توجد طلبات حالياً. ستظهر هنا الطلبات التي تُرسل من المتجر.</div> : <div className="admin-orders-table"><div className="admin-orders-head"><span>رقم الطلب</span><span>العميل</span><span>الولاية</span><span>المجموع</span><span>الحالة</span></div>{orders.map((order) => <div className="admin-orders-row" key={order.id}><b>#{order.reference}</b><span>{order.customer_name}<small>{order.phone}</small><small>{order.commune} · {order.address}</small>{order.order_items?.map((item, index) => <small key={index}>{item.product_name} · {item.variant_label} × {item.quantity}</small>)}</span><span>{order.wilaya}</span><b>{money(Number(order.total_dzd))}</b><select value={order.status} onChange={(event) => updateOrderStatus(order.id, event.target.value)}>{orderStatuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}</select></div>)}</div>}</section>}

        {tab === "shipping" && <section className="admin-card"><div className="admin-card-heading"><div><small>DELIVERY SETTINGS</small><h3>شركات التوصيل</h3></div><span className="admin-count">ZR Express · مزامنة الأسعار</span></div><p className="admin-help">ابدئي بمزامنة التعريفات الفعلية من حساب ZR Express. هذه العملية تقرأ الأسعار والولايات والبلديات، ولا تنشئ أي طرد أو ترسل أي طلب.</p><div className="courier-setting"><b>ZR Express</b><span>{zrWilayaCount === null ? "جاهز لاختبار الاتصال ومزامنة الأسعار" : `تمت مزامنة ${zrWilayaCount} ولاية و${zrCommuneCount ?? 0} بلدية و${zrRateCount ?? 0} تعريفة`}</span><em>{zrWilayaCount === null ? "بانتظار الاختبار" : "تمت المزامنة"}</em></div><button type="button" className="admin-primary-button" onClick={syncZRExpressRates} disabled={syncingZR}>{syncingZR ? "جارٍ الاتصال ومزامنة الأسعار..." : "اختبار ZR Express ومزامنة أسعار الولايات والبلديات"}</button>{zrSyncedAt && <p className="admin-help">آخر مزامنة: {new Date(zrSyncedAt).toLocaleString("ar-DZ")}</p>}<div className="courier-setting"><b>World Express</b><span>{worldConnection ? (worldConnection.wilayaCount == null ? "تم الاتصال؛ تحقق من إعدادات التعريفات" : `اتصال ناجح · ${worldConnection.wilayaCount} ولاية متاحة`) : "بيانات الدخول محفوظة بشكل سري؛ لم يتم إرسال أي طرد."}</span><em>{worldConnection ? "متصل" : "بانتظار الاختبار"}</em></div><button type="button" className="admin-primary-button" onClick={testWorldExpress} disabled={testingWorld || syncingZR}>{testingWorld ? "جارٍ اختبار الاتصال..." : "اختبار اتصال World Express"}</button>{worldConnection && <p className="admin-help">آخر اختبار: {new Date(worldConnection.checkedAt).toLocaleString("ar-DZ")}. الاختبار للقراءة فقط ولا ينشئ شحنة.</p>}<div className="courier-setting"><b>Packers</b><span>بانتظار بيانات API الخاصة بحساب التاجر</span><em>غير مربوط</em></div><div className="admin-warning">لن يُرسل أي طلب إلى أكثر من شركة. مزامنة الأسعار لا ترسل طروداً؛ إرسال الطرد سيكون إجراءً منفصلاً لكل طلب وبعد اختيار شركة واحدة.</div></section>}

        {loading && <p className="admin-help">جارٍ تحميل البيانات السحابية...</p>}
        <footer className="admin-footer">© 2026 Séram · Supabase Cloud Admin</footer>
      </section>
    </main>
  );
}
