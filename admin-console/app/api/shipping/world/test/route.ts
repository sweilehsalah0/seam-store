import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function failure(status: number, message: string) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

function countWilayas(payload: unknown): number | null {
  if (Array.isArray(payload)) return payload.length;
  if (!payload || typeof payload !== "object") return null;

  const object = payload as Record<string, unknown>;
  for (const key of ["data", "wilayas", "result", "items"]) {
    const value = object[key];
    if (Array.isArray(value)) return value.length;
    if (value && typeof value === "object") return Object.keys(value as Record<string, unknown>).length;
  }

  return Object.keys(object).length || null;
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

  const token = process.env.WORLD_EXPRESS_TOKEN;
  const baseUrl = process.env.WORLD_EXPRESS_BASE_URL || "https://world-express.ecotrack.dz";
  if (!token) return failure(503, "مفتاح World Express غير مضبوط في أسرار الخادم.");

  let endpoint: URL;
  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol !== "https:") throw new Error("HTTPS is required");
    endpoint = new URL("/api/v1/get/wilayas", parsed.origin);
  } catch {
    return failure(500, "رابط World Express غير صالح. يلزم رابط HTTPS صحيح.");
  }

  try {
    const cleanToken = token.replace(/^Bearer\s+/i, "").trim();
    const response = await fetch(endpoint, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${cleanToken}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });

    if (response.status === 401 || response.status === 403) {
      return failure(502, "رفض World Express مفتاح API أو صلاحية الحساب. راجع الرمز من لوحة التاجر.");
    }
    if (response.status === 429) {
      return failure(429, "World Express يقيّد عدد الطلبات مؤقتاً. أعد المحاولة بعد قليل.");
    }
    if (!response.ok) {
      return failure(502, `لم ينجح اختبار World Express (HTTP ${response.status}).`);
    }

    const payload = await response.json() as unknown;
    const wilayaCount = countWilayas(payload);
    return NextResponse.json({
      ok: true,
      provider: "world_express",
      wilayaCount,
      checkedAt: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("Timeout")) return failure(504, "انتهت مهلة الاتصال بـ World Express.");
    return failure(502, "تعذر الاتصال بخادم World Express. لم يتم إنشاء أي طرد أو إرسال طلب.");
  }
}
