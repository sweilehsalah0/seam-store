import "jsr:@supabase/functions-js/edge-runtime.d.ts";

type OrderRow = {
  id: string;
  reference: string;
  customer_name: string;
  phone: string;
  wilaya: string;
  commune: string;
  address: string;
  notes: string;
  subtotal_dzd: number;
  delivery_fee_dzd: number;
  total_dzd: number;
  status: string;
  created_at: string;
};

type OrderItem = {
  product_name: string;
  variant_label: string;
  quantity: number;
  unit_price_dzd: number;
  line_total_dzd: number;
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-webhook-secret",
  "Content-Type": "application/json; charset=utf-8",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });
  }

  const orderWebhookSecret = Deno.env.get("ORDER_WEBHOOK_SECRET");
  let defaultSecretKey = "";
  try {
    const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}") as Record<string, string>;
    defaultSecretKey = secretKeys.default || "";
  } catch {
    // Fall back to the legacy service-role environment variable below.
  }
  const supabaseServiceKey = defaultSecretKey || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const customSecretIsValid = Boolean(
    orderWebhookSecret && req.headers.get("x-webhook-secret") === orderWebhookSecret
  );
  const supabaseKeyIsValid = Boolean(
    supabaseServiceKey &&
    (
      req.headers.get("apikey") === supabaseServiceKey ||
      req.headers.get("authorization") === `Bearer ${supabaseServiceKey}`
    )
  );

  if (!orderWebhookSecret && !supabaseServiceKey) {
    return Response.json({ error: "No webhook authentication key is configured" }, { status: 503, headers: corsHeaders });
  }
  if (!customSecretIsValid && !supabaseKeyIsValid) {
    return Response.json({ error: "Unauthorized webhook request" }, { status: 401, headers: corsHeaders });
  }

  let payload: { type?: string; table?: string; record?: OrderRow; old_record?: Partial<OrderRow> };
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON payload" }, { status: 400, headers: corsHeaders });
  }

  if (payload.table !== "orders" || !payload.record?.id || !payload.record?.reference) {
    return Response.json({ error: "Expected an orders database webhook payload" }, { status: 400, headers: corsHeaders });
  }

  const order = payload.record;
  const sheetsUrl = Deno.env.get("GOOGLE_SHEETS_WEBHOOK_URL");
  const sheetsSecret = Deno.env.get("GOOGLE_SHEETS_WEBHOOK_SECRET");
  const telegramToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const telegramChatId = Deno.env.get("TELEGRAM_CHAT_ID");

  if (sheetsUrl && !sheetsSecret) {
    return Response.json({
      ok: false,
      error: "Google Sheets URL exists but its shared secret is not configured",
      required: ["GOOGLE_SHEETS_WEBHOOK_SECRET"],
    }, { status: 503, headers: corsHeaders });
  }

  if (!sheetsUrl && !(telegramToken && telegramChatId)) {
    return Response.json({
      ok: false,
      error: "Integrations are not configured yet",
      required: ["GOOGLE_SHEETS_WEBHOOK_URL", "GOOGLE_SHEETS_WEBHOOK_SECRET"],
    }, { status: 503, headers: corsHeaders });
  }

  const jobs: Promise<unknown>[] = [];

  if (sheetsUrl && sheetsSecret) {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = supabaseServiceKey;
    if (!supabaseUrl || !serviceRoleKey) {
      return Response.json({ ok: false, error: "Supabase service configuration is unavailable" }, { status: 500, headers: corsHeaders });
    }

    const itemsResponse = await fetch(
      `${supabaseUrl}/rest/v1/order_items?select=product_name,variant_label,quantity,unit_price_dzd,line_total_dzd&order_id=eq.${encodeURIComponent(order.id)}`,
      {
        headers: serviceRoleKey.startsWith("sb_secret_")
          ? { apikey: serviceRoleKey }
          : {
              apikey: serviceRoleKey,
              Authorization: `Bearer ${serviceRoleKey}`,
            },
        signal: AbortSignal.timeout(12000),
      },
    );

    if (!itemsResponse.ok) {
      return Response.json({ ok: false, error: "Could not load order line items" }, { status: 502, headers: corsHeaders });
    }

    const items = await itemsResponse.json() as OrderItem[];
    jobs.push(fetch(sheetsUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: sheetsSecret,
        event: payload.type ?? "INSERT",
        order: { ...order, items },
      }),
      signal: AbortSignal.timeout(15000),
    }).then(async (response) => {
      if (!response.ok) throw new Error(`Google Sheets endpoint returned ${response.status}`);
      const result = await response.json();
      if (!result?.ok) throw new Error("Google Sheets did not confirm the order write");
      return { integration: "google_sheets", ok: true, reference: order.reference };
    }));
  }

  if (telegramToken && telegramChatId) {
    const message = [
      "طلب جديد في SÉRAM STORE",
      `رقم الطلب: ${order.reference}`,
      `الزبون: ${order.customer_name}`,
      `الهاتف: ${order.phone}`,
      `الولاية: ${order.wilaya} - ${order.commune}`,
      `قيمة المنتجات: ${Number(order.subtotal_dzd).toLocaleString("fr-DZ")} دج`,
      `التوصيل: ${Number(order.delivery_fee_dzd).toLocaleString("fr-DZ")} دج`,
      `الإجمالي: ${Number(order.total_dzd).toLocaleString("fr-DZ")} دج`,
      `الحالة: ${order.status}`,
    ].join("\n");

    jobs.push(fetch(`https://api.telegram.org/bot${telegramToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: telegramChatId, text: message, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(12000),
    }).then(async (response) => {
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error("Telegram sendMessage failed");
      return { integration: "telegram", ok: true };
    }));
  }

  const results = await Promise.allSettled(jobs);
  const failures = results.filter((result) => result.status === "rejected");
  const successes = results.filter((result) => result.status === "fulfilled").map((result) => (result as PromiseFulfilledResult<unknown>).value);

  return Response.json({
    ok: failures.length === 0,
    order_reference: order.reference,
    delivered: successes,
    failed_count: failures.length,
  }, { status: failures.length ? 502 : 200, headers: corsHeaders });
});
