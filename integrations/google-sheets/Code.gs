function doGet() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    if (!spreadsheet) {
      return jsonResponse({
        ok: false,
        error: "Open this Apps Script from the SÉRAM Google Sheet using Extensions > Apps Script."
      });
    }

    ensureOrdersSheet(spreadsheet);
    return jsonResponse({
      ok: true,
      service: "SÉRAM order sync",
      sheetReady: true,
      secretConfigured: Boolean(
        PropertiesService.getScriptProperties().getProperty("GOOGLE_SHEETS_WEBHOOK_SECRET")
      )
    });
  } catch (error) {
    return jsonResponse({ ok: false, error: String(error) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    const payload = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const expectedSecret = PropertiesService.getScriptProperties().getProperty("GOOGLE_SHEETS_WEBHOOK_SECRET");

    if (!expectedSecret) {
      return jsonResponse({ ok: false, error: "GOOGLE_SHEETS_WEBHOOK_SECRET is not configured" });
    }
    if (!payload.secret || payload.secret !== expectedSecret) {
      return jsonResponse({ ok: false, error: "Unauthorized" });
    }

    const order = payload.order || {};
    if (!order.reference) {
      return jsonResponse({ ok: false, error: "Missing order reference" });
    }

    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    if (!spreadsheet) {
      return jsonResponse({ ok: false, error: "Bind this script to the SÉRAM spreadsheet using Extensions > Apps Script." });
    }

    const sheet = ensureOrdersSheet(spreadsheet);
    const values = [
      String(order.reference),
      order.created_at || new Date().toISOString(),
      order.customer_name || "",
      order.phone || "",
      order.wilaya || "",
      order.commune || "",
      order.address || "",
      order.notes || "",
      (order.items || []).map(function (item) {
        return [item.product_name, item.variant_label, "× " + item.quantity].filter(Boolean).join(" / ");
      }).join(" | "),
      Number(order.subtotal_dzd || 0),
      Number(order.delivery_fee_dzd || 0),
      Number(order.total_dzd || 0),
      order.status || "new"
    ];

    const existing = sheet.getLastRow() > 1
      ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 1)
          .createTextFinder(String(order.reference))
          .matchEntireCell(true)
          .findNext()
      : null;

    if (existing) {
      sheet.getRange(existing.getRow(), 1, 1, values.length).setValues([values]);
    } else {
      sheet.appendRow(values);
    }

    SpreadsheetApp.flush();
    return jsonResponse({
      ok: true,
      reference: order.reference,
      updated: Boolean(existing)
    });
  } catch (error) {
    return jsonResponse({ ok: false, error: String(error) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

function ensureOrdersSheet(spreadsheet) {
  const sheet = spreadsheet.getSheetByName("Orders") || spreadsheet.insertSheet("Orders");
  const headers = [
    "Order Reference", "Created At", "Customer", "Phone", "Wilaya",
    "Commune", "Address", "Order Notes", "Products", "Subtotal (DZD)",
    "Delivery (DZD)", "Total (DZD)", "Status"
  ];

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  }

  return sheet;
}

function jsonResponse(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
