/**
 * CORE — pure calculations. No Google services are used in this file,
 * so the same logic can be tested outside Apps Script.
 * Every input is a 2-D array of cell values (numbers, text or Dates).
 * A source that is missing is passed as null and every figure that
 * depends on it comes back as "no data" instead of a made-up number.
 */

var MONTHS_EN = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
var MONTH_ALIASES = {
  jan: 0, january: 0, januari: 0,
  feb: 1, february: 1, februari: 1,
  mar: 2, march: 2, maret: 2,
  apr: 3, april: 3,
  may: 4, mei: 4,
  jun: 5, june: 5, juni: 5,
  jul: 6, july: 6, juli: 6,
  aug: 7, august: 7, agu: 7, agustus: 7, agt: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9, okt: 9, oktober: 9,
  nov: 10, november: 10, nop: 10,
  dec: 11, december: 11, des: 11, desember: 11
};

function str_(v) { return v === null || v === undefined ? '' : String(v).trim(); }
function key_(v) { return str_(v).toUpperCase().replace(/\s+/g, ''); }

/** Number from a cell: accepts numbers, "3,000 ", "14.208" (id-ID thousands), "4,09" (id-ID decimal). */
function num_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  var s = str_(v);
  if (!s || s === '-' || s.charAt(0) === '#') return null;
  s = s.replace(/\s/g, '').replace(/%$/, '');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');      // 14.208 / 3.268,00
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');                   // 3,000 / 1,899
  else if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');                                      // 4,09
  var n = Number(s);
  return isFinite(n) ? n : null;
}

function ymd_(d) {
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
function dayStart_(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function daysBetween_(a, b) { return Math.round((dayStart_(b) - dayStart_(a)) / 86400000); }

/** Date from a cell: Date objects, ISO "2026-01-01", US "12/7/2026", or "8 January 2027". */
function date_(v, opts) {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : dayStart_(v);
  var s = str_(v);
  if (!s) return null;
  var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    var a = +m[1], b = +m[2];
    var dayFirst = opts && opts.dayFirst;
    if (a > 12) dayFirst = true; else if (b > 12) dayFirst = false;
    return dayFirst ? new Date(+m[3], b - 1, a) : new Date(+m[3], a - 1, b);
  }
  m = s.match(/^(\d{1,2})\s+([a-zA-Z]+)\.?\s+(\d{4})$/);
  if (m && MONTH_ALIASES[m[2].toLowerCase()] !== undefined) return new Date(+m[3], MONTH_ALIASES[m[2].toLowerCase()], +m[1]);
  return null;
}

/**
 * Free-text ETA → approximate date.
 * "arrived" → {arrived:true}; "End of Nov 2026" → 30 Nov 2026 (approx);
 * "Mid September 2026" → 15 Sep; "Early Dec 2026" → 5 Dec; "8 oct 2026" → exact.
 */
function parseEta_(v) {
  if (v instanceof Date) return { date: dayStart_(v), approx: false, arrived: false, text: ymd_(v) };
  var text = str_(v);
  var s = text.toLowerCase().replace(/\s+/g, ' ');
  if (!s) return null;
  if (/arrived|sudah datang|received/.test(s)) return { arrived: true, text: text };
  var exact = date_(text);
  if (exact) return { date: exact, approx: false, arrived: false, text: text };
  var m = s.match(/^(early|beginning of|awal|mid|middle of|pertengahan|end of|end|late|akhir)?\s*([a-z]+)\.?\s+(\d{4})$/);
  if (!m || MONTH_ALIASES[m[2]] === undefined) return { unparsed: true, arrived: false, text: text };
  var y = +m[3], mo = MONTH_ALIASES[m[2]], part = m[1] || '';
  var day;
  if (/early|beginning|awal/.test(part)) day = 5;
  else if (/mid|middle|pertengahan/.test(part)) day = 15;
  else if (/end|late|akhir/.test(part)) day = new Date(y, mo + 1, 0).getDate();
  else day = new Date(y, mo + 1, 0).getDate(); // month only → treat as end of month
  return { date: new Date(y, mo, day), approx: true, arrived: false, text: text };
}

function pct_(a, b) { return b ? Math.round((a / b) * 10000) / 100 : null; }

function kpi_(key, label, value, opts) {
  opts = opts || {};
  return {
    key: key, label: label,
    value: value, // null = Data belum tersedia
    unit: opts.unit || '',
    sub: opts.sub || '',
    status: value === null ? 'none' : (opts.status || 'ok'),
    source: opts.source || '',
    definition: opts.definition || '',
    target: opts.target || ''
  };
}

/* ------------------------------------------------------------------ */
/* Readers that turn raw sheet rows into clean records                 */
/* ------------------------------------------------------------------ */

/** PSI 2026: header row + data rows. Monthly totals found by "Total Sales" headers, in order Jan..Dec. */
function readPsi_(values, cols) {
  if (!values || values.length < 2) return null;
  var header = values[0].map(str_);
  var monthCols = [];
  header.forEach(function (h, i) { if (/^total sales/i.test(h)) monthCols.push(i); });
  var items = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var sku = str_(row[cols.sku - 1]);
    if (!sku) continue;
    var months = monthCols.map(function (c) { return num_(row[c]) || 0; });
    items.push({
      sku: sku,
      cls: str_(row[cols.cls - 1]),
      goodStock: num_(row[cols.goodStock - 1]),
      readyToSell: num_(row[cols.readyToSell - 1]),
      blmQc: num_(row[cols.blmQc - 1]),
      months: months,
      total: months.reduce(function (a, b) { return a + b; }, 0)
    });
  }
  return { items: items, monthCount: monthCols.length };
}

function readPlan_(values) {
  if (!values || values.length < 2) return null;
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var sku = str_(row[1]);
    if (!sku) continue;
    out.push({ brand: str_(row[0]), sku: sku, desc: str_(row[2]), status: str_(row[3]).toUpperCase(),
               progress: str_(row[4]), qty: num_(row[5]), est: str_(row[6]), note: str_(row[7]) });
  }
  return out;
}

function readEta_(values) {
  if (!values || values.length < 2) return null;
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var sku = str_(row[0]).replace(/\n/g, ' ').trim(), name = str_(row[1]).replace(/\s*\n\s*/g, ' ');
    var etaRaw = row[3];
    if (!sku && !name) continue;
    if (!str_(etaRaw) && !(etaRaw instanceof Date)) continue;
    out.push({ sku: sku, name: name, qty: num_(row[2]), eta: parseEta_(etaRaw), received: str_(row[4]), note: str_(row[5]), row: r + 1 });
  }
  return out;
}

/** QC block from DASHBOARD!AE:AT (row 1 = header). */
function readQc_(values, c) {
  if (!values || values.length < 2) return null;
  var off = c.firstCol; // values[0][0] is column AE
  function at(row, col) { return row[col - off]; }
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var name = str_(at(row, c.name));
    var dateIn = date_(at(row, c.dateIn));
    var qty = num_(at(row, c.qty));
    if (!name || !dateIn || !qty) continue; // skips the blank and placeholder rows
    out.push({
      name: name, sku: str_(at(row, c.skuPsi)) || name, skuMatched: !!str_(at(row, c.skuPsi)),
      dateIn: dateIn, batch: str_(at(row, c.batch)),
      target: date_(at(row, c.target)), done: str_(at(row, c.done)),
      qty: qty, good: num_(at(row, c.good)) || 0, reject: num_(at(row, c.reject)) || 0,
      remaining: num_(at(row, c.remaining)) || 0
    });
  }
  return out;
}

function readCases_(values, c) {
  if (!values || values.length < 2) return null;
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var kat = str_(row[c.kategori - 1]);
    if (!kat) continue;
    out.push({
      date: date_(row[c.date - 1]), kategori: kat, sku: str_(row[c.skuPsi - 1]),
      itemCode: str_(row[c.itemCode - 1]), qty: num_(row[c.qty - 1]) || 0,
      kelompok: str_(row[c.kelompok - 1]), batch: str_(row[c.batch - 1])
    });
  }
  return out;
}

function readPending_(values, c) {
  if (!values || values.length < 2) return null;
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var product = str_(row[c.product - 1]), item = str_(row[c.item - 1]);
    if (!product || !item) continue;
    out.push({ brand: str_(row[c.brand - 1]), product: product, item: item, team: str_(row[c.team - 1]),
               deadline: str_(row[c.deadline - 1]), status: str_(row[c.status - 1]).toUpperCase(),
               notes: str_(row[c.notes - 1]) });
  }
  return out;
}

function readTasks_(values) {
  if (!values || values.length < 1) return null; // header-only tab = connected, zero tasks
  var head = values[0].map(function (h) { return str_(h).toLowerCase(); });
  function col(name, fallback) { var i = head.indexOf(name); return i >= 0 ? i : fallback; }
  var cName = col('task name', 1), cSku = col('related sku', 2), cCat = col('category', 3), cPic = col('pic', 5),
      cDl = col('deadline', 7), cPri = col('priority', 8), cSt = col('status', 9), cId = col('task id', 0);
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    if (!str_(row[cName])) continue;
    out.push({ id: str_(row[cId]), name: str_(row[cName]), sku: str_(row[cSku]), category: str_(row[cCat]),
               pic: str_(row[cPic]), deadline: date_(row[cDl]), priority: str_(row[cPri]), status: str_(row[cSt]) || 'Not Started' });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Home dashboard                                                     */
/* ------------------------------------------------------------------ */

/**
 * @param src   {psi, plan, eta, qc, cases, pending, tasks, master}  — raw 2-D arrays or null
 * @param today Date
 * @param S     settings (thresholds)
 * @param C     CONFIG.COLS
 * @param year  PSI year
 */
function computeHome_(src, today, S, C, year) {
  today = dayStart_(today);
  var psi = readPsi_(src.psi, C.PSI);
  var plan = readPlan_(src.plan);
  var eta = readEta_(src.eta);
  var qc = readQc_(src.qc, C.QC);
  var cases = readCases_(src.cases, C.CASES);
  var pending = readPending_(src.pending, C.PENDING);
  var tasks = readTasks_(src.tasks);
  var names = {};
  if (src.master) src.master.forEach(function (r) { var k = key_(r[1]); if (k) names[k] = { brand: str_(r[0]), desc: str_(r[2]) }; });
  function label(sku) { var n = names[key_(sku)]; return n && n.desc ? n.desc : ''; }

  var kpis = [], attention = [], upcoming = { eta: null, qc: null, approvals: null, training: null, tasks: null };

  /* 1. Products under development */
  if (plan) {
    var dev = {};
    plan.forEach(function (p) { if (p.status === 'NPD' && !/^arrived$/i.test(p.progress)) dev[key_(p.sku)] = p; });
    var devList = Object.keys(dev).map(function (k) { return dev[k]; });
    kpis.push(kpi_('dev', 'Products Under Development', devList.length, {
      sub: summarizeBy_(devList, function (p) { return p.progress || 'No progress'; }),
      source: 'NEW PSI › New Product Plan',
      definition: 'Distinct SKUs with Status = NPD and Progress not "Arrived".', target: 'sourcing' }));
  } else kpis.push(kpi_('dev', 'Products Under Development', null, { source: 'NEW PSI › New Product Plan' }));

  /* 2. Active products */
  if (psi) {
    var m = today.getFullYear() === year ? today.getMonth() : 11;
    var from = Math.max(0, m - (S.ACTIVE_MONTHS - 1));
    var active = psi.items.filter(function (it) {
      for (var i = from; i <= m; i++) if ((it.months[i] || 0) > 0) return true;
      return false;
    });
    kpis.push(kpi_('active', 'Active Products', active.length, {
      sub: 'of ' + psi.items.length + ' SKUs in PSI ' + year,
      source: 'NEW PSI › PSI ' + year,
      definition: 'SKUs with sales in the last ' + S.ACTIVE_MONTHS + ' months (' + MONTHS_EN[from] + '–' + MONTHS_EN[m] + ' ' + year + ').',
      target: 'psi' }));
  } else kpis.push(kpi_('active', 'Active Products', null, { source: 'NEW PSI › PSI ' + year }));

  /* 3–4. Purchase orders: no source yet */
  kpis.push(kpi_('po_open', 'Ongoing Purchase Orders', null, { source: 'PO & ETA sheet (not connected yet)', target: 'po' }));
  kpis.push(kpi_('po_delay', 'Delayed Purchase Orders', null, { source: 'PO & ETA sheet (not connected yet)', target: 'po' }));

  /* 5. Upcoming ETA */
  if (eta) {
    var soon = [], late = [], unparsed = 0;
    eta.forEach(function (e) {
      if (!e.eta || e.eta.arrived) return;
      if (e.eta.unparsed) { unparsed++; return; }
      var d = daysBetween_(today, e.eta.date);
      var rec = { sku: e.sku || e.name, name: e.name || label(e.sku), qty: e.qty, etaText: e.eta.text,
                  date: ymd_(e.eta.date), approx: e.eta.approx, days: d };
      if (d < 0) late.push(rec); else if (d <= S.ETA_WINDOW_DAYS) soon.push(rec);
    });
    soon.sort(function (a, b) { return a.days - b.days; });
    late.sort(function (a, b) { return a.days - b.days; });
    kpis.push(kpi_('eta', 'Upcoming ETA', soon.length, {
      sub: sumQty_(soon) + ' units in the next ' + S.ETA_WINDOW_DAYS + ' days',
      status: late.length ? 'warn' : 'ok',
      source: 'NEW PSI › TGL ETA',
      definition: 'Shipment lines not marked "arrived" whose ETA falls within ' + S.ETA_WINDOW_DAYS +
        ' days. Text ETAs are approximated: Early = 5th, Mid = 15th, End = last day of the month.',
      target: 'po' }));
    upcoming.eta = soon;
    if (late.length) attention.push({
      level: late.some(function (x) { return x.days < -30; }) ? 'crit' : 'warn',
      title: late.length + ' shipment line' + (late.length > 1 ? 's' : '') + ' past ETA but not marked "arrived"',
      detail: 'Either delayed, or arrived and TGL ETA not updated.',
      items: late.slice(0, 8).map(function (x) { return x.sku + ' · ' + fmt_(x.qty) + ' pcs · ETA ' + x.etaText + ' (' + (-x.days) + ' days ago)'; }),
      more: Math.max(0, late.length - 8), source: 'NEW PSI › TGL ETA', target: 'po' });
  } else kpis.push(kpi_('eta', 'Upcoming ETA', null, { source: 'NEW PSI › TGL ETA' }));

  /* 6–7. Warehouse QC */
  if (qc) {
    var waiting = qc.filter(function (b) { return b.remaining > 0; });
    var waitingSkus = uniq_(waiting.map(function (b) { return key_(b.sku); }));
    var overdueQc = waiting.filter(function (b) { return b.target && b.target < today; });
    kpis.push(kpi_('qc_wait', 'Products Awaiting QC', waitingSkus.length, {
      sub: fmt_(sumBy_(waiting, 'remaining')) + ' units in ' + waiting.length + ' batches not yet checked',
      status: overdueQc.length ? 'warn' : 'ok',
      source: 'Sales x service x retur › DASHBOARD (QC Gudang, cols AE–AT)',
      definition: 'Distinct SKUs with at least one incoming batch where "Sisa" (units not yet checked) > 0.',
      target: 'qc' }));
    var y = qc.filter(function (b) { return b.dateIn.getFullYear() === year; });
    var checked = sumBy_(y, 'good') + sumBy_(y, 'reject');
    var rej = sumBy_(y, 'reject');
    var rate = pct_(rej, checked);
    kpis.push(kpi_('defect', 'Total Defect Rate (QC Gudang)', rate, {
      unit: '%', sub: fmt_(rej) + ' rejected of ' + fmt_(checked) + ' checked · batches in ' + year,
      status: rate !== null && rate >= S.QC_DEFECT_ALERT_PCT ? 'crit' : 'ok',
      source: 'Sales x service x retur › DASHBOARD (QC Gudang)',
      definition: 'Reject ÷ (Good + Reject) for batches that entered the warehouse in ' + year + '. Units not yet checked are excluded.',
      target: 'qc' }));
    upcoming.qc = waiting.slice().sort(function (a, b) { return (a.target || a.dateIn) - (b.target || b.dateIn); })
      .slice(0, 12).map(function (b) {
        return { sku: b.sku, batch: b.batch, remaining: b.remaining, dateIn: ymd_(b.dateIn),
                 target: b.target ? ymd_(b.target) : '', days: b.target ? daysBetween_(today, b.target) : null };
      });
    if (overdueQc.length) attention.push({
      level: 'warn', title: overdueQc.length + ' QC batch' + (overdueQc.length > 1 ? 'es' : '') + ' past target date, not fully checked',
      detail: fmt_(sumBy_(overdueQc, 'remaining')) + ' units still waiting.',
      items: overdueQc.sort(function (a, b) { return a.target - b.target; }).slice(0, 8).map(function (b) {
        return b.sku + ' · batch ' + (b.batch || '-') + ' · ' + fmt_(b.remaining) + ' units left · target ' + ymd_(b.target); }),
      more: Math.max(0, overdueQc.length - 8), source: 'QC Gudang', target: 'qc' });
    var hi = y.filter(function (b) {
      var ch = b.good + b.reject; return ch >= S.QC_MIN_CHECKED_UNITS && pct_(b.reject, ch) >= S.QC_DEFECT_ALERT_PCT; })
      .sort(function (a, b) { return pct_(b.reject, b.good + b.reject) - pct_(a.reject, a.good + a.reject); });
    if (hi.length) attention.push({
      level: 'crit', title: hi.length + ' batch' + (hi.length > 1 ? 'es' : '') + ' with QC defect rate ≥ ' + S.QC_DEFECT_ALERT_PCT + '% (' + year + ')',
      detail: 'Reject ÷ checked units per incoming batch.',
      items: hi.slice(0, 8).map(function (b) { return b.sku + ' · batch ' + (b.batch || '-') + ' · ' + pct_(b.reject, b.good + b.reject) + '% (' + fmt_(b.reject) + '/' + fmt_(b.good + b.reject) + ')'; }),
      more: Math.max(0, hi.length - 8), source: 'QC Gudang', target: 'qc' });
  } else {
    kpis.push(kpi_('qc_wait', 'Products Awaiting QC', null, { source: 'QC Gudang' }));
    kpis.push(kpi_('defect', 'Total Defect Rate (QC Gudang)', null, { source: 'QC Gudang' }));
  }

  /* Service & return rates (attention only) */
  if (cases && psi) {
    var sold = {};
    psi.items.forEach(function (it) { sold[key_(it.sku)] = (sold[key_(it.sku)] || 0) + it.total; });
    var svc = {}, ret = {};
    cases.forEach(function (c) {
      if (!c.sku || !c.date || c.date.getFullYear() !== year) return;
      var k = key_(c.sku);
      if (/^service$/i.test(c.kategori)) svc[k] = (svc[k] || 0) + c.qty;
      else if (/^retur$/i.test(c.kategori)) ret[k] = (ret[k] || 0) + c.qty;
    });
    [['svc', svc, S.SERVICE_ALERT_PCT, 'service'], ['ret', ret, S.RETURN_ALERT_PCT, 'return']].forEach(function (t) {
      var list = Object.keys(t[1]).filter(function (k) { return (sold[k] || 0) >= S.RATE_MIN_UNITS_SOLD; })
        .map(function (k) { return { sku: k, qty: t[1][k], sold: sold[k], rate: pct_(t[1][k], sold[k]) }; })
        .filter(function (x) { return x.rate >= t[2]; })
        .sort(function (a, b) { return b.rate - a.rate; });
      if (list.length) attention.push({
        level: list[0].rate >= t[2] * 2 ? 'crit' : 'warn',
        title: list.length + ' SKU' + (list.length > 1 ? 's' : '') + ' with ' + t[3] + ' rate ≥ ' + t[2] + '% (' + year + ')',
        detail: (t[3] === 'service' ? 'Service' : 'Retur') + ' qty ÷ units sold in PSI ' + year + ', SKUs that sold ≥ ' + S.RATE_MIN_UNITS_SOLD + ' units.',
        items: list.slice(0, 8).map(function (x) { return x.sku + ' · ' + x.rate + '% (' + fmt_(x.qty) + ' of ' + fmt_(x.sold) + ' sold)'; }),
        more: Math.max(0, list.length - 8), source: 'Data Service Retur + PSI ' + year, target: 'perf' });
    });
  }

  /* 8. Awaiting design approval */
  if (pending) {
    var open = pending.filter(function (p) { return !/^SELESAI|^DONE|^APPROVED/.test(p.status); });
    var prods = uniq_(open.map(function (p) { return key_(p.product); }));
    kpis.push(kpi_('approval', 'Products Awaiting Approval', prods.length, {
      sub: open.length + ' design items open',
      status: open.length ? 'warn' : 'ok',
      source: 'Product Info untuk Design › PENDINGAN',
      definition: 'Distinct products with at least one design item whose Status is not "SELESAI".',
      target: 'info' }));
    upcoming.approvals = groupPending_(open);
    if (open.length) attention.push({
      level: 'warn', title: prods.length + ' product' + (prods.length > 1 ? 's' : '') + ' with pending design items',
      detail: open.length + ' items without status SELESAI.',
      items: upcoming.approvals.slice(0, 8).map(function (g) { return g.product + ' · ' + g.items.join(', '); }),
      more: Math.max(0, upcoming.approvals.length - 8), source: 'PENDINGAN', target: 'info' });
  } else kpis.push(kpi_('approval', 'Products Awaiting Approval', null, { source: 'PENDINGAN' }));

  /* 9–10. Tasks */
  if (tasks) {
    var openT = tasks.filter(function (t) { return !/^completed$/i.test(t.status); });
    var overdueT = openT.filter(function (t) { return t.deadline && t.deadline < today; });
    kpis.push(kpi_('tasks', 'Pending Tasks', openT.length, { source: 'Dashboard Database › Tasks',
      definition: 'Tasks with any status other than Completed.', target: 'tasks' }));
    kpis.push(kpi_('overdue', 'Overdue Tasks', overdueT.length, { status: overdueT.length ? 'crit' : 'ok',
      source: 'Dashboard Database › Tasks', definition: 'Open tasks whose deadline is before today.', target: 'tasks' }));
    upcoming.tasks = openT.filter(function (t) { return t.deadline && daysBetween_(today, t.deadline) <= S.TASK_WINDOW_DAYS; })
      .sort(function (a, b) { return a.deadline - b.deadline; }).slice(0, 10)
      .map(function (t) { return { name: t.name, sku: t.sku, pic: t.pic, deadline: ymd_(t.deadline), days: daysBetween_(today, t.deadline), status: t.status }; });
    if (overdueT.length) attention.push({ level: 'crit', title: overdueT.length + ' overdue task' + (overdueT.length > 1 ? 's' : ''),
      detail: '', items: overdueT.slice(0, 8).map(function (t) { return t.name + ' · due ' + ymd_(t.deadline) + (t.pic ? ' · ' + t.pic : ''); }),
      more: Math.max(0, overdueT.length - 8), source: 'Tasks', target: 'tasks' });
  } else {
    kpis.push(kpi_('tasks', 'Pending Tasks', null, { source: 'Dashboard Database › Tasks' }));
    kpis.push(kpi_('overdue', 'Overdue Tasks', null, { source: 'Dashboard Database › Tasks' }));
  }

  // Delayed POs can't be judged without a PO source — say so instead of hiding it.
  attention.push({ level: 'none', title: 'Delayed POs: waiting for the PO & ETA sheet', detail: 'Connect the PO sheet to enable this check.',
                   items: [], more: 0, source: 'PO & ETA', target: 'po' });

  var order = { crit: 0, warn: 1, none: 2 };
  attention.sort(function (a, b) { return order[a.level] - order[b.level]; });

  // reorder KPIs into the order requested in the brief
  var want = ['dev', 'active', 'po_open', 'po_delay', 'eta', 'qc_wait', 'defect', 'approval', 'tasks', 'overdue'];
  kpis.sort(function (a, b) { return want.indexOf(a.key) - want.indexOf(b.key); });

  return { asOf: ymd_(today), year: year, kpis: kpis, attention: attention, upcoming: upcoming };
}

function groupPending_(rows) {
  var g = {}, order = [];
  rows.forEach(function (p) {
    var k = key_(p.product);
    if (!g[k]) { g[k] = { brand: p.brand, product: p.product, items: [], teams: [] }; order.push(k); }
    g[k].items.push(p.item);
    if (p.team && g[k].teams.indexOf(p.team) < 0) g[k].teams.push(p.team);
  });
  return order.map(function (k) { return g[k]; });
}
function uniq_(a) { var s = {}; a.forEach(function (x) { if (x) s[x] = 1; }); return Object.keys(s); }
function sumBy_(a, f) { return a.reduce(function (s, x) { return s + (x[f] || 0); }, 0); }
function sumQty_(a) { return fmt_(sumBy_(a, 'qty')); }
function fmt_(n) { return n === null || n === undefined ? '-' : Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function summarizeBy_(a, f) {
  var c = {}; a.forEach(function (x) { var k = f(x); c[k] = (c[k] || 0) + 1; });
  return Object.keys(c).map(function (k) { return c[k] + ' ' + k.toLowerCase(); }).join(' · ');
}
