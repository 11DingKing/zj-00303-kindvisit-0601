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
