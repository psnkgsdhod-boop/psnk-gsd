/**
 * ระบบแจ้งงาน — แผนกสนับสนุนทั่วไป (Backend สำหรับ Google Sheet)
 *
 * วิธีใช้ (ละเอียดใน README.md)
 *  1) เปิด Google Sheet > ส่วนขยาย > Apps Script > วางโค้ดนี้แทนของเดิม
 *  2) เลือกฟังก์ชัน setup แล้วกด "เรียกใช้" (ครั้งแรกจะขอสิทธิ์ ให้กดอนุญาต)
 *  3) การทำให้ใช้งานได้ > การทำให้ใช้งานได้รายการใหม่ > เว็บแอป
 *     - เรียกใช้ในฐานะ: ฉัน   - ผู้มีสิทธิ์เข้าถึง: ทุกคน
 *  4) คัดลอกลิงก์ที่ลงท้ายด้วย /exec ไปใส่ SCRIPT_URL ใน docs/config.js
 */

// ---------------- ตั้งค่า ----------------
var FORMS = {
  repair:    { sheet: "แจ้งซ่อม",            prefix: "GS", type: "แจ้งซ่อม",
               summary: ["ประเภทงานซ่อม", "รายละเอียดปัญหา"], location: ["อาคาร", "จุดที่พบปัญหา"] },
  building:  { sheet: "งานอาคาร-แม่บ้าน",     prefix: "BH", type: "งานอาคาร / แม่บ้าน",
               summary: ["ประเภทงาน", "ลักษณะงานแม่บ้าน", "รายการสิ่งของ"], location: ["อาคาร", "จุดที่ต้องการ", "ย้ายจาก", "ย้ายไปที่"] },
  room:      { sheet: "ขอใช้ห้อง",            prefix: "RM", type: "ขอใช้ห้อง",
               summary: ["หัวข้อ", "วันที่ใช้ห้อง", "เวลาเริ่ม", "เวลาสิ้นสุด"], location: ["ห้อง"] },
  cctv:      { sheet: "ขอดูกล้องวงจรปิด",     prefix: "CC", type: "ขอดูกล้องวงจรปิด",
               summary: ["วัตถุประสงค์", "วันที่เกิดเหตุ"], location: ["อาคาร", "จุดที่เกิดเหตุ"] },
  complaint: { sheet: "ร้องเรียน-เสนอแนะ",    prefix: "CP", type: "ร้องเรียน / เสนอแนะ",
               summary: ["ประเภทเรื่อง", "หัวข้อ"], location: ["สถานที่"] },
  survey:    { sheet: "ประเมินความพึงพอใจ",  prefix: "",   type: "ประเมินความพึงพอใจ" },
};

var STATUS_LIST = ["รับเรื่อง", "กำลังดำเนินการ", "รออะไหล่ / รอดำเนินการ", "เสร็จสิ้น", "ยกเลิก"];

// คอลัมน์คงที่ด้านซ้าย (ช่องข้อมูลจากฟอร์มจะต่อท้ายอัตโนมัติ)
var FIXED_TICKET = ["เลขที่ใบงาน", "วันที่แจ้ง", "สถานะ", "ผู้รับผิดชอบ", "หมายเหตุเจ้าหน้าที่", "อัปเดตล่าสุด", "รูปภาพ"];
var FIXED_SURVEY = ["วันที่ส่ง"];

var FOLDER_NAME = "GSD แนบรูปจากระบบแจ้งงาน";
var MAX_FILES = 3;
var MAX_FILE_BYTES = 4 * 1024 * 1024;
var TZ = "Asia/Bangkok";

// ---------------- รับข้อมูลจากเว็บ ----------------
function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    var cfg = FORMS[body.form];
    if (!cfg) return json({ ok: false, error: "ไม่รู้จักแบบฟอร์ม" });

    var data = body.data || {};
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var sheet = getSheet_(body.form);
      var headers = ensureColumns_(sheet, Object.keys(data));
      var now = new Date();
      var row = new Array(headers.length).fill("");
      var ticket = "";

      if (cfg.prefix) {
        ticket = nextTicket_(cfg.prefix, now);
        row[headers.indexOf("เลขที่ใบงาน")] = ticket;
        row[headers.indexOf("วันที่แจ้ง")] = now;
        row[headers.indexOf("สถานะ")] = STATUS_LIST[0];
        row[headers.indexOf("อัปเดตล่าสุด")] = now;
        var links = saveFiles_(body.files, ticket || body.form);
        row[headers.indexOf("รูปภาพ")] = links.join("\n");
      } else {
        row[headers.indexOf("วันที่ส่ง")] = now;
      }

      Object.keys(data).forEach(function (k) {
        row[headers.indexOf(k)] = clean_(data[k]);
      });
      sheet.appendRow(row);
    } finally {
      lock.releaseLock();
    }
    return json({ ok: true, ticket: ticket });
  } catch (err) {
    console.error(err);
    return json({ ok: false, error: "ระบบขัดข้อง (" + err.message + ")" });
  }
}

// ---------------- ติดตามสถานะ ----------------
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.action !== "track") return json({ ok: true, service: "GSD" });

  var code = String(p.code || "").trim().toUpperCase();
  var m = code.match(/^([A-Z]{2})-\d{4}-\d{3,}$/);
  if (!m) return json({ ok: true, item: null });

  var key = Object.keys(FORMS).filter(function (k) { return FORMS[k].prefix === m[1]; })[0];
  if (!key) return json({ ok: true, item: null });
  var cfg = FORMS[key];
  var sheet = SpreadsheetApp.getActive().getSheetByName(cfg.sheet);
  if (!sheet || sheet.getLastRow() < 2) return json({ ok: true, item: null });

  var values = sheet.getDataRange().getValues();
  var h = values[0];
  var col = function (name) { return h.indexOf(name); };
  for (var r = values.length - 1; r >= 1; r--) {
    if (String(values[r][col("เลขที่ใบงาน")]).toUpperCase() !== code) continue;
    var v = values[r];
    var pick = function (names) {
      return names.map(function (n) { return col(n) >= 0 ? v[col(n)] : ""; })
                  .filter(function (x) { return x !== "" && x != null; })
                  .map(fmt_).join(" · ");
    };
    // ส่งกลับเฉพาะข้อมูลงาน — ไม่ส่งชื่อ/เบอร์ผู้แจ้ง
    return json({ ok: true, item: {
      ticket: code,
      type: cfg.type,
      status: v[col("สถานะ")],
      created: fmt_(v[col("วันที่แจ้ง")]),
      summary: pick(cfg.summary),
      location: pick(cfg.location),
      staff: v[col("ผู้รับผิดชอบ")],
      note: v[col("หมายเหตุเจ้าหน้าที่")],
      updated: fmt_(v[col("อัปเดตล่าสุด")]),
    }});
  }
  return json({ ok: true, item: null });
}

// ---------------- อัปเดตเวลาเมื่อเจ้าหน้าที่แก้สถานะ ----------------
function onEdit(e) {
  var sheet = e.range.getSheet();
  if (e.range.getRow() < 2) return;
  var h = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var watched = ["สถานะ", "ผู้รับผิดชอบ", "หมายเหตุเจ้าหน้าที่"].map(function (n) { return h.indexOf(n) + 1; });
  if (watched.indexOf(e.range.getColumn()) === -1) return;
  var upd = h.indexOf("อัปเดตล่าสุด") + 1;
  if (upd > 0) sheet.getRange(e.range.getRow(), upd, e.range.getNumRows(), 1).setValue(new Date());
}

// ---------------- ติดตั้งครั้งแรก ----------------
function setup() {
  Object.keys(FORMS).forEach(function (k) { getSheet_(k); });
  getFolder_();
  var first = SpreadsheetApp.getActive().getSheets()[0];
  if (first.getName() === "Sheet1" || first.getName() === "ชีต1") {
    if (first.getLastRow() === 0) SpreadsheetApp.getActive().deleteSheet(first);
  }
  SpreadsheetApp.getActive().toast("ติดตั้งเรียบร้อย — ขั้นต่อไป: Deploy เป็นเว็บแอป", "GSD", 8);
}

// ---------------- ตัวช่วย ----------------
function getSheet_(formKey) {
  var cfg = FORMS[formKey];
  var ss = SpreadsheetApp.getActive();
  var sheet = ss.getSheetByName(cfg.sheet);
  if (sheet) return sheet;

  sheet = ss.insertSheet(cfg.sheet);
  var fixed = cfg.prefix ? FIXED_TICKET : FIXED_SURVEY;
  sheet.getRange(1, 1, 1, fixed.length).setValues([fixed]);
  styleHeader_(sheet);
  sheet.setFrozenRows(1);

  if (cfg.prefix) {
    sheet.setFrozenColumns(1);
    var rule = SpreadsheetApp.newDataValidation().requireValueInList(STATUS_LIST, true).setAllowInvalid(false).build();
    sheet.getRange(2, 3, sheet.getMaxRows() - 1, 1).setDataValidation(rule);
    addStatusColors_(sheet);
    sheet.getRange("B:B").setNumberFormat("dd/mm/yyyy hh:mm");
    sheet.getRange("F:F").setNumberFormat("dd/mm/yyyy hh:mm");
    sheet.setColumnWidth(1, 130);
    sheet.setColumnWidth(3, 170);
  } else {
    sheet.getRange("A:A").setNumberFormat("dd/mm/yyyy hh:mm");
  }
  return sheet;
}

function ensureColumns_(sheet, keys) {
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var missing = keys.filter(function (k) { return headers.indexOf(k) === -1; });
  if (missing.length) {
    sheet.getRange(1, lastCol + 1, 1, missing.length).setValues([missing]);
    styleHeader_(sheet);
    headers = headers.concat(missing);
  }
  return headers;
}

function styleHeader_(sheet) {
  sheet.getRange(1, 1, 1, sheet.getLastColumn())
    .setFontWeight("bold").setBackground("#0b2545").setFontColor("#ffffff").setWrap(true);
}

function addStatusColors_(sheet) {
  var range = sheet.getRange("C2:C");
  var colors = {
    "รับเรื่อง": "#e3ebf7", "กำลังดำเนินการ": "#fff1d6", "รออะไหล่ / รอดำเนินการ": "#f1e6fb",
    "เสร็จสิ้น": "#dff3e8", "ยกเลิก": "#fdecea",
  };
  var rules = Object.keys(colors).map(function (s) {
    return SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(s).setBackground(colors[s]).setRanges([range]).build();
  });
  sheet.setConditionalFormatRules(sheet.getConditionalFormatRules().concat(rules));
}

// เลขที่ใบงาน: PREFIX-ปปดด-ลำดับ  เช่น GS-6910-001 (ปี พ.ศ. 2 หลัก + เดือน, เริ่มนับใหม่ทุกเดือน)
function nextTicket_(prefix, date) {
  var be = (date.getFullYear() + 543) % 100;
  var ym = pad_(be, 2) + Utilities.formatDate(date, TZ, "MM");
  var props = PropertiesService.getScriptProperties();
  var key = "seq_" + prefix + "_" + ym;
  var n = Number(props.getProperty(key) || 0) + 1;
  props.setProperty(key, String(n));
  return prefix + "-" + ym + "-" + pad_(n, 3);
}

function saveFiles_(files, ticket) {
  if (!files || !files.length) return [];
  var folder = getFolder_();
  return files.slice(0, MAX_FILES).map(function (f, i) {
    var bytes = Utilities.base64Decode(f.data);
    if (bytes.length > MAX_FILE_BYTES) return "(ไฟล์ใหญ่เกิน — ไม่ได้บันทึก)";
    var mime = /^image\/(jpeg|png|webp)$/.test(f.mime) ? f.mime : "image/jpeg";
    var blob = Utilities.newBlob(bytes, mime, ticket + "_" + (i + 1) + ".jpg");
    return folder.createFile(blob).getUrl();
  });
}

function getFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty("folderId");
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* ถูกลบไปแล้ว — สร้างใหม่ */ }
  }
  // สร้างโฟลเดอร์รูปไว้ในโฟลเดอร์เดียวกับไฟล์ Sheet (ถ้าหาไม่ได้ จึงสร้างที่ My Drive)
  var parents = DriveApp.getFileById(SpreadsheetApp.getActive().getId()).getParents();
  var folder = parents.hasNext() ? parents.next().createFolder(FOLDER_NAME) : DriveApp.createFolder(FOLDER_NAME);
  props.setProperty("folderId", folder.getId());
  return folder;
}

// กันสูตรแปลกปลอม (ข้อความที่ขึ้นต้นด้วย = + - @ จะถูกมองเป็นสูตรใน Sheet)
function clean_(v) {
  var s = String(v == null ? "" : v).slice(0, 5000);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function fmt_(v) {
  if (v instanceof Date) {
    if (v.getFullYear() < 1900) return Utilities.formatDate(v, TZ, "HH:mm");          // ช่องเวลาอย่างเดียว
    if (v.getHours() === 0 && v.getMinutes() === 0) {                                  // ช่องวันที่อย่างเดียว
      return Utilities.formatDate(v, TZ, "dd/MM/") + (v.getFullYear() + 543);
    }
    return Utilities.formatDate(v, TZ, "dd/MM/") + (v.getFullYear() + 543) + Utilities.formatDate(v, TZ, " HH:mm");
  }
  return String(v == null ? "" : v);
}

function pad_(n, len) { return ("000" + n).slice(-len); }

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
