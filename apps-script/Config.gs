/**
 * LEKA PRODUCT MANAGEMENT DASHBOARD — CONFIG
 * ------------------------------------------------------------------
 * This is the only file you may need to touch when a sheet moves or a
 * column changes. Column letters refer to the source spreadsheets.
 * The app only READS these sources. It never writes to them.
 */
var CONFIG = {
  APP_NAME: 'LEKA Product Management Dashboard',
  TIMEZONE: 'Asia/Jakarta',
  CACHE_MINUTES: 10,
  PSI_YEAR: 2026,

  SOURCES: {
    PSI: {
      label: 'NEW PSI',
      id: '1dwncu2_U_i-ZronycWHONgvQUs3BGopliV4J3zy9APs',
      tabs: {
        psi: 'PSI 2026',          // header row 1, SKU in column A
        eta: 'TGL ETA',           // SKU | Nama Barang | Qty | ETA range to Randu | Received | Note
        plan: 'New Product Plan', // BRAND | SKU | DESCRIPTION | Status | Progress | QTY | Est Masuk | Note
        klas: 'klas'              // SKU | Good Stock | Run Rate | Klasifikasi
      }
    },
    MASTER: {
      label: 'Master SKU',
      id: '18DwGRy6q-i-iYtyoErardwrM-NLIpMJmErgwVMa1xjA',
      tabs: { all: 'All Data' },  // data from row 5; L = Brand, M = SKU, N = Description, O = Cat
      firstDataRow: 5
    },
    SERVICE: {
      label: 'Sales x service x retur',
      id: '1KNTEWYuEIFZf363PmQgNnWrgfDW4hVCG80iAVyOBnOk',
      tabs: {
        cases: 'Data Service Retur', // header row 1, columns A..Z
        dashboard: 'DASHBOARD'       // warehouse QC block lives in columns AE..AT
      }
    },
    PRODUCT_INFO: {
      label: 'Product Info untuk Design',
      id: '14sLPorhabLrN-Jo1DEHwOSQWcW0qsYggd4EVou69sSc',
      tabs: { pending: 'PENDINGAN ' } // note: the real tab name ends with a space
    },
    DRIVE_DOCS: {
      label: 'Product Documents (Drive)',
      folderId: '1Ky2w4HDh3O5gq5cLa4gLsp05ZSjGKUw3'
    },
    PO: null,       // PO & ETA sheet: not provided yet
    SOURCING: null  // Sourcing & Supplier sheet: not provided yet
  },

  // Column positions (1 = column A). Used instead of header names where
  // headers are duplicated or messy.
  COLS: {
    PSI: { sku: 1, cls: 3, runRate: 6, readyToSell: 12, blmQc: 13, goodStock: 14, gudangExt: 15 },
    MASTER: { brand: 12, sku: 13, desc: 14, cat: 15 },
    CASES: { date: 1, decision: 10, action: 11, itemCode: 12, qty: 13, issue: 15, batch: 18,
             kategori: 22, skuPsi: 24, kelompok: 26 },
    // QC block in DASHBOARD: AF..AT  (AF=32)
    QC: { firstCol: 31 /* AE */, lastCol: 46 /* AT */,
          name: 32, dateIn: 33, batch: 34, target: 40, done: 41, skuPsi: 42,
          qty: 43, good: 44, reject: 45, remaining: 46 },
    PENDING: { brand: 1, product: 2, item: 3, team: 4, deadline: 5, status: 6, done: 7, notes: 8 }
  },

  // Default alert thresholds. Editable later in the Database sheet, tab "Settings".
  DEFAULT_SETTINGS: {
    ETA_WINDOW_DAYS: 30,          // "Upcoming ETA" = arriving within this many days
    TASK_WINDOW_DAYS: 14,         // tasks due within this many days show in Upcoming
    QC_DEFECT_ALERT_PCT: 5,       // batch reject rate at/above this = high defect
    QC_MIN_CHECKED_UNITS: 50,     // ignore tiny batches for the defect alert
    SERVICE_ALERT_PCT: 3,         // service qty / units sold at/above this = high service rate
    RETURN_ALERT_PCT: 3,          // retur qty / units sold at/above this = high return rate
    RATE_MIN_UNITS_SOLD: 100,     // ignore SKUs that sold fewer units this year
    ACTIVE_MONTHS: 3              // "Active product" = sold in the last N months
  },

  DB_NAME: 'LEKA Dashboard — Database',
  DB_TABS: {
    Settings: ['Key', 'Value', 'Description'],
    Users: ['Email', 'Name', 'Role', 'Active', 'Added At'],
    Tasks: ['Task ID', 'Task Name', 'Related SKU', 'Category', 'Description', 'PIC', 'Created Date',
            'Deadline', 'Priority', 'Status', 'Remarks', 'Attachment', 'Updated At', 'Updated By'],
    ChangeLog: ['Timestamp', 'User', 'Module', 'Action', 'Record ID', 'Details']
  },

  ROLES: ['Admin', 'Warehouse', 'Brand/Design', 'Marketing/Sales', 'Customer Service']
};
