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

    CREATE TABLE IF NOT EXISTS service_order (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL,
      elderly_id INTEGER NOT NULL,
      visitor_id INTEGER,
      order_type TEXT NOT NULL,
      description TEXT,
      status TEXT DEFAULT 'pending',
      handler TEXT,
      handle_result TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      finished_at TEXT,
      FOREIGN KEY (task_id) REFERENCES visit_task(id),
      FOREIGN KEY (elderly_id) REFERENCES elderly(id),
      FOREIGN KEY (visitor_id) REFERENCES visitor(id)
    );

    CREATE TABLE IF NOT EXISTS alert (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER,
      elderly_id INTEGER,
      alert_type TEXT NOT NULL,
      alert_level TEXT DEFAULT 'normal',
      content TEXT,
      is_read INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (task_id) REFERENCES visit_task(id),
      FOREIGN KEY (elderly_id) REFERENCES elderly(id)
    );

    CREATE INDEX IF NOT EXISTS idx_elderly_category ON elderly(category);
    CREATE INDEX IF NOT EXISTS idx_elderly_township ON elderly(township);
    CREATE INDEX IF NOT EXISTS idx_visit_task_status ON visit_task(status);
    CREATE INDEX IF NOT EXISTS idx_visit_task_date ON visit_task(plan_visit_date);
    CREATE INDEX IF NOT EXISTS idx_service_order_status ON service_order(status);
  `);
}

initTables();

module.exports = db;
