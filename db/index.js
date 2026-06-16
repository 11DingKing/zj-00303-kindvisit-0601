const Database = require("better-sqlite3");
const path = require("path");

const dbPath = path.join(__dirname, "..", "data", "kindvisit.db");
const db = new Database(dbPath);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

function initTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS elderly (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      id_card TEXT UNIQUE,
      gender TEXT,
      age INTEGER,
      phone TEXT,
      address TEXT,
      county TEXT,
      township TEXT,
      village TEXT,
      category TEXT NOT NULL,
      visit_frequency TEXT NOT NULL,
      status TEXT DEFAULT 'active',
      consecutive_missed INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS visitor (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT,
      township TEXT,
      status TEXT DEFAULT 'active',
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS visit_task (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      elderly_id INTEGER NOT NULL,
      visitor_id INTEGER,
      category TEXT,
      visit_frequency TEXT,
      plan_visit_date TEXT NOT NULL,
      actual_visit_date TEXT,
      status TEXT DEFAULT 'pending',
      visit_result TEXT,
      recent_situation TEXT,
      difficulties TEXT,
      need_referral INTEGER DEFAULT 0,
      referral_type TEXT,
      consecutive_missed INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (elderly_id) REFERENCES elderly(id),
      FOREIGN KEY (visitor_id) REFERENCES visitor(id)
    );

    CREATE TABLE IF NOT EXISTS service_provider (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      service_type TEXT NOT NULL,
      contact_person TEXT,
      phone TEXT,
      address TEXT,
      township TEXT,
      status TEXT DEFAULT 'active',
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS service_order (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER,
      elderly_id INTEGER NOT NULL,
      visitor_id INTEGER,
      order_type TEXT NOT NULL,
      description TEXT,
      status TEXT DEFAULT 'pending',
      provider_id INTEGER,
      assigned_at TEXT,
      accepted_at TEXT,
      service_started_at TEXT,
      service_finished_at TEXT,
      service_result TEXT,
      return_count INTEGER DEFAULT 0,
      return_reason TEXT,
      last_returned_at TEXT,
      followup_visitor_id INTEGER,
      followup_at TEXT,
      followup_result TEXT,
      followup_satisfied INTEGER DEFAULT 0,
      final_closed_at TEXT,
      handler TEXT,
      handle_result TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      finished_at TEXT,
      updated_at TEXT DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (task_id) REFERENCES visit_task(id),
      FOREIGN KEY (elderly_id) REFERENCES elderly(id),
      FOREIGN KEY (visitor_id) REFERENCES visitor(id),
      FOREIGN KEY (provider_id) REFERENCES service_provider(id),
      FOREIGN KEY (followup_visitor_id) REFERENCES visitor(id)
    );

    CREATE TABLE IF NOT EXISTS alert (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER,
      elderly_id INTEGER,
      order_id INTEGER,
      alert_type TEXT NOT NULL,
      alert_level TEXT DEFAULT 'normal',
      content TEXT,
      is_read INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (task_id) REFERENCES visit_task(id),
      FOREIGN KEY (elderly_id) REFERENCES elderly(id),
      FOREIGN KEY (order_id) REFERENCES service_order(id)
    );

    CREATE INDEX IF NOT EXISTS idx_elderly_category ON elderly(category);
    CREATE INDEX IF NOT EXISTS idx_elderly_township ON elderly(township);
    CREATE INDEX IF NOT EXISTS idx_visit_task_status ON visit_task(status);
    CREATE INDEX IF NOT EXISTS idx_visit_task_date ON visit_task(plan_visit_date);
    CREATE INDEX IF NOT EXISTS idx_service_order_status ON service_order(status);
    CREATE INDEX IF NOT EXISTS idx_service_order_type ON service_order(order_type);
    CREATE INDEX IF NOT EXISTS idx_service_order_provider ON service_order(provider_id);
    CREATE INDEX IF NOT EXISTS idx_service_provider_type ON service_provider(service_type);
  `);

  addMissingColumns();
}

function addMissingColumns() {
  const columns = db.pragma("table_info(service_order)").map((c) => c.name);

  if (!columns.includes("provider_id")) {
    db.exec(`
      ALTER TABLE service_order ADD COLUMN provider_id INTEGER REFERENCES service_provider(id);
    `);
  }
  if (!columns.includes("assigned_at")) {
    db.exec(`
      ALTER TABLE service_order ADD COLUMN assigned_at TEXT;
    `);
  }
  if (!columns.includes("accepted_at")) {
    db.exec(`
      ALTER TABLE service_order ADD COLUMN accepted_at TEXT;
    `);
  }
  if (!columns.includes("service_started_at")) {
    db.exec(`
      ALTER TABLE service_order ADD COLUMN service_started_at TEXT;
    `);
  }
  if (!columns.includes("service_finished_at")) {
    db.exec(`
      ALTER TABLE service_order ADD COLUMN service_finished_at TEXT;
    `);
  }
  if (!columns.includes("service_result")) {
    db.exec(`
      ALTER TABLE service_order ADD COLUMN service_result TEXT;
    `);
  }
  if (!columns.includes("return_count")) {
    db.exec(`
      ALTER TABLE service_order ADD COLUMN return_count INTEGER DEFAULT 0;
    `);
  }
  if (!columns.includes("return_reason")) {
    db.exec(`
      ALTER TABLE service_order ADD COLUMN return_reason TEXT;
    `);
  }
  if (!columns.includes("last_returned_at")) {
    db.exec(`
      ALTER TABLE service_order ADD COLUMN last_returned_at TEXT;
    `);
  }
  if (!columns.includes("followup_visitor_id")) {
    db.exec(`
      ALTER TABLE service_order ADD COLUMN followup_visitor_id INTEGER REFERENCES visitor(id);
    `);
  }
  if (!columns.includes("followup_at")) {
    db.exec(`
      ALTER TABLE service_order ADD COLUMN followup_at TEXT;
    `);
  }
  if (!columns.includes("followup_result")) {
    db.exec(`
      ALTER TABLE service_order ADD COLUMN followup_result TEXT;
    `);
  }
  if (!columns.includes("followup_satisfied")) {
    db.exec(`
      ALTER TABLE service_order ADD COLUMN followup_satisfied INTEGER DEFAULT 0;
    `);
  }
  if (!columns.includes("final_closed_at")) {
    db.exec(`
      ALTER TABLE service_order ADD COLUMN final_closed_at TEXT;
    `);
  }
  if (!columns.includes("updated_at")) {
    db.exec(`
      ALTER TABLE service_order ADD COLUMN updated_at TEXT DEFAULT (datetime('now', 'localtime'));
    `);
  }

  const alertColumns = db.pragma("table_info(alert)").map((c) => c.name);
  if (!alertColumns.includes("order_id")) {
    db.exec(`
      ALTER TABLE alert ADD COLUMN order_id INTEGER REFERENCES service_order(id);
    `);
  }

  const elderlyColumns = db.pragma("table_info(elderly)").map((c) => c.name);
  if (!elderlyColumns.includes("consecutive_missed")) {
    db.exec(`
      ALTER TABLE elderly ADD COLUMN consecutive_missed INTEGER DEFAULT 0;
    `);
  }
}

initTables();

module.exports = db;
