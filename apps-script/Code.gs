/**
 * LEKA PRODUCT MANAGEMENT DASHBOARD — SERVER
 * ------------------------------------------------------------------
 * First time: select the function "setup" in the toolbar and press Run.
 * It creates the "LEKA Dashboard — Database" sheet in your Drive and
 * registers you as Admin. Then Deploy → New deployment → Web app.
 */

/* ============================ WEB APP ============================ */

function doGet() {
  var user = currentUser_();
  var page;
  if (!user.allowed) {
    page = HtmlService.createHtmlOutput(
      '<div style="font-family:Arial,sans-serif;padding:48px;color:#333">' +
      '<h2 style="font-weight:600">Akses belum diberikan</h2>' +
      '<p>Akun <b>' + (user.email || '(tidak terbaca)') + '</b> belum terdaftar di dashboard ini.</p>' +
      '<p>Minta Admin Tim Produk untuk menambahkan email Anda di tab <i>Users</i>.</p></div>');
  } else {
    var t = HtmlService.createTemplateFromFile('Index');
    t.user = JSON.stringify(user);
    page = t.evaluate();
  }
  return page
    .setTitle(CONFIG.APP_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL); // allows embedding in Google Sites
}

/* ============================ SETUP ============================== */

/** Run once from the editor. Safe to run again: it never deletes anything. */
function setup() {
  var props = PropertiesService.getScriptProperties();
  var db = null, id = props.getProperty('DB_ID');
  if (id) { try { db = SpreadsheetApp.openById(id); } catch (e) { db = null; } }
  if (!db) {
    db = SpreadsheetApp.create(CONFIG.DB_NAME);
    props.setProperty('DB_ID', db.getId());
  }
  Object.keys(CONFIG.DB_TABS).forEach(function (name) {
    var sh = db.getSheetByName(name) || db.insertSheet(name);
    if (sh.getLastRow() === 0) {
      var h = CONFIG.DB_TABS[name];
      sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#f1f3f4');
      sh.setFrozenRows(1);
    }
  });
  var first = db.getSheetByName('Sheet1');
  if (first && db.getSheets().length > 1 && first.getLastRow() === 0) db.deleteSheet(first);

  // Settings: add any missing keys with their default values
  var st = db.getSheetByName('Settings');
  var have = st.getLastRow() > 1 ? st.getRange(2, 1, st.getLastRow() - 1, 1).getValues().map(function (r) { return r[0]; }) : [];
  var desc = {
    ETA_WINDOW_DAYS: 'Upcoming ETA window (days)', TASK_WINDOW_DAYS: 'Upcoming task window (days)',
    QC_DEFECT_ALERT_PCT: 'QC batch reject % that triggers a red alert', QC_MIN_CHECKED_UNITS: 'Ignore batches with fewer checked units',
    SERVICE_ALERT_PCT: 'Service qty ÷ units sold that triggers an alert (%)', RETURN_ALERT_PCT: 'Retur qty ÷ units sold that triggers an alert (%)',
    RATE_MIN_UNITS_SOLD: 'Only judge SKUs that sold at least this many units this year', ACTIVE_MONTHS: '"Active product" = sold in the last N months'
  };
  Object.keys(CONFIG.DEFAULT_SETTINGS).forEach(function (k) {
    if (have.indexOf(k) < 0) st.appendRow([k, CONFIG.DEFAULT_SETTINGS[k], desc[k] || '']);
  });

  // Register the owner as Admin
  var owner = Session.getEffectiveUser().getEmail();
  var us = db.getSheetByName('Users');
  var emails = us.getLastRow() > 1 ? us.getRange(2, 1, us.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]).toLowerCase(); }) : [];
  if (owner && emails.indexOf(owner.toLowerCase()) < 0) us.appendRow([owner, 'Annisa', 'Admin', true, new Date()]);

  logChange_('System', 'setup', '', 'Database ready: ' + db.getUrl());
  Logger.log('Database sheet: ' + db.getUrl());
  Logger.log(JSON.stringify(checkSources(), null, 2));
  return db.getUrl();
}

/** Run from the editor to see whether every source can be read. */
function checkSources() {
  var out = [];
  var S = CONFIG.SOURCES;
  [['PSI', 'psi'], ['PSI', 'eta'], ['PSI', 'plan'], ['MASTER', 'all'], ['SERVICE', 'cases'], ['SERVICE', 'dashboard'], ['PRODUCT_INFO', 'pending']]
    .forEach(function (p) {
      var src = S[p[0]], tab = src.tabs[p[1]];
      try {
        var sh = SpreadsheetApp.openById(src.id).getSheetByName(tab);
        if (!sh) throw new Error('Tab "' + tab + '" not found');
        out.push({ source: src.label, tab: tab, ok: true, rows: sh.getLastRow(), url: 'https://docs.google.com/spreadsheets/d/' + src.id + '/edit#gid=' + sh.getSheetId() });
      } catch (e) {
        out.push({ source: src.label, tab: tab, ok: false, error: String(e.message || e) });
      }
    });
  try {
    var f = DriveApp.getFolderById(S.DRIVE_DOCS.folderId);
    out.push({ source: S.DRIVE_DOCS.label, tab: f.getName(), ok: true, url: f.getUrl() });
  } catch (e) { out.push({ source: S.DRIVE_DOCS.label, tab: '', ok: false, error: String(e.message || e) }); }
  out.push({ source: 'PO & ETA', tab: '', ok: false, pending: true, error: 'Belum ada sumber data (akan diberikan)' });
  out.push({ source: 'Sourcing & Supplier', tab: '', ok: false, pending: true, error: 'Belum ada sumber data (akan diberikan)' });
  var db = getDb_();
  out.push(db ? { source: 'Dashboard Database', tab: 'Tasks / Users / Settings', ok: true, url: db.getUrl() }
              : { source: 'Dashboard Database', tab: '', ok: false, error: 'Run setup() first' });
  return out;
}

/* ===================== DATA FOR THE BROWSER ====================== */

/** Home dashboard data. force = true skips the 10-minute cache. */
function getHomeData(force) {
  requireUser_();
  var cache = CacheService.getScriptCache();
  if (!force) {
    var hit = cache.get('home_v1');
    if (hit) return hit;
  }
  var errors = [];
  function read(label, fn) {
    try { return fn(); } catch (e) { errors.push(label + ': ' + (e.message || e)); return null; }
  }
  var S = CONFIG.SOURCES;
  var psiSS = read('NEW PSI', function () { return SpreadsheetApp.openById(S.PSI.id); });
  var svcSS = read('Sales x service x retur', function () { return SpreadsheetApp.openById(S.SERVICE.id); });
  var infoSS = read('Product Info untuk Design', function () { return SpreadsheetApp.openById(S.PRODUCT_INFO.id); });
  var masterSS = read('Master SKU', function () { return SpreadsheetApp.openById(S.MASTER.id); });

  var src = {
    psi: psiSS && read('PSI 2026', function () { return tabValues_(psiSS, S.PSI.tabs.psi, 1, 1); }),
    plan: psiSS && read('New Product Plan', function () { return tabValues_(psiSS, S.PSI.tabs.plan, 1, 1, 8); }),
    eta: psiSS && read('TGL ETA', function () { return tabValues_(psiSS, S.PSI.tabs.eta, 1, 1, 6); }),
    master: masterSS && read('Master SKU', function () {
      return tabValues_(masterSS, S.MASTER.tabs.all, S.MASTER.firstDataRow, CONFIG.COLS.MASTER.brand, 4); }),
    qc: svcSS && read('QC Gudang', function () {
      var c = CONFIG.COLS.QC; return tabValues_(svcSS, S.SERVICE.tabs.dashboard, 1, c.firstCol, c.lastCol - c.firstCol + 1); }),
    cases: svcSS && read('Data Service Retur', function () { return tabValues_(svcSS, S.SERVICE.tabs.cases, 1, 1, 26); }),
    pending: infoSS && read('PENDINGAN', function () { return tabValues_(infoSS, S.PRODUCT_INFO.tabs.pending, 1, 1, 8); }),
    tasks: read('Tasks', function () { var db = getDb_(); return db ? tabValues_(db, 'Tasks', 1, 1, 14) : null; })
  };
  var data = computeHome_(src, new Date(), getSettings_(), CONFIG.COLS, CONFIG.PSI_YEAR);
  data.errors = errors;
  data.generatedAt = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'dd MMM yyyy, HH:mm');
  var json = JSON.stringify(data);
  try { cache.put('home_v1', json, CONFIG.CACHE_MINUTES * 60); } catch (e) { /* too large to cache: fine */ }
  return json;
}

/** Live status of every source, for the module pages and the Settings page. */
function getSourceStatus() {
  requireUser_();
  return JSON.stringify(checkSources());
}

function getDbUrl() {
  requireUser_('Admin');
  var db = getDb_();
  return db ? db.getUrl() : '';
}

/* ============================ HELPERS ============================ */

/** Read a block from a tab: from (row, col) to the last row, `width` columns (default: to last column). */
function tabValues_(ss, tabName, row, col, width) {
  var sh = ss.getSheetByName(tabName);
  if (!sh) throw new Error('Tab "' + tabName + '" not found');
  var last = sh.getLastRow();
  if (last < row) return [];
  var w = width || Math.max(1, sh.getLastColumn() - col + 1);
  return sh.getRange(row, col, last - row + 1, w).getValues();
}

function getDb_() {
  var id = PropertiesService.getScriptProperties().getProperty('DB_ID');
  if (!id) return null;
  try { return SpreadsheetApp.openById(id); } catch (e) { return null; }
}

function getSettings_() {
  var s = JSON.parse(JSON.stringify(CONFIG.DEFAULT_SETTINGS));
  var db = getDb_();
  var sh = db && db.getSheetByName('Settings');
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) {
      var k = String(r[0]).trim(), v = Number(r[1]);
      if (s.hasOwnProperty(k) && isFinite(v) && r[1] !== '') s[k] = v;
    });
  }
  return s;
}

var API_USER_ = null; // set by Api.gs when a request comes from the GitHub Pages site

function currentUser_() {
  if (API_USER_) return API_USER_;
  return userByEmail_(Session.getActiveUser().getEmail());
}

/** Who this email is: owner = Admin; others must be listed (Active = TRUE) in Database › Users. */
function userByEmail_(email) {
  email = String(email || '').trim().toLowerCase();
  var owner = (Session.getEffectiveUser().getEmail() || '').toLowerCase();
  var u = { email: email, name: '', role: '', allowed: false };
  if (email && email === owner) { u.role = 'Admin'; u.allowed = true; }
  var db = getDb_();
  var sh = db && db.getSheetByName('Users');
  if (sh && sh.getLastRow() > 1 && email) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(function (r) {
      if (String(r[0]).trim().toLowerCase() === email && (r[3] === true || String(r[3]).toUpperCase() === 'TRUE')) {
        u.name = String(r[1]); u.role = u.role || String(r[2]); u.allowed = true;
      }
    });
  }
  return u;
}

function requireUser_(role) {
  var u = currentUser_();
  if (!u.allowed) throw new Error('Akses ditolak');
  if (role && u.role !== role && u.role !== 'Admin') throw new Error('Hanya untuk ' + role);
  return u;
}

function logChange_(module, action, recordId, details) {
  try {
    var db = getDb_();
    var sh = db && db.getSheetByName('ChangeLog');
    if (sh) sh.appendRow([new Date(), (API_USER_ && API_USER_.email) || Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail(), module, action, recordId, details]);
  } catch (e) { /* logging must never break the app */ }
}
