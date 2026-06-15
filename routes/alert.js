const express = require("express");
const router = express.Router();
const db = require("../db");

const ALERT_TYPE_MAP = {
  overdue: "超时预警",
  missed_twice: "连续未探访预警",
  other: "其他预警",
};

const ALERT_LEVEL_MAP = {
  normal: "一般",
  warning: "警告",
  danger: "严重",
};

router.get("/", (req, res) => {
  const {
    page = 1,
    pageSize = 20,
    alert_type,
    alert_level,
    is_read,
    township,
  } = req.query;
  const offset = (page - 1) * pageSize;

  let where = ["1=1"];
  let params = [];

  if (alert_type) {
    where.push("a.alert_type = ?");
    params.push(alert_type);
  }
  if (alert_level) {
    where.push("a.alert_level = ?");
    params.push(alert_level);
  }
  if (is_read !== undefined) {
    where.push("a.is_read = ?");
    params.push(is_read ? 1 : 0);
  }
  if (township) {
    where.push("e.township = ?");
    params.push(township);
  }

  const whereSql = where.join(" AND ");

  const total = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM alert a
    LEFT JOIN elderly e ON a.elderly_id = e.id
    WHERE ${whereSql}
  `,
    )
    .get(...params).count;

  const list = db
    .prepare(
      `
    SELECT a.*, e.name as elderly_name, e.township, e.village, e.phone as elderly_phone
    FROM alert a
    LEFT JOIN elderly e ON a.elderly_id = e.id
    WHERE ${whereSql}
    ORDER BY a.created_at DESC
    LIMIT ? OFFSET ?
  `,
    )
    .all(...params, Number(pageSize), offset);

  const result = list.map((item) => ({
    ...item,
    alert_type_text: ALERT_TYPE_MAP[item.alert_type] || item.alert_type,
    alert_level_text: ALERT_LEVEL_MAP[item.alert_level] || item.alert_level,
  }));

  res.json({
    code: 200,
    data: {
      list: result,
      total,
      page: Number(page),
      pageSize: Number(pageSize),
    },
  });
});

router.get("/unread/count", (req, res) => {
  const count = db
    .prepare("SELECT COUNT(*) as count FROM alert WHERE is_read = 0")
    .get().count;
  res.json({ code: 200, data: { count } });
});

router.get("/:id", (req, res) => {
  const alert = db
    .prepare(
      `
    SELECT a.*, e.name as elderly_name, e.township, e.village,
           e.phone as elderly_phone, e.address as elderly_address
    FROM alert a
    LEFT JOIN elderly e ON a.elderly_id = e.id
    WHERE a.id = ?
  `,
    )
    .get(req.params.id);

  if (!alert) {
    return res.status(404).json({ code: 404, message: "预警记录不存在" });
  }

  alert.alert_type_text = ALERT_TYPE_MAP[alert.alert_type] || alert.alert_type;
  alert.alert_level_text =
    ALERT_LEVEL_MAP[alert.alert_level] || alert.alert_level;

  res.json({ code: 200, data: alert });
});

router.put("/:id/read", (req, res) => {
  const alert = db
    .prepare("SELECT * FROM alert WHERE id = ?")
    .get(req.params.id);
  if (!alert) {
    return res.status(404).json({ code: 404, message: "预警记录不存在" });
  }

  db.prepare("UPDATE alert SET is_read = 1 WHERE id = ?").run(req.params.id);
  const updated = db
    .prepare("SELECT * FROM alert WHERE id = ?")
    .get(req.params.id);

  res.json({ code: 200, data: updated, message: "已标记为已读" });
});

router.put("/read/all", (req, res) => {
  const result = db
    .prepare("UPDATE alert SET is_read = 1 WHERE is_read = 0")
    .run();
  res.json({
    code: 200,
    data: { updated: result.changes },
    message: `已标记${result.changes}条为已读`,
  });
});

router.get("/type/list", (req, res) => {
  const list = Object.entries(ALERT_TYPE_MAP).map(([value, label]) => ({
    value,
    label,
  }));
  res.json({ code: 200, data: list });
});

router.get("/level/list", (req, res) => {
  const list = Object.entries(ALERT_LEVEL_MAP).map(([value, label]) => ({
    value,
    label,
  }));
  res.json({ code: 200, data: list });
});

module.exports = router;
