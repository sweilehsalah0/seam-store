import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type ZRTerritory = {
  id?: string;
  code?: number;
  name?: string | null;
  nameArabic?: string | null;
  level?: string | null;
  parentId?: string | null;
};

type ZRRate = {
  toTerritoryId?: string;
  toTerritoryCode?: number | null;
  toTerritoryName?: string | null;
  toTerritoryLevel?: string | null;
  deliveryPrices?: Array<{ deliveryType?: string | null; price?: number | null }> | null;
};

type ZRTerritoryPage = {
  items?: ZRTerritory[] | null;
  totalPages?: number;
  hasNext?: boolean;
};

function failure(status: number, message: string) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

async function fetchAllTerritories(headers: Record<string, string>, level: "wilaya" | "commune") {
  const results: ZRTerritory[] = [];
  let pageNumber = 1;
  let totalPages = 1;

  do {
    const response = await fetch("https://api.zrexpress.app/api/v1/territories/search", {
      method: "POST",
      headers,
      cache: "no-store",
      body: JSON.stringify({
        pageNumber,
        pageSize: 1000,
        advancedFilter: { field: "level", operator: "eq", value: level },
      }),
      signal: AbortSignal.timeout(20000),
    });

    if (!response.ok) {
      throw new Error(`ZR_TERRITORIES_${response.status}`);
    }

    const payload = await response.json() as ZRTerritoryPage;
    results.push(...(payload.items ?? []));
    totalPages = Math.max(1, Number(payload.totalPages ?? pageNumber));
    if (payload.hasNext === false) break;
    pageNumber += 1;
  } while (pageNumber <= totalPages && pageNumber <= 10);

  return results;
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
    const [ratesResponse, wilayas, communes] = await Promise.all([
      fetch("https://api.zrexpress.app/api/v1/delivery-pricing/rates", {
        method: "GET",
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      }),
      fetchAllTerritories(headers, "wilaya"),
      fetchAllTerritories(headers, "commune"),
    ]);

    if (!ratesResponse.ok) {
      if (ratesResponse.status === 401 || ratesResponse.status === 403) {
        return failure(502, "رفضت ZR Express بيانات الاتصال أو صلاحية الحساب. راجع مفتاح API وTenant ID.");
      }
      return failure(502, "تعذر جلب أسعار ZR Express. لم يتم تغيير الأسعار المحفوظة.");
    }

    const ratesPayload = await ratesResponse.json() as { rates?: ZRRate[] | null };
    const territoryById = new Map(
      [...wilayas, ...communes]
        .filter((item) => item.id)
        .map((item) => [item.id as string, item]),
    );
    const syncedAt = new Date().toISOString();

    const rows = (ratesPayload.rates ?? []).flatMap((rate) => {
      if (!rate.toTerritoryId) return [];
      const territory = territoryById.get(rate.toTerritoryId);
      if (!territory) return [];

      const territoryLevel = String(territory.level ?? rate.toTerritoryLevel ?? "").toLowerCase();
      if (territoryLevel !== "wilaya" && territoryLevel !== "commune") return [];

      const wilaya = territoryLevel === "wilaya"
        ? territory
        : territory.parentId ? territoryById.get(territory.parentId) : undefined;
      if (!wilaya) return [];

      const wilayaCode = Number(wilaya.code);
      const wilayaName = String(wilaya.nameArabic || wilaya.name || "").trim();
      const communeName = territoryLevel === "commune"
        ? String(territory.nameArabic || territory.name || "").trim()
        : null;

      if (!Number.isInteger(wilayaCode) || !wilayaName || (territoryLevel === "commune" && !communeName)) return [];

      return (rate.deliveryPrices ?? []).flatMap((price) => {
        const deliveryType = String(price.deliveryType ?? "").toLowerCase();
        const fee = Number(price.price);
        if (!["home", "pickup-point"].includes(deliveryType) || !Number.isFinite(fee) || fee < 0) return [];
        return [{
          provider_code: "zr_express",
          wilaya_code: wilayaCode,
          wilaya_name: wilayaName,
          provider_territory_id: rate.toTerritoryId,
          territory_level: territoryLevel,
          commune_name: communeName,
          delivery_type: deliveryType,
          price_dzd: Math.round(fee),
          last_synced_at: syncedAt,
        }];
      });
    });

    if (rows.length === 0) {
      return failure(502, "وصل رد ZR Express، لكن لم نجد تعريفة مرتبطة بولاية أو بلدية معروفة. لم يتم تغيير الأسعار المحفوظة.");
    }

    const { error: saveError } = await supabase
      .from("delivery_rates")
      .upsert(rows, { onConflict: "provider_code,provider_territory_id,delivery_type" });

    if (saveError) {
      return failure(500, "تم جلب الأسعار من ZR Express لكن تعذر حفظها في قاعدة بيانات المتجر.");
    }

    return NextResponse.json({
      ok: true,
      provider: "zr_express",
      wilayaCount: new Set(rows.map((row) => row.wilaya_code)).size,
      communeCount: new Set(rows.flatMap((row) => row.commune_name ? [`${row.wilaya_code}:${row.commune_name}`] : [])).size,
      rateCount: rows.length,
      syncedAt,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/ZR_TERRITORIES_401|ZR_TERRITORIES_403/.test(message)) {
      return failure(502, "رفضت ZR Express بيانات الاتصال أو صلاحية الحساب. راجع مفتاح API وTenant ID.");
    }
    return failure(502, "انقطع الاتصال مع ZR Express أثناء المزامنة. لم يتم إنشاء أي طرد ولم تتغير الأسعار المحفوظة.");
  }
}
