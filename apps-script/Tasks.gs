/**
 * TRACKING KERJAAN — task list stored in "LEKA Dashboard — Database" › Tasks.
 * Columns are found by their header name, so rows typed straight into the
 * sheet are read correctly even if a column was moved.
 */

var TASK_CATEGORIES = ['Sourcing', 'Product Research', 'Negotiation', 'Purchasing', 'Product Development',
  'Design Approval', 'QC', 'Training', 'Sales Evaluation', 'Other'];
var TASK_STATUSES = ['Not Started', 'In Progress', 'Waiting for Supplier', 'Waiting for Brand Approval',
  'Waiting for Warehouse', 'Waiting for Other Team', 'Completed', 'On Hold'];
var TASK_PRIORITIES = ['High', 'Medium', 'Low'];

function taskSheet_() {
  var db = getDb_();
  if (!db) throw new Error('Database belum dibuat. Jalankan setup() dulu.');
  var sh = db.getSheetByName('Tasks');
  if (!sh) throw new Error('Tab "Tasks" tidak ditemukan di Database.');
  return sh;
}

/** Header name → column number (1-based). Adds any missing standard column at the end. */
function taskCols_(sh) {
  var lastCol = Math.max(1, sh.getLastColumn());
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim().toLowerCase(); });
  var map = {};
  CONFIG.DB_TABS.Tasks.forEach(function (name) {
    var i = head.indexOf(name.toLowerCase());
    if (i < 0) { lastCol++; sh.getRange(1, lastCol).setValue(name).setFontWeight('bold'); i = lastCol - 1; head[i] = name.toLowerCase(); }
    map[name] = i + 1;
  });
  map._width = lastCol;
  return map;
}

function fmtDay_(v) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, CONFIG.TIMEZONE, 'yyyy-MM-dd');
  var d = date_(v);
  return d ? ymd_(d) : String(v || '').trim();
}

/** All tasks for the page. Rows typed by hand without an ID get one. */
function getTasks() {
  var u = requireUser_();
  var sh = taskSheet_(), c = taskCols_(sh);
  var last = sh.getLastRow();
  var out = [];
  if (last >= 2) {
    var vals = sh.getRange(2, 1, last - 1, c._width).getValues();
    vals.forEach(function (r, i) {
      var name = String(r[c['Task Name'] - 1] || '').trim();
      if (!name) return;
      var id = String(r[c['Task ID'] - 1] || '').trim();
      if (!id) { id = newTaskId_(); sh.getRange(i + 2, c['Task ID']).setValue(id); }
      out.push({
        id: id, name: name,
        sku: String(r[c['Related SKU'] - 1] || '').trim(),
        category: String(r[c['Category'] - 1] || '').trim(),
        description: String(r[c['Description'] - 1] || '').trim(),
        pic: String(r[c['PIC'] - 1] || '').trim(),
        created: fmtDay_(r[c['Created Date'] - 1]),
        deadline: fmtDay_(r[c['Deadline'] - 1]),
        priority: String(r[c['Priority'] - 1] || '').trim(),
        status: String(r[c['Status'] - 1] || '').trim() || 'Not Started',
        remarks: String(r[c['Remarks'] - 1] || '').trim(),
        attachment: String(r[c['Attachment'] - 1] || '').trim()
      });
    });
  }
  return JSON.stringify({
    tasks: out, today: Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd'),
    me: { email: u.email, name: u.name }, categories: TASK_CATEGORIES, statuses: TASK_STATUSES, priorities: TASK_PRIORITIES,
    sheetUrl: getDb_().getUrl() + '#gid=' + sh.getSheetId()
  });
}

/** Create (no id) or update (with id) one task. */
function saveTask(t) {
  var u = requireUser_();
  if (!t || !String(t.name || '').trim()) throw new Error('Task Name wajib diisi.');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = taskSheet_(), c = taskCols_(sh);
    var row = t.id ? findTaskRow_(sh, c, t.id) : 0;
    var isNew = !row;
    if (isNew) { row = sh.getLastRow() + 1; t.id = newTaskId_(); }
    var who = u.email || Session.getEffectiveUser().getEmail();
    var set = function (col, v) { sh.getRange(row, c[col]).setValue(v); };
    set('Task ID', t.id);
    set('Task Name', String(t.name).trim());
    set('Related SKU', t.sku || '');
    set('Category', t.category || '');
    set('Description', t.description || '');
    set('PIC', t.pic || '');
    if (isNew) set('Created Date', new Date());
    set('Deadline', t.deadline ? date_(t.deadline) : '');
    set('Priority', t.priority || '');
    set('Status', t.status || 'Not Started');
    set('Remarks', t.remarks || '');
    set('Attachment', t.attachment || '');
    set('Updated At', new Date());
    set('Updated By', who);
    logChange_('Tasks', isNew ? 'create' : 'update', t.id, t.name + ' · ' + (t.status || 'Not Started'));
  } finally { lock.releaseLock(); }
  CacheService.getScriptCache().remove('home_v1');
  return t.id;
}

function setTaskStatus(id, status) {
  var u = requireUser_();
  if (TASK_STATUSES.indexOf(status) < 0) throw new Error('Status tidak dikenal: ' + status);
  var sh = taskSheet_(), c = taskCols_(sh), row = findTaskRow_(sh, c, id);
  if (!row) throw new Error('Tugas tidak ditemukan (mungkin sudah dihapus). Klik Refresh.');
  sh.getRange(row, c['Status']).setValue(status);
  sh.getRange(row, c['Updated At']).setValue(new Date());
  sh.getRange(row, c['Updated By']).setValue(u.email || Session.getEffectiveUser().getEmail());
  logChange_('Tasks', 'status', id, status);
  CacheService.getScriptCache().remove('home_v1');
  return true;
}

function deleteTask(id) {
  requireUser_();
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = taskSheet_(), c = taskCols_(sh), row = findTaskRow_(sh, c, id);
    if (!row) throw new Error('Tugas tidak ditemukan (mungkin sudah dihapus). Klik Refresh.');
    var name = sh.getRange(row, c['Task Name']).getValue();
    sh.deleteRow(row);
    logChange_('Tasks', 'delete', id, name);
  } finally { lock.releaseLock(); }
  CacheService.getScriptCache().remove('home_v1');
  return true;
}

function findTaskRow_(sh, c, id) {
  var last = sh.getLastRow();
  if (last < 2 || !id) return 0;
  var ids = sh.getRange(2, c['Task ID'], last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]).trim() === String(id).trim()) return i + 2;
  return 0;
}

function newTaskId_() {
  return 'T' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyMMddHHmmss') + Math.floor(Math.random() * 90 + 10);
}
