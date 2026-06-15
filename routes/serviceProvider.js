const express = require("express");
const router = express.Router();
const db = require("../db");

const VALID_SERVICE_TYPES = ["助餐", "医疗", "家政", "心理疏导", "其他"];
const VALID_STATUS = ["active", "inactive"];

const STATUS_MAP = {
  active: "启用",
  inactive: "停用",
};

router.get("/", (req, res) => {
  const {
    page = 1,
    pageSize = 20,
    service_type,
    status,
    township,
    keyword,
  } = req.query;
  const offset = (page - 1) * pageSize;

  let where = ["1=1"];
  let params = [];

  if (service_type && VALID_SERVICE_TYPES.includes(service_type)) {
    where.push("service_type = ?");
    params.push(service_type);
  }
  if (status && VALID_STATUS.includes(status)) {
    where.push("status = ?");
    params.push(status);
  }
  if (township) {
    where.push("township = ?");
    params.push(township);
  }
  if (keyword) {
    where.push("(name LIKE ? OR contact_person LIKE ? OR phone LIKE ?)");
    params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
  }

  const whereSql = where.join(" AND ");

  const total = db
    .prepare(`SELECT COUNT(*) as count FROM service_provider WHERE ${whereSql}`)
    .get(...params).count;

  const list = db
    .prepare(
      `
    SELECT * FROM service_provider 
    WHERE ${whereSql}
    ORDER BY created_at DESC
    LIMIT ? OFFSET ?
  `,
    )
    .all(...params, Number(pageSize), offset);

  const result = list.map((item) => ({
    ...item,
    status_text: STATUS_MAP[item.status] || item.status,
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

router.get("/:id", (req, res) => {
  const provider = db
    .prepare("SELECT * FROM service_provider WHERE id = ?")
    .get(req.params.id);
  if (!provider) {
    return res.status(404).json({ code: 404, message: "服务方不存在" });
  }
  provider.status_text = STATUS_MAP[provider.status] || provider.status;
  res.json({ code: 200, data: provider });
});

router.post("/", (req, res) => {
  const {
    name,
    service_type,
    contact_person,
    phone,
    address,
    township,
    status,
  } = req.body;

  if (!name) {
    return res.status(400).json({ code: 400, message: "服务方名称不能为空" });
  }
  if (!service_type || !VALID_SERVICE_TYPES.includes(service_type)) {
    return res
      .status(400)
      .json({ code: 400, message: "服务类型不正确" });
  }

  const result = db
    .prepare(
      `
    INSERT INTO service_provider (name, service_type, contact_person, phone, address, township, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `,
    )
    .run(
      name,
      service_type,
      contact_person || null,
      phone || null,
      address || null,
      township || null,
      status || "active",
    );

  const provider = db
    .prepare("SELECT * FROM service_provider WHERE id = ?")
    .get(result.lastInsertRowid);
  provider.status_text = STATUS_MAP[provider.status] || provider.status;

  res
    .status(201)
    .json({ code: 200, data: provider, message: "服务方创建成功" });
});

router.put("/:id", (req, res) => {
  const provider = db
    .prepare("SELECT * FROM service_provider WHERE id = ?")
    .get(req.params.id);
  if (!provider) {
    return res.status(404).json({ code: 404, message: "服务方不存在" });
  }

  const {
    name,
    service_type,
    contact_person,
    phone,
    address,
    township,
    status,
  } = req.body;

  if (service_type && !VALID_SERVICE_TYPES.includes(service_type)) {
    return res.status(400).json({ code: 400, message: "服务类型不正确" });
  }
  if (status && !VALID_STATUS.includes(status)) {
    return res.status(400).json({ code: 400, message: "状态不正确" });
  }

  db.prepare(
    `
    UPDATE service_provider SET
      name = COALESCE(?, name),
      service_type = COALESCE(?, service_type),
      contact_person = COALESCE(?, contact_person),
      phone = COALESCE(?, phone),
      address = COALESCE(?, address),
      township = COALESCE(?, township),
      status = COALESCE(?, status),
      updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `,
  ).run(
    name,
    service_type,
    contact_person,
    phone,
    address,
    township,
    status,
    req.params.id,
  );

  const updated = db
    .prepare("SELECT * FROM service_provider WHERE id = ?")
    .get(req.params.id);
  updated.status_text = STATUS_MAP[updated.status] || updated.status;

  res.json({ code: 200, data: updated, message: "更新成功" });
});

router.delete("/:id", (req, res) => {
  const provider = db
    .prepare("SELECT * FROM service_provider WHERE id = ?")
    .get(req.params.id);
  if (!provider) {
    return res.status(404).json({ code: 404, message: "服务方不存在" });
  }

  const orderCount = db
    .prepare(
      "SELECT COUNT(*) as count FROM service_order WHERE provider_id = ?",
    )
    .get(req.params.id).count;
  if (orderCount > 0) {
    return res
      .status(400)
      .json({ code: 400, message: "该服务方有关联工单，无法删除" });
  }

  db.prepare("DELETE FROM service_provider WHERE id = ?").run(req.params.id);
  res.json({ code: 200, message: "删除成功" });
});

router.get("/service-type/list", (req, res) => {
  const list = VALID_SERVICE_TYPES.map((t) => ({ value: t, label: t }));
  res.json({ code: 200, data: list });
});

router.get("/status/list", (req, res) => {
  const list = Object.entries(STATUS_MAP).map(([value, label]) => ({
    value,
    label,
  }));
  res.json({ code: 200, data: list });
});

router.get("/by-type/:serviceType", (req, res) => {
  const { serviceType } = req.params;
  if (!VALID_SERVICE_TYPES.includes(serviceType)) {
    return res.status(400).json({ code: 400, message: "服务类型不正确" });
  }

  const list = db
    .prepare(
      `
    SELECT * FROM service_provider 
    WHERE service_type = ? AND status = 'active'
    ORDER BY name
  `,
    )
    .all(serviceType);

  const result = list.map((item) => ({
    ...item,
    status_text: STATUS_MAP[item.status] || item.status,
  }));

  res.json({ code: 200, data: result });
});

module.exports = router;
module.exports.VALID_SERVICE_TYPES = VALID_SERVICE_TYPES;
module.exports.STATUS_MAP = STATUS_MAP;
