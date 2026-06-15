const express = require("express");
const router = express.Router();
const db = require("../db");
const dayjs = require("dayjs");

const ORDER_STATUS_MAP = {
  pending: "待处理",
  processing: "处理中",
  done: "已办结",
};

router.get("/", (req, res) => {
  const {
    page = 1,
    pageSize = 20,
    status,
    order_type,
    elderly_id,
    task_id,
  } = req.query;
  const offset = (page - 1) * pageSize;

  let where = ["1=1"];
  let params = [];

  if (status) {
    where.push("so.status = ?");
    params.push(status);
  }
  if (order_type) {
    where.push("so.order_type = ?");
    params.push(order_type);
  }
  if (elderly_id) {
    where.push("so.elderly_id = ?");
    params.push(elderly_id);
  }
  if (task_id) {
    where.push("so.task_id = ?");
    params.push(task_id);
  }

  const whereSql = where.join(" AND ");

  const total = db
    .prepare(`SELECT COUNT(*) as count FROM service_order so WHERE ${whereSql}`)
    .get(...params).count;

  const list = db
    .prepare(
      `
    SELECT so.*, e.name as elderly_name, e.phone as elderly_phone,
           e.township, e.village, v.name as visitor_name
    FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    LEFT JOIN visitor v ON so.visitor_id = v.id
    WHERE ${whereSql}
    ORDER BY so.created_at DESC
    LIMIT ? OFFSET ?
  `,
    )
    .all(...params, Number(pageSize), offset);

  const result = list.map((item) => ({
    ...item,
    status_text: ORDER_STATUS_MAP[item.status] || item.status,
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
  const order = db
    .prepare(
      `
    SELECT so.*, e.name as elderly_name, e.id_card as elderly_id_card,
           e.phone as elderly_phone, e.address as elderly_address,
           e.township, e.village, v.name as visitor_name
    FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    LEFT JOIN visitor v ON so.visitor_id = v.id
    WHERE so.id = ?
  `,
    )
    .get(req.params.id);

  if (!order) {
    return res.status(404).json({ code: 404, message: "服务工单不存在" });
  }

  order.status_text = ORDER_STATUS_MAP[order.status] || order.status;
  res.json({ code: 200, data: order });
});

router.post("/", (req, res) => {
  const { task_id, elderly_id, visitor_id, order_type, description } = req.body;

  if (!elderly_id) {
    return res.status(400).json({ code: 400, message: "请选择老人" });
  }
  if (!order_type) {
    return res.status(400).json({ code: 400, message: "请选择服务类型" });
  }

  const result = db
    .prepare(
      `
    INSERT INTO service_order (task_id, elderly_id, visitor_id, order_type, description, status)
    VALUES (?, ?, ?, ?, ?, 'pending')
  `,
    )
    .run(
      task_id || null,
      elderly_id,
      visitor_id || null,
      order_type,
      description || "",
    );

  const order = db
    .prepare("SELECT * FROM service_order WHERE id = ?")
    .get(result.lastInsertRowid);
  order.status_text = ORDER_STATUS_MAP[order.status] || order.status;

  res.status(201).json({ code: 200, data: order, message: "工单创建成功" });
});

router.put("/:id/process", (req, res) => {
  const order = db
    .prepare("SELECT * FROM service_order WHERE id = ?")
    .get(req.params.id);
  if (!order) {
    return res.status(404).json({ code: 404, message: "服务工单不存在" });
  }
  if (order.status === "done") {
    return res.status(400).json({ code: 400, message: "工单已办结，不能修改" });
  }

  const { handler, handle_result } = req.body;

  db.prepare(
    `
    UPDATE service_order SET
      handler = COALESCE(?, handler),
      handle_result = COALESCE(?, handle_result),
      status = 'processing'
    WHERE id = ?
  `,
  ).run(handler || null, handle_result || null, req.params.id);

  const updated = db
    .prepare("SELECT * FROM service_order WHERE id = ?")
    .get(req.params.id);
  updated.status_text = ORDER_STATUS_MAP[updated.status] || updated.status;

  res.json({ code: 200, data: updated, message: "处理记录已更新" });
});

router.put("/:id/complete", (req, res) => {
  const order = db
    .prepare("SELECT * FROM service_order WHERE id = ?")
    .get(req.params.id);
  if (!order) {
    return res.status(404).json({ code: 404, message: "服务工单不存在" });
  }
  if (order.status === "done") {
    return res.status(400).json({ code: 400, message: "工单已办结" });
  }

  const { handle_result, handler } = req.body;

  db.prepare(
    `
    UPDATE service_order SET
      status = 'done',
      handle_result = COALESCE(?, handle_result),
      handler = COALESCE(?, handler),
      finished_at = datetime('now', 'localtime')
    WHERE id = ?
  `,
  ).run(handle_result || null, handler || null, req.params.id);

  const updated = db
    .prepare("SELECT * FROM service_order WHERE id = ?")
    .get(req.params.id);
  updated.status_text = ORDER_STATUS_MAP[updated.status] || updated.status;

  if (order.task_id) {
    const pendingCount = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM service_order 
      WHERE task_id = ? AND status != 'done'
    `,
      )
      .get(order.task_id).count;

    if (pendingCount === 0) {
      const task = db
        .prepare("SELECT * FROM visit_task WHERE id = ?")
        .get(order.task_id);
      if (task && task.status === "referral") {
        db.prepare(
          `
          UPDATE visit_task SET status = 'done', updated_at = datetime('now', 'localtime')
          WHERE id = ?
        `,
        ).run(order.task_id);

        const { generateTasksForElderly } = require("./visitTask");
        generateTasksForElderly(
          task.elderly_id,
          dayjs(task.plan_visit_date).add(1, "day").format("YYYY-MM-DD"),
        );
      }
    }
  }

  res.json({ code: 200, data: updated, message: "工单已办结" });
});

router.get("/status/list", (req, res) => {
  const list = Object.entries(ORDER_STATUS_MAP).map(([value, label]) => ({
    value,
    label,
  }));
  res.json({ code: 200, data: list });
});

module.exports = router;
module.exports.ORDER_STATUS_MAP = ORDER_STATUS_MAP;
