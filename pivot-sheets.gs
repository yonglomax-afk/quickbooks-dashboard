// pivot-sheets.gs
// ─────────────────────────────────────────────────────────────────────────────
// HOW TO DEPLOY:
//   1. Open your Google Sheets file
//   2. Click Extensions > Apps Script
//   3. Create a new file (+ icon) and name it "pivot-sheets"
//   4. Paste this entire file into it
//   5. Click Deploy > New Deployment > Web App
//      - Execute as: Me
//      - Who has access: Anyone
//   6. Copy the deployment URL
//   7. Paste it into manufacturing-dashboard.html as the PIVOT_URL constant
// ─────────────────────────────────────────────────────────────────────────────

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    writePivotShifts(ss, payload.date, payload.shifts);
    writePivotProduction(ss, payload.date, payload.production);
    if (payload.inventory) writePivotInventory(ss, payload.date, payload.inventory);

    return ContentService
      .createTextOutput(JSON.stringify({ success: true }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ success: false, error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// ── Sheet helpers ─────────────────────────────────────────────────────────────

function getOrCreateSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    const hdr = sheet.getRange(1, 1, 1, headers.length);
    hdr.setValues([headers]);
    hdr.setFontWeight('bold')
       .setBackground('#1e2a6e')
       .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// Delete every data row matching `date` in column A (skips header row 1)
function deleteRowsForDate(sheet, date) {
  const values = sheet.getDataRange().getValues();
  for (let i = values.length - 1; i >= 1; i--) {
    if (String(values[i][0]) === String(date)) sheet.deleteRow(i + 1);
  }
}

// ── Pivot 1 — Shifts ─────────────────────────────────────────────────────────
// One row per date. Columns: Date | Shift1_Parts | Shift1_Scrap | Shift2_Parts
//                                  | Shift2_Scrap | Total_Parts | Total_Scrap

function writePivotShifts(ss, date, shifts) {
  const sheet = getOrCreateSheet(ss, 'Pivot_Shifts', [
    'Date', 'Shift1_Parts', 'Shift1_Scrap',
    'Shift2_Parts', 'Shift2_Scrap',
    'Total_Parts', 'Total_Scrap'
  ]);

  deleteRowsForDate(sheet, date);

  sheet.appendRow([
    date,
    shifts.s1  || 0,
    shifts.sc1 || 0,
    shifts.s2  || 0,
    shifts.sc2 || 0,
    (shifts.s1  || 0) + (shifts.s2  || 0),
    (shifts.sc1 || 0) + (shifts.sc2 || 0)
  ]);
}

// ── Pivot 2 — Production by Customer ─────────────────────────────────────────
// One row per customer per date.
// Columns: Date | Customer | Produced | Target | Scrap | Achievement_% | Status

function writePivotProduction(ss, date, production) {
  const sheet = getOrCreateSheet(ss, 'Pivot_Production', [
    'Date', 'Customer', 'Produced', 'Target', 'Scrap', 'Achievement_%', 'Status'
  ]);

  deleteRowsForDate(sheet, date);

  Object.values(production).forEach(p => {
    const pct    = p.target > 0 ? Math.round((p.produced / p.target) * 100) : 0;
    const status = p.target === 0 ? 'No Target'
                 : pct >= 100    ? 'Exceeded'
                 : pct >= 80     ? 'On Track'
                 :                  'Behind';
    sheet.appendRow([date, p.label, p.produced, p.target, p.scrap, pct, status]);
  });
}

// ── Pivot 3 — Inventory Snapshot ─────────────────────────────────────────────
// Full current inventory snapshot — always overwritten (no history).
// Columns: Snapshot_Date | Item | Part# | Qty | Min_Stock | Location | Status

function writePivotInventory(ss, date, inventoryItems) {
  const sheet = getOrCreateSheet(ss, 'Pivot_Inventory', [
    'Snapshot_Date', 'Item', 'Part#', 'Qty', 'Min_Stock', 'Location', 'Status'
  ]);

  // Clear all data rows and rewrite current snapshot
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) sheet.deleteRows(2, lastRow - 1);

  inventoryItems.forEach(item => {
    const isOut    = item.min > 0 && item.qty === 0;
    const isLow    = item.min > 0 && item.qty > 0 && item.qty <= item.min;
    const status   = isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'OK';
    sheet.appendRow([
      date,
      item.name,
      item.part || '',
      item.qty,
      item.min,
      item.loc || '',
      status
    ]);
  });
}
