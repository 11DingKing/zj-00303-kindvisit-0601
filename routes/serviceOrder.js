const express = require("express");
const router = express.Router();
const db = require("../db");
const dayjs = require("dayjs");

const ORDER_STATUS_MAP = {
  pending: "待派单",
  assigned: "已派单",
  accepted: "已接单",
  servicing: "服务中",
  service_done: "待回访",
  returned: "被打回",
  followup_done: "已办结",
  processing: "处理中",
  done: "已办结",
};

const VALID_ORDER_TYPES = ["助餐", "医疗", "家政", "心理疏导", "其他"];

function getOrderWithDetails(orderId) {
  const order = db
    .prepare(
      `
    SELECT so.*, e.name as elderly_name, e.phone as elderly_phone,
           e.id_card as elderly_id_card, e.address as elderly_address,
           e.township, e.village, e.category as elderly_category,
           v.name as visitor_name, v.phone as visitor_phone,
           sp.name as provider_name, sp.phone as provider_phone,
           sp.contact_person as provider_contact, sp.service_type as provider_type,
           fv.name as followup_visitor_name
    FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    LEFT JOIN visitor v ON so.visitor_id = v.id
    LEFT JOIN service_provider sp ON so.provider_id = sp.id
    LEFT JOIN visitor fv ON so.followup_visitor_id = fv.id
    WHERE so.id = ?
  `,
    )
    .get(orderId);

  if (order) {
    order.status_text = ORDER_STATUS_MAP[order.status] || order.status;
  }
  return order;
}

function updateTaskStatusIfNeeded(taskId) {
  if (!taskId) return;

  const pendingCount = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM service_order 
    WHERE task_id = ? AND status NOT IN ('followup_done', 'done')
  `,
    )
    .get(taskId).count;

  if (pendingCount === 0) {
    const task = db.prepare("SELECT * FROM visit_task WHERE id = ?").get(taskId);
    if (task && task.status === "referral") {
      db.prepare(
        `
        UPDATE visit_task SET status = 'done', updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `,
      ).run(taskId);

      const { generateTasksForElderly } = require("./visitTask");
      generateTasksForElderly(
        task.elderly_id,
        dayjs(task.plan_visit_date).add(1, "day").format("YYYY-MM-DD"),
      );
    }
  }
}

function checkOverdueOrders() {
  const threeDaysAgo = dayjs().subtract(3, "day").format("YYYY-MM-DD HH:mm:ss");
  const sevenDaysAgo = dayjs().subtract(7, "day").format("YYYY-MM-DD HH:mm:ss");

  const overdueAssigned = db
    .prepare(
      `
    SELECT so.*, e.name as elderly_name FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    WHERE so.status = 'assigned' 
    AND so.assigned_at < ?
    AND so.id NOT IN (SELECT order_id FROM alert WHERE alert_type = 'order_unaccepted')
  `,
    )
    .all(threeDaysAgo);

  let alertCount = 0;
  for (const order of overdueAssigned) {
    db.prepare(
      `
      INSERT INTO alert (order_id, elderly_id, alert_type, alert_level, content)
      VALUES (?, ?, 'order_unaccepted', 'warning', ?)
    `,
    ).run(
      order.id,
      order.elderly_id,
      `工单【${order.order_type}】派单后3天未接单，老人：${order.elderly_name || "未知"}`,
    );
    alertCount++;
  }

  const overdueService = db
    .prepare(
      `
    SELECT so.*, e.name as elderly_name FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    WHERE so.status = 'servicing' 
    AND so.service_started_at < ?
    AND so.id NOT IN (SELECT order_id FROM alert WHERE alert_type = 'order_overdue_service')
  `,
    )
    .all(sevenDaysAgo);

  for (const order of overdueService) {
    db.prepare(
      `
      INSERT INTO alert (order_id, elderly_id, alert_type, alert_level, content)
      VALUES (?, ?, 'order_overdue_service', 'danger', ?)
    `,
    ).run(
      order.id,
      order.elderly_id,
      `工单【${order.order_type}】服务中超过7天未完成，老人：${order.elderly_name || "未知"}`,
    );
    alertCount++;
  }

  return alertCount;
}

router.get("/", (req, res) => {
  const {
    page = 1,
    pageSize = 20,
    status,
    order_type,
    elderly_id,
    task_id,
    provider_id,
    township,
    return_flag,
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
  if (provider_id) {
    where.push("so.provider_id = ?");
    params.push(provider_id);
  }
  if (township) {
    where.push("e.township = ?");
    params.push(township);
  }
  if (return_flag === "1" || return_flag === "true") {
    where.push("so.return_count > 0");
  }

  const whereSql = where.join(" AND ");

  const total = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    WHERE ${whereSql}
  `,
    )
    .get(...params).count;

  const list = db
    .prepare(
      `
    SELECT so.*, e.name as elderly_name, e.phone as elderly_phone,
           e.township, e.village, v.name as visitor_name,
           sp.name as provider_name
    FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    LEFT JOIN visitor v ON so.visitor_id = v.id
    LEFT JOIN service_provider sp ON so.provider_id = sp.id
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

router.get("/attention", (req, res) => {
  const { page = 1, pageSize = 20, type = "all" } = req.query;
  const offset = (page - 1) * pageSize;

  let where = [];
  let params = [];

  if (type === "returned") {
    where.push("so.return_count > 0");
  } else if (type === "overdue") {
    const sevenDaysAgo = dayjs().subtract(7, "day").format("YYYY-MM-DD HH:mm:ss");
    where.push(
      "so.status IN ('assigned', 'accepted', 'servicing') AND so.created_at < ?",
    );
    params.push(sevenDaysAgo);
  } else if (type === "unaccepted") {
    const threeDaysAgo = dayjs().subtract(3, "day").format("YYYY-MM-DD HH:mm:ss");
    where.push("so.status = 'assigned' AND so.assigned_at < ?");
    params.push(threeDaysAgo);
  } else {
    const sevenDaysAgo = dayjs().subtract(7, "day").format("YYYY-MM-DD HH:mm:ss");
    const threeDaysAgo = dayjs().subtract(3, "day").format("YYYY-MM-DD HH:mm:ss");
    where.push(
      "(so.return_count > 0 OR (so.status = 'assigned' AND so.assigned_at < ?) OR (so.status IN ('accepted', 'servicing') AND so.created_at < ?))",
    );
    params.push(threeDaysAgo, sevenDaysAgo);
  }

  const whereSql = where.join(" AND ");

  const total = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    WHERE ${whereSql}
  `,
    )
    .get(...params).count;

  const list = db
    .prepare(
      `
    SELECT so.*, e.name as elderly_name, e.phone as elderly_phone,
           e.township, e.village, v.name as visitor_name,
           sp.name as provider_name
    FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    LEFT JOIN visitor v ON so.visitor_id = v.id
    LEFT JOIN service_provider sp ON so.provider_id = sp.id
    WHERE ${whereSql}
    ORDER BY 
      CASE 
        WHEN so.return_count > 0 THEN 0
        WHEN so.status = 'servicing' THEN 1
        WHEN so.status = 'assigned' THEN 2
        ELSE 3
      END,
      so.created_at ASC
    LIMIT ? OFFSET ?
  `,
    )
    .all(...params, Number(pageSize), offset);

  const result = list.map((item) => {
    const daysSinceCreated = dayjs().diff(dayjs(item.created_at), "day");
    let attention_reason = [];
    if (item.return_count > 0) {
      attention_reason.push(`被打回${item.return_count}次`);
    }
    if (item.status === "assigned" && item.assigned_at) {
      const daysSinceAssigned = dayjs().diff(dayjs(item.assigned_at), "day");
      if (daysSinceAssigned > 3) {
        attention_reason.push(`派单${daysSinceAssigned}天未接单`);
      }
    }
    if (["accepted", "servicing"].includes(item.status) && daysSinceCreated > 7) {
      attention_reason.push(`办理超${daysSinceCreated}天`);
    }
    return {
      ...item,
      status_text: ORDER_STATUS_MAP[item.status] || item.status,
      attention_reason: attention_reason.join("、"),
    };
  });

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
  const order = getOrderWithDetails(req.params.id);

  if (!order) {
    return res.status(404).json({ code: 404, message: "服务工单不存在" });
  }

  res.json({ code: 200, data: order });
});

router.post("/", (req, res) => {
  const { task_id, elderly_id, visitor_id, order_type, description } = req.body;

  if (!elderly_id) {
    return res.status(400).json({ code: 400, message: "请选择老人" });
  }
  if (!order_type || !VALID_ORDER_TYPES.includes(order_type)) {
    return res.status(400).json({ code: 400, message: "请选择正确的服务类型" });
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

  const order = getOrderWithDetails(result.lastInsertRowid);

  res.status(201).json({ code: 200, data: order, message: "工单创建成功" });
});

router.put("/:id/assign", (req, res) => {
  const order = db
    .prepare("SELECT * FROM service_order WHERE id = ?")
    .get(req.params.id);
  if (!order) {
    return res.status(404).json({ code: 404, message: "服务工单不存在" });
  }
  if (!["pending", "returned"].includes(order.status)) {
    return res
      .status(400)
      .json({ code: 400, message: `当前状态【${order.status}】不能派单` });
  }

  const { provider_id } = req.body;
  if (!provider_id) {
    return res.status(400).json({ code: 400, message: "请选择服务方" });
  }

  const provider = db
    .prepare("SELECT * FROM service_provider WHERE id = ? AND status = 'active'")
    .get(provider_id);
  if (!provider) {
    return res.status(400).json({ code: 400, message: "服务方不存在或已停用" });
  }

  if (provider.service_type !== order.order_type && provider.service_type !== "其他") {
    if (order.order_type !== "其他") {
      return res
        .status(400)
        .json({ code: 400, message: "服务方类型与工单类型不匹配" });
    }
  }

  db.prepare(
    `
    UPDATE service_order SET
      provider_id = ?,
      status = 'assigned',
      assigned_at = datetime('now', 'localtime'),
      updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `,
  ).run(provider_id, req.params.id);

  const updated = getOrderWithDetails(req.params.id);

  res.json({ code: 200, data: updated, message: "工单已派单" });
});

router.put("/:id/accept", (req, res) => {
  const order = db
    .prepare("SELECT * FROM service_order WHERE id = ?")
    .get(req.params.id);
  if (!order) {
    return res.status(404).json({ code: 404, message: "服务工单不存在" });
  }
  if (order.status !== "assigned") {
    return res
      .status(400)
      .json({ code: 400, message: `当前状态【${order.status}】不能接单` });
  }

  db.prepare(
    `
    UPDATE service_order SET
      status = 'accepted',
      accepted_at = datetime('now', 'localtime'),
      updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `,
  ).run(req.params.id);

  const updated = getOrderWithDetails(req.params.id);

  res.json({ code: 200, data: updated, message: "工单已接单" });
});

router.put("/:id/start-service", (req, res) => {
  const order = db
    .prepare("SELECT * FROM service_order WHERE id = ?")
    .get(req.params.id);
  if (!order) {
    return res.status(404).json({ code: 404, message: "服务工单不存在" });
  }
  if (!["accepted", "returned"].includes(order.status)) {
    return res
      .status(400)
      .json({ code: 400, message: `当前状态【${order.status}】不能开始服务` });
  }

  db.prepare(
    `
    UPDATE service_order SET
      status = 'servicing',
      service_started_at = datetime('now', 'localtime'),
      updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `,
  ).run(req.params.id);

  const updated = getOrderWithDetails(req.params.id);

  res.json({ code: 200, data: updated, message: "已开始上门服务" });
});

router.put("/:id/finish-service", (req, res) => {
  const order = db
    .prepare("SELECT * FROM service_order WHERE id = ?")
    .get(req.params.id);
  if (!order) {
    return res.status(404).json({ code: 404, message: "服务工单不存在" });
  }
  if (order.status !== "servicing") {
    return res
      .status(400)
      .json({ code: 400, message: `当前状态【${order.status}】不能完成服务` });
  }

  const { service_result } = req.body;
  if (!service_result) {
    return res.status(400).json({ code: 400, message: "请填写服务结果" });
  }

  db.prepare(
    `
    UPDATE service_order SET
      status = 'service_done',
      service_result = ?,
      service_finished_at = datetime('now', 'localtime'),
      handle_result = COALESCE(?, handle_result),
      updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `,
  ).run(service_result, service_result, req.params.id);

  const updated = getOrderWithDetails(req.params.id);

  res.json({ code: 200, data: updated, message: "服务已完成，待回访确认" });
});

router.put("/:id/return", (req, res) => {
  const order = db
    .prepare("SELECT * FROM service_order WHERE id = ?")
    .get(req.params.id);
  if (!order) {
    return res.status(404).json({ code: 404, message: "服务工单不存在" });
  }
  if (!["service_done", "servicing", "accepted"].includes(order.status)) {
    return res
      .status(400)
      .json({ code: 400, message: `当前状态【${order.status}】不能打回` });
  }

  const { return_reason } = req.body;
  if (!return_reason) {
    return res.status(400).json({ code: 400, message: "请填写打回原因" });
  }

  db.prepare(
    `
    UPDATE service_order SET
      status = 'returned',
      return_count = return_count + 1,
      return_reason = ?,
      last_returned_at = datetime('now', 'localtime'),
      updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `,
  ).run(return_reason, req.params.id);

  const updated = getOrderWithDetails(req.params.id);

  const elderly = db
    .prepare("SELECT name FROM elderly WHERE id = ?")
    .get(order.elderly_id);

  db.prepare(
    `
    INSERT INTO alert (order_id, elderly_id, alert_type, alert_level, content)
    VALUES (?, ?, 'order_returned', 'warning', ?)
  `,
  ).run(
    order.id,
    order.elderly_id,
    `工单被打回重办（第${updated.return_count}次），老人：${elderly ? elderly.name : "未知"}，原因：${return_reason}`,
  );

  res.json({ code: 200, data: updated, message: "工单已打回重办" });
});

router.put("/:id/followup", (req, res) => {
  const order = db
    .prepare("SELECT * FROM service_order WHERE id = ?")
    .get(req.params.id);
  if (!order) {
    return res.status(404).json({ code: 404, message: "服务工单不存在" });
  }
  if (order.status !== "service_done") {
    return res
      .status(400)
      .json({ code: 400, message: `当前状态【${order.status}】不能回访` });
  }

  const { followup_visitor_id, followup_result, followup_satisfied } = req.body;

  if (!followup_visitor_id) {
    return res.status(400).json({ code: 400, message: "请选择回访人员" });
  }
  if (!followup_result) {
    return res.status(400).json({ code: 400, message: "请填写回访结果" });
  }
  if (followup_satisfied === undefined || followup_satisfied === null) {
    return res.status(400).json({ code: 400, message: "请确认老人是否满意" });
  }

  const visitor = db
    .prepare("SELECT * FROM visitor WHERE id = ?")
    .get(followup_visitor_id);
  if (!visitor) {
    return res.status(400).json({ code: 400, message: "回访人员不存在" });
  }

  const isSatisfied = followup_satisfied ? 1 : 0;

  if (isSatisfied) {
    db.prepare(
      `
      UPDATE service_order SET
        status = 'followup_done',
        followup_visitor_id = ?,
        followup_result = ?,
        followup_satisfied = 1,
        followup_at = datetime('now', 'localtime'),
        final_closed_at = datetime('now', 'localtime'),
        finished_at = datetime('now', 'localtime'),
        updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `,
    ).run(followup_visitor_id, followup_result, req.params.id);

    updateTaskStatusIfNeeded(order.task_id);
  } else {
    db.prepare(
      `
      UPDATE service_order SET
        status = 'returned',
        return_count = return_count + 1,
        return_reason = ?,
        last_returned_at = datetime('now', 'localtime'),
        followup_visitor_id = ?,
        followup_result = ?,
        followup_satisfied = 0,
        followup_at = datetime('now', 'localtime'),
        updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `,
    ).run(
      `回访不满意：${followup_result}`,
      followup_visitor_id,
      followup_result,
      req.params.id,
    );

    const elderly = db
      .prepare("SELECT name FROM elderly WHERE id = ?")
      .get(order.elderly_id);

    db.prepare(
      `
      INSERT INTO alert (order_id, elderly_id, alert_type, alert_level, content)
      VALUES (?, ?, 'order_returned', 'danger', ?)
    `,
    ).run(
      order.id,
      order.elderly_id,
      `回访不通过被打回，老人：${elderly ? elderly.name : "未知"}，回访结果：${followup_result}`,
    );
  }

  const updated = getOrderWithDetails(req.params.id);

  const message = isSatisfied ? "回访通过，工单已办结" : "回访不通过，工单已打回";
  res.json({ code: 200, data: updated, message });
});

router.put("/:id/process", (req, res) => {
  const order = db
    .prepare("SELECT * FROM service_order WHERE id = ?")
    .get(req.params.id);
  if (!order) {
    return res.status(404).json({ code: 404, message: "服务工单不存在" });
  }
  if (["followup_done", "done"].includes(order.status)) {
    return res.status(400).json({ code: 400, message: "工单已办结，不能修改" });
  }

  const { handler, handle_result } = req.body;

  db.prepare(
    `
    UPDATE service_order SET
      handler = COALESCE(?, handler),
      handle_result = COALESCE(?, handle_result),
      status = CASE WHEN status = 'pending' THEN 'processing' ELSE status END,
      updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `,
  ).run(handler || null, handle_result || null, req.params.id);

  const updated = getOrderWithDetails(req.params.id);

  res.json({ code: 200, data: updated, message: "处理记录已更新" });
});

router.put("/:id/complete", (req, res) => {
  const order = db
    .prepare("SELECT * FROM service_order WHERE id = ?")
    .get(req.params.id);
  if (!order) {
    return res.status(404).json({ code: 404, message: "服务工单不存在" });
  }
  if (["followup_done", "done"].includes(order.status)) {
    return res.status(400).json({ code: 400, message: "工单已办结" });
  }

  const { handle_result, handler } = req.body;

  db.prepare(
    `
    UPDATE service_order SET
      status = 'done',
      handle_result = COALESCE(?, handle_result),
      handler = COALESCE(?, handler),
      finished_at = datetime('now', 'localtime'),
      final_closed_at = datetime('now', 'localtime'),
      updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `,
  ).run(handle_result || null, handler || null, req.params.id);

  const updated = getOrderWithDetails(req.params.id);

  updateTaskStatusIfNeeded(order.task_id);

  res.json({ code: 200, data: updated, message: "工单已办结" });
});

router.get("/status/list", (req, res) => {
  const list = Object.entries(ORDER_STATUS_MAP).map(([value, label]) => ({
    value,
    label,
  }));
  res.json({ code: 200, data: list });
});

router.get("/order-type/list", (req, res) => {
  const list = VALID_ORDER_TYPES.map((t) => ({ value: t, label: t }));
  res.json({ code: 200, data: list });
});

router.post("/check-overdue", (req, res) => {
  const count = checkOverdueOrders();
  res.json({ code: 200, data: { alert_count: count }, message: `检查完成，新增${count}条预警` });
});

module.exports = router;
module.exports.ORDER_STATUS_MAP = ORDER_STATUS_MAP;
module.exports.VALID_ORDER_TYPES = VALID_ORDER_TYPES;
module.exports.checkOverdueOrders = checkOverdueOrders;
module.exports.getOrderWithDetails = getOrderWithDetails;
module.exports.updateTaskStatusIfNeeded = updateTaskStatusIfNeeded;
