import "jsr:@supabase/functions-js/edge-runtime.d.ts";

type OrderItem = {
  product_name: string;
  variant_label: string;
  quantity: number;
  unit_price_dzd: number;
  line_total_dzd: number;
};

type OrderRow = {
  id: string;
  reference: string;
  customer_name: string;
  phone: string;
  wilaya: string;
  commune: string;
  address: string;
  subtotal_dzd: number;
  delivery_fee_dzd: number;
  total_dzd: number;
  status: string;
  created_at: string;
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json; charset=utf-8",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });
  }

  let payload: { type?: string; table?: string; record?: OrderRow; items?: OrderItem[] };
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON payload" }, { status: 400, headers: corsHeaders });
  }

  if (payload.table !== "orders" || !payload.record?.id || !payload.record?.reference) {
    return Response.json({ error: "Expected an orders webhook payload" }, { status: 400, headers: corsHeaders });
  }

  const order = payload.record;
  const items = Array.isArray(payload.items) ? payload.items : [];
  const sheetsUrl = Deno.env.get("GOOGLE_SHEETS_WEBHOOK_URL");
  const sheetsSecret = Deno.env.get("GOOGLE_SHEETS_WEBHOOK_SECRET");
  const telegramToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const telegramChatId = Deno.env.get("TELEGRAM_CHAT_ID");

  if (!sheetsUrl && !(telegramToken && telegramChatId)) {
    return Response.json({
      ok: false,
      error: "Integrations are not configured yet",
      required: ["GOOGLE_SHEETS_WEBHOOK_URL", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"],
    }, { status: 503, headers: corsHeaders });
  }

  const jobs: Promise<unknown>[] = [];

  if (sheetsUrl) {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (sheetsSecret) headers["x-webhook-secret"] = sheetsSecret;

    jobs.push(fetch(sheetsUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({
        event: payload.type ?? "INSERT",
        sheet: "Orders",
        order: {
          reference: order.reference,
          created_at: order.created_at,
          customer_name: order.customer_name,
          phone: order.phone,
          wilaya: order.wilaya,
          commune: order.commune,
          subtotal_dzd: order.subtotal_dzd,
          delivery_fee_dzd: order.delivery_fee_dzd,
          total_dzd: order.total_dzd,
          status: order.status,
          items: items.map((item) => ({
            product_name: item.product_name,
            variant_label: item.variant_label,
            quantity: item.quantity,
            unit_price_dzd: item.unit_price_dzd,
            line_total_dzd: item.line_total_dzd,
          })),
        },
      }),
      signal: AbortSignal.timeout(12000),
    }).then(async (response) => {
      if (!response.ok) throw new Error(`Google Sheets endpoint returned ${response.status}`);
      return { integration: "google_sheets", ok: true };
    }));
  }

  if (telegramToken && telegramChatId) {
    const itemLines = items.map((item) =>
      `• ${item.product_name} (${item.variant_label}) × ${item.quantity}`
    );
    const message = [
      "طلب جديد في SÉRAM STORE",
      `رقم الطلب: ${order.reference}`,
      `الزبون: ${order.customer_name}`,
      `الولاية: ${order.wilaya} - ${order.commune}`,
      ...(itemLines.length ? ["المنتجات:", ...itemLines] : []),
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
