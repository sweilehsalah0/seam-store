function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const properties = PropertiesService.getScriptProperties();
    const expectedSecret = properties.getProperty("ORDER_WEBHOOK_SECRET");
    const receivedSecret = e && e.headers
      ? (e.headers["x-webhook-secret"] || e.headers["X-Webhook-Secret"])
      : "";

    if (expectedSecret && receivedSecret !== expectedSecret) {
      return jsonResponse({ ok: false, error: "Unauthorized" });
    }

    const payload = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const order = payload.order || {};
    if (!order.reference) {
      return jsonResponse({ ok: false, error: "Missing order reference" });
    }

    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = spreadsheet.getSheetByName("Orders") || spreadsheet.insertSheet("Orders");
    const headers = [
      "Order Reference", "Created At", "Customer", "Phone", "Wilaya",
      "Commune", "Products", "Subtotal (DZD)", "Delivery (DZD)",
      "Total (DZD)", "Status"
    ];

    if (sheet.getLastRow() === 0) {
      sheet.appendRow(headers);
      sheet.setFrozenRows(1);
    }

    const existing = sheet.getLastRow() > 1
      ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 1)
          .createTextFinder(String(order.reference))
          .matchEntireCell(true)
          .findNext()
      : null;

    if (existing) {
      return jsonResponse({ ok: true, duplicate: true, reference: order.reference });
    }

    const products = (order.items || []).map(function (item) {
      return item.product_name + " / " + item.variant_label +
        " × " + item.quantity;
    }).join(" | ");

    sheet.appendRow([
      order.reference,
      order.created_at || new Date().toISOString(),
      order.customer_name || "",
      order.phone || "",
      order.wilaya || "",
      order.commune || "",
      products,
      Number(order.subtotal_dzd || 0),
      Number(order.delivery_fee_dzd || 0),
      Number(order.total_dzd || 0),
      order.status || "new"
    ]);

    return jsonResponse({ ok: true, reference: order.reference });
  } catch (error) {
    return jsonResponse({ ok: false, error: String(error) });
  } finally {
    lock.releaseLock();
  }
}

function jsonResponse(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
