import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type ZRTerritory = {
  id?: string;
  code?: number;
  name?: string | null;
  nameArabic?: string | null;
  level?: string | null;
};

type ZRRate = {
  toTerritoryId?: string;
  toTerritoryCode?: number | null;
  toTerritoryName?: string | null;
  deliveryPrices?: Array<{ deliveryType?: string | null; price?: number | null }> | null;
};

function failure(status: number, message: string) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

export async function POST() {
  const supabase = await createServerSupabase();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return failure(401, "يجب تسجيل الدخول أولاً.");

  const { data: membership, error: roleError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (roleError || membership?.role !== "admin") {
    return failure(403, "هذه العملية مخصصة لمديري المتجر.");
  }

  const apiKey = process.env.ZR_EXPRESS_API_KEY;
  const tenantId = process.env.ZR_EXPRESS_TENANT_ID;
  if (!apiKey || !tenantId) {
    return failure(503, "بيانات ربط ZR Express غير مضبوطة في إعدادات الخادم.");
  }

  const headers = {
    "X-Api-Key": apiKey,
    "X-Tenant": tenantId,
    "Content-Type": "application/json",
  };

  try {
    const [ratesResponse, territoriesResponse] = await Promise.all([
      fetch("https://api.zrexpress.app/api/v1/delivery-pricing/rates", {
        method: "GET",
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      }),
      fetch("https://api.zrexpress.app/api/v1/territories/search", {
        method: "POST",
        headers,
        cache: "no-store",
        body: JSON.stringify({
          pageNumber: 1,
          pageSize: 100,
          advancedFilter: { field: "level", operator: "eq", value: "wilaya" },
        }),
        signal: AbortSignal.timeout(15000),
      }),
    ]);

    if (!ratesResponse.ok || !territoriesResponse.ok) {
      if (ratesResponse.status === 401 || ratesResponse.status === 403 ||
          territoriesResponse.status === 401 || territoriesResponse.status === 403) {
        return failure(502, "رفضت ZR Express بيانات الاتصال أو صلاحية الحساب. راجع مفتاح API وTenant ID.");
      }
      return failure(502, "تعذر جلب أسعار أو ولايات ZR Express. لم يتم تغيير الأسعار المحفوظة.");
    }

    const ratesPayload = await ratesResponse.json() as { rates?: ZRRate[] | null };
    const territoriesPayload = await territoriesResponse.json() as { items?: ZRTerritory[] | null };
    const territories = territoriesPayload.items ?? [];
    const territoryById = new Map(
      territories.filter((item) => item.id).map((item) => [item.id as string, item]),
    );

    const syncedAt = new Date().toISOString();
    const rows = (ratesPayload.rates ?? []).flatMap((rate) => {
      if (!rate.toTerritoryId) return [];
      const territory = territoryById.get(rate.toTerritoryId);
      const wilayaCode = Number(territory?.code ?? rate.toTerritoryCode);
      const wilayaName = String(territory?.nameArabic || territory?.name || rate.toTerritoryName || "").trim();
      if (!Number.isInteger(wilayaCode) || !wilayaName) return [];

      return (rate.deliveryPrices ?? []).flatMap((price) => {
        const deliveryType = String(price.deliveryType ?? "").toLowerCase();
        const fee = Number(price.price);
        if (!["home", "pickup-point"].includes(deliveryType) || !Number.isFinite(fee) || fee < 0) return [];
        return [{
          provider_code: "zr_express",
          wilaya_code: wilayaCode,
          wilaya_name: wilayaName,
          provider_territory_id: rate.toTerritoryId,
          delivery_type: deliveryType,
          price_dzd: Math.round(fee),
          last_synced_at: syncedAt,
        }];
      });
    });

    if (rows.length === 0) {
      return failure(502, "وصل رد ZR Express، لكن لم نجد أسعاراً صالحة للولايات. لم يتم تغيير الأسعار المحفوظة.");
    }

    const { error: saveError } = await supabase
      .from("delivery_rates")
      .upsert(rows, { onConflict: "provider_code,wilaya_code,delivery_type" });

    if (saveError) {
      return failure(500, "تم جلب الأسعار من ZR Express لكن تعذر حفظها في قاعدة بيانات المتجر.");
    }

    const wilayaCount = new Set(rows.map((row) => row.wilaya_code)).size;
    return NextResponse.json({
      ok: true,
      provider: "zr_express",
      wilayaCount,
      rateCount: rows.length,
      syncedAt,
    });
  } catch {
    return failure(502, "انقطع الاتصال مع ZR Express أثناء المزامنة. لم يتم إنشاء أي طرد.");
  }
}
