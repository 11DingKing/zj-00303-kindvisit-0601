const express = require("express");
const router = express.Router();
const db = require("../db");

const VALID_CATEGORIES = ["失能", "独居", "高龄", "空巢"];
const VALID_FREQUENCIES = ["每周", "半月", "每月"];
const VALID_STATUS = ["active", "paused", "exited"];

function getFrequencyDays(frequency) {
  const map = { 每周: 7, 半月: 15, 每月: 30 };
  return map[frequency] || 30;
}

router.get("/", (req, res) => {
  const {
    page = 1,
    pageSize = 20,
    category,
    status,
    keyword,
    township,
  } = req.query;
  const offset = (page - 1) * pageSize;

  let where = ["1=1"];
  let params = [];

  if (category && VALID_CATEGORIES.includes(category)) {
    where.push("category = ?");
    params.push(category);
  }
  if (status && VALID_STATUS.includes(status)) {
    where.push("status = ?");
    params.push(status);
  }
  if (keyword) {
    where.push("(name LIKE ? OR phone LIKE ? OR id_card LIKE ?)");
    params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
  }
  if (township) {
    where.push("township = ?");
    params.push(township);
  }

  const whereSql = where.join(" AND ");

  const total = db
    .prepare(`SELECT COUNT(*) as count FROM elderly WHERE ${whereSql}`)
    .get(...params).count;
  const list = db
    .prepare(
      `
    SELECT * FROM elderly WHERE ${whereSql}
    ORDER BY created_at DESC LIMIT ? OFFSET ?
  `,
    )
    .all(...params, Number(pageSize), offset);

  res.json({
    code: 200,
    data: {
      list,
      total,
      page: Number(page),
      pageSize: Number(pageSize),
    },
  });
});

router.get("/:id", (req, res) => {
  const elderly = db
    .prepare("SELECT * FROM elderly WHERE id = ?")
    .get(req.params.id);
  if (!elderly) {
    return res.status(404).json({ code: 404, message: "老人信息不存在" });
  }
  res.json({ code: 200, data: elderly });
});

router.get("/:id/service-records", (req, res) => {
  const elderly = db
    .prepare("SELECT * FROM elderly WHERE id = ?")
    .get(req.params.id);
  if (!elderly) {
    return res.status(404).json({ code: 404, message: "老人信息不存在" });
  }

  const { page = 1, pageSize = 20, status, order_type } = req.query;
  const offset = (page - 1) * pageSize;

  let where = ["so.elderly_id = ?"];
  let params = [req.params.id];

  if (status) {
    where.push("so.status = ?");
    params.push(status);
  }
  if (order_type) {
    where.push("so.order_type = ?");
    params.push(order_type);
  }

  const whereSql = where.join(" AND ");

  const total = db
    .prepare(`SELECT COUNT(*) as count FROM service_order so WHERE ${whereSql}`)
    .get(...params).count;

  const orders = db
    .prepare(
      `
    SELECT so.*, sp.name as provider_name, sp.service_type as provider_type,
           sp.phone as provider_phone, sp.contact_person as provider_contact,
           v.name as visitor_name, v.phone as visitor_phone,
           fv.name as followup_visitor_name
    FROM service_order so
    LEFT JOIN service_provider sp ON so.provider_id = sp.id
    LEFT JOIN visitor v ON so.visitor_id = v.id
    LEFT JOIN visitor fv ON so.followup_visitor_id = fv.id
    WHERE ${whereSql}
    ORDER BY so.created_at DESC
    LIMIT ? OFFSET ?
  `,
    )
    .all(...params, Number(pageSize), offset);

  const { ORDER_STATUS_MAP } = require("./serviceOrder");
  const result = orders.map((item) => ({
    ...item,
    status_text: ORDER_STATUS_MAP[item.status] || item.status,
  }));

  const stats = db
    .prepare(
      `
    SELECT 
      COUNT(*) as total_count,
      SUM(CASE WHEN status IN ('followup_done', 'done') THEN 1 ELSE 0 END) as done_count,
      SUM(CASE WHEN status = 'service_done' THEN 1 ELSE 0 END) as pending_followup_count,
      SUM(CASE WHEN status = 'returned' THEN 1 ELSE 0 END) as returned_count,
      SUM(CASE WHEN status IN ('pending', 'assigned', 'accepted', 'servicing', 'processing') THEN 1 ELSE 0 END) as in_progress_count,
      SUM(CASE WHEN return_count > 0 THEN 1 ELSE 0 END) as has_return_count
    FROM service_order
    WHERE elderly_id = ?
  `,
    )
    .get(req.params.id);

  const typeStats = db
    .prepare(
      `
    SELECT order_type, COUNT(*) as count
    FROM service_order
    WHERE elderly_id = ?
    GROUP BY order_type
    ORDER BY count DESC
  `,
    )
    .all(req.params.id);

  res.json({
    code: 200,
    data: {
      elderly_info: elderly,
      list: result,
      total,
      page: Number(page),
      pageSize: Number(pageSize),
      summary: {
        total: stats.total_count || 0,
        done: stats.done_count || 0,
        pending_followup: stats.pending_followup_count || 0,
        returned: stats.returned_count || 0,
        in_progress: stats.in_progress_count || 0,
        has_return: stats.has_return_count || 0,
      },
      type_stats: typeStats,
    },
  });
});

router.post("/", (req, res) => {
  const {
    name,
    id_card,
    gender,
    age,
    phone,
    address,
    county,
    township,
    village,
    category,
    visit_frequency,
    status,
  } = req.body;

  if (!name) {
    return res.status(400).json({ code: 400, message: "姓名不能为空" });
  }
  if (!category || !VALID_CATEGORIES.includes(category)) {
    return res
      .status(400)
      .json({ code: 400, message: "分类不正确，可选：失能、独居、高龄、空巢" });
  }
  if (!visit_frequency || !VALID_FREQUENCIES.includes(visit_frequency)) {
    return res
      .status(400)
      .json({ code: 400, message: "探访频次不正确，可选：每周、半月、每月" });
  }

  try {
    const result = db
      .prepare(
        `
      INSERT INTO elderly (name, id_card, gender, age, phone, address, county, township, village, category, visit_frequency, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        name,
        id_card || null,
        gender || null,
        age || null,
        phone || null,
        address || null,
        county || null,
        township || null,
        village || null,
        category,
        visit_frequency,
        status || "active",
      );

    const elderly = db
      .prepare("SELECT * FROM elderly WHERE id = ?")
      .get(result.lastInsertRowid);
    res.status(201).json({ code: 200, data: elderly, message: "登记成功" });
  } catch (err) {
    if (err.message.includes("UNIQUE")) {
      return res.status(400).json({ code: 400, message: "身份证号已存在" });
    }
    throw err;
  }
});

router.put("/:id", (req, res) => {
  const elderly = db
    .prepare("SELECT * FROM elderly WHERE id = ?")
    .get(req.params.id);
  if (!elderly) {
    return res.status(404).json({ code: 404, message: "老人信息不存在" });
  }

  const {
    name,
    id_card,
    gender,
    age,
    phone,
    address,
    county,
    township,
    village,
    category,
    visit_frequency,
    status,
  } = req.body;

  if (category && !VALID_CATEGORIES.includes(category)) {
    return res.status(400).json({ code: 400, message: "分类不正确" });
  }
  if (visit_frequency && !VALID_FREQUENCIES.includes(visit_frequency)) {
    return res.status(400).json({ code: 400, message: "探访频次不正确" });
  }
  if (status && !VALID_STATUS.includes(status)) {
    return res.status(400).json({ code: 400, message: "状态不正确" });
  }

  db.prepare(
    `
    UPDATE elderly SET
      name = COALESCE(?, name),
      id_card = COALESCE(?, id_card),
      gender = COALESCE(?, gender),
      age = COALESCE(?, age),
      phone = COALESCE(?, phone),
      address = COALESCE(?, address),
      county = COALESCE(?, county),
      township = COALESCE(?, township),
      village = COALESCE(?, village),
      category = COALESCE(?, category),
      visit_frequency = COALESCE(?, visit_frequency),
      status = COALESCE(?, status),
      updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `,
  ).run(
    name,
    id_card,
    gender,
    age,
    phone,
    address,
    county,
    township,
    village,
    category,
    visit_frequency,
    status,
    req.params.id,
  );

  const updated = db
    .prepare("SELECT * FROM elderly WHERE id = ?")
    .get(req.params.id);
  res.json({ code: 200, data: updated, message: "更新成功" });
});

router.delete("/:id", (req, res) => {
  const elderly = db
    .prepare("SELECT * FROM elderly WHERE id = ?")
    .get(req.params.id);
  if (!elderly) {
    return res.status(404).json({ code: 404, message: "老人信息不存在" });
  }

  db.prepare("DELETE FROM elderly WHERE id = ?").run(req.params.id);
  res.json({ code: 200, message: "删除成功" });
});

router.get("/category/list", (req, res) => {
  const list = VALID_CATEGORIES.map((c) => ({ value: c, label: c }));
  res.json({ code: 200, data: list });
});

router.get("/frequency/list", (req, res) => {
  const list = VALID_FREQUENCIES.map((f) => ({ value: f, label: f }));
  res.json({ code: 200, data: list });
});

module.exports = router;
module.exports.VALID_CATEGORIES = VALID_CATEGORIES;
module.exports.VALID_FREQUENCIES = VALID_FREQUENCIES;
module.exports.getFrequencyDays = getFrequencyDays;
