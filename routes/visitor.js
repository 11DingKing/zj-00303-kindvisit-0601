const express = require("express");
const router = express.Router();
const db = require("../db");

router.get("/", (req, res) => {
  const { page = 1, pageSize = 20, status, township, keyword } = req.query;
  const offset = (page - 1) * pageSize;

  let where = ["1=1"];
  let params = [];

  if (status) {
    where.push("status = ?");
    params.push(status);
  }
  if (township) {
    where.push("township = ?");
    params.push(township);
  }
  if (keyword) {
    where.push("(name LIKE ? OR phone LIKE ?)");
    params.push(`%${keyword}%`, `%${keyword}%`);
  }

  const whereSql = where.join(" AND ");

  const total = db
    .prepare(`SELECT COUNT(*) as count FROM visitor WHERE ${whereSql}`)
    .get(...params).count;
  const list = db
    .prepare(
      `
    SELECT * FROM visitor WHERE ${whereSql}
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
  const visitor = db
    .prepare("SELECT * FROM visitor WHERE id = ?")
    .get(req.params.id);
  if (!visitor) {
    return res.status(404).json({ code: 404, message: "探访员不存在" });
  }
  res.json({ code: 200, data: visitor });
});

router.post("/", (req, res) => {
  const { name, phone, township, status } = req.body;

  if (!name) {
    return res.status(400).json({ code: 400, message: "姓名不能为空" });
  }

  const result = db
    .prepare(
      `
    INSERT INTO visitor (name, phone, township, status)
    VALUES (?, ?, ?, ?)
  `,
    )
    .run(name, phone || null, township || null, status || "active");

  const visitor = db
    .prepare("SELECT * FROM visitor WHERE id = ?")
    .get(result.lastInsertRowid);
  res.status(201).json({ code: 200, data: visitor, message: "添加成功" });
});

router.put("/:id", (req, res) => {
  const visitor = db
    .prepare("SELECT * FROM visitor WHERE id = ?")
    .get(req.params.id);
  if (!visitor) {
    return res.status(404).json({ code: 404, message: "探访员不存在" });
  }

  const { name, phone, township, status } = req.body;

  db.prepare(
    `
    UPDATE visitor SET
      name = COALESCE(?, name),
      phone = COALESCE(?, phone),
      township = COALESCE(?, township),
      status = COALESCE(?, status)
    WHERE id = ?
  `,
  ).run(name, phone, township, status, req.params.id);

  const updated = db
    .prepare("SELECT * FROM visitor WHERE id = ?")
    .get(req.params.id);
  res.json({ code: 200, data: updated, message: "更新成功" });
});

router.delete("/:id", (req, res) => {
  const visitor = db
    .prepare("SELECT * FROM visitor WHERE id = ?")
    .get(req.params.id);
  if (!visitor) {
    return res.status(404).json({ code: 404, message: "探访员不存在" });
  }

  db.prepare("DELETE FROM visitor WHERE id = ?").run(req.params.id);
  res.json({ code: 200, message: "删除成功" });
});

router.get("/all/list", (req, res) => {
  const list = db
    .prepare(
      "SELECT id, name, phone, township FROM visitor WHERE status = 'active' ORDER BY name",
    )
    .all();
  res.json({ code: 200, data: list });
});

module.exports = router;
