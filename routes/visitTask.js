const express = require("express");
const router = express.Router();
const db = require("../db");
const dayjs = require("dayjs");
const { getFrequencyDays, VALID_CATEGORIES } = require("./elderly");

const TASK_STATUS = {
  PENDING: "pending",
  ASSIGNED: "assigned",
  VISITED: "visited",
  REFERRAL: "referral",
  DONE: "done",
  OVERDUE: "overdue",
};

const TASK_STATUS_MAP = {
  pending: "待派单",
  assigned: "已派单",
  visited: "已探访",
  referral: "需转介",
  done: "已办结",
  overdue: "超时预警",
};

const VISIT_RESULTS = ["见到本人", "未见到", "家属代见", "邻居代见"];
const REFERRAL_TYPES = ["助餐", "医疗", "家政", "心理疏导", "其他"];

function generateTasksForElderly(elderlyId, startDate = null) {
  const elderly = db
    .prepare("SELECT * FROM elderly WHERE id = ? AND status = 'active'")
    .get(elderlyId);
  if (!elderly) return 0;

  const days = getFrequencyDays(elderly.visit_frequency);
  const start = startDate ? dayjs(startDate) : dayjs();
  let count = 0;

  for (let i = 0; i < 4; i++) {
    const planDate = start.add(i * days, "day").format("YYYY-MM-DD");

    const exist = db
      .prepare(
        `
      SELECT id FROM visit_task 
      WHERE elderly_id = ? AND plan_visit_date = ? AND status NOT IN ('done', 'overdue')
    `,
      )
      .get(elderlyId, planDate);

    if (!exist) {
      db.prepare(
        `
        INSERT INTO visit_task (elderly_id, category, visit_frequency, plan_visit_date, status, consecutive_missed)
        VALUES (?, ?, ?, ?, 'pending', ?)
      `,
      ).run(
        elderlyId,
        elderly.category,
        elderly.visit_frequency,
        planDate,
        elderly.consecutive_missed || 0,
      );
      count++;
    }
  }

  return count;
}

function batchGenerateTasks(category = null) {
  let where = "status = 'active'";
  let params = [];

  if (category && VALID_CATEGORIES.includes(category)) {
    where += " AND category = ?";
    params.push(category);
  }

  const elderlyList = db
    .prepare(`SELECT id FROM elderly WHERE ${where}`)
    .all(...params);
  let total = 0;

  for (const e of elderlyList) {
    total += generateTasksForElderly(e.id);
  }

  return total;
}

function checkOverdueTasks() {
  const today = dayjs().format("YYYY-MM-DD");
  const tasks = db
    .prepare(
      `
    SELECT * FROM visit_task 
    WHERE status IN ('pending', 'assigned') 
    AND plan_visit_date < ?
  `,
    )
    .all(today);

  let count = 0;
  for (const task of tasks) {
    db.prepare(
      `
      UPDATE visit_task SET status = 'overdue', updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `,
    ).run(task.id);

    const exist = db
      .prepare(
        `
      SELECT id FROM alert WHERE task_id = ? AND alert_type = 'overdue'
    `,
      )
      .get(task.id);

    if (!exist) {
      db.prepare(
        `
        INSERT INTO alert (task_id, elderly_id, alert_type, alert_level, content)
        VALUES (?, ?, 'overdue', 'warning', ?)
      `,
      ).run(
        task.id,
        task.elderly_id,
        `探访任务超时，计划日期：${task.plan_visit_date}`,
      );
    }
    count++;
  }

  return count;
}

router.get("/", (req, res) => {
  const {
    page = 1,
    pageSize = 20,
    status,
    category,
    visitor_id,
    elderly_id,
    startDate,
    endDate,
    township,
  } = req.query;
  const offset = (page - 1) * pageSize;

  let where = ["1=1"];
  let params = [];

  if (status) {
    where.push("vt.status = ?");
    params.push(status);
  }
  if (category) {
    where.push("vt.category = ?");
    params.push(category);
  }
  if (visitor_id) {
    where.push("vt.visitor_id = ?");
    params.push(visitor_id);
  }
  if (elderly_id) {
    where.push("vt.elderly_id = ?");
    params.push(elderly_id);
  }
  if (startDate) {
    where.push("vt.plan_visit_date >= ?");
    params.push(startDate);
  }
  if (endDate) {
    where.push("vt.plan_visit_date <= ?");
    params.push(endDate);
  }
  if (township) {
    where.push("e.township = ?");
    params.push(township);
  }

  const whereSql = where.join(" AND ");

  const total = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM visit_task vt
    LEFT JOIN elderly e ON vt.elderly_id = e.id
    WHERE ${whereSql}
  `,
    )
    .get(...params).count;

  const list = db
    .prepare(
      `
    SELECT vt.*, e.name as elderly_name, e.phone as elderly_phone, 
           e.address as elderly_address, e.township, e.village,
           v.name as visitor_name, v.phone as visitor_phone
    FROM visit_task vt
    LEFT JOIN elderly e ON vt.elderly_id = e.id
    LEFT JOIN visitor v ON vt.visitor_id = v.id
    WHERE ${whereSql}
    ORDER BY vt.plan_visit_date ASC, vt.id DESC
    LIMIT ? OFFSET ?
  `,
    )
    .all(...params, Number(pageSize), offset);

  const result = list.map((item) => ({
    ...item,
    status_text: TASK_STATUS_MAP[item.status] || item.status,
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
  const task = db
    .prepare(
      `
    SELECT vt.*, e.name as elderly_name, e.id_card as elderly_id_card,
           e.phone as elderly_phone, e.age as elderly_age, e.gender as elderly_gender,
           e.address as elderly_address, e.county, e.township, e.village,
           v.name as visitor_name, v.phone as visitor_phone
    FROM visit_task vt
    LEFT JOIN elderly e ON vt.elderly_id = e.id
    LEFT JOIN visitor v ON vt.visitor_id = v.id
    WHERE vt.id = ?
  `,
    )
    .get(req.params.id);

  if (!task) {
    return res.status(404).json({ code: 404, message: "探访任务不存在" });
  }

  task.status_text = TASK_STATUS_MAP[task.status] || task.status;
  res.json({ code: 200, data: task });
});

router.post("/generate", (req, res) => {
  const { elderly_id, category } = req.body;

  let count = 0;
  if (elderly_id) {
    count = generateTasksForElderly(elderly_id);
  } else {
    count = batchGenerateTasks(category);
  }

  checkOverdueTasks();

  res.json({
    code: 200,
    data: { generated: count },
    message: `成功生成${count}条探访任务`,
  });
});

router.post("/assign", (req, res) => {
  const { task_ids, visitor_id } = req.body;

  if (!task_ids || !Array.isArray(task_ids) || task_ids.length === 0) {
    return res.status(400).json({ code: 400, message: "请选择要派单的任务" });
  }
  if (!visitor_id) {
    return res.status(400).json({ code: 400, message: "请选择探访员" });
  }

  const visitor = db
    .prepare("SELECT * FROM visitor WHERE id = ?")
    .get(visitor_id);
  if (!visitor) {
    return res.status(404).json({ code: 404, message: "探访员不存在" });
  }

  const stmt = db.prepare(`
    UPDATE visit_task 
    SET visitor_id = ?, status = 'assigned', updated_at = datetime('now', 'localtime')
    WHERE id = ? AND status IN ('pending', 'overdue')
  `);

  let success = 0;
  const transaction = db.transaction(() => {
    for (const id of task_ids) {
      const result = stmt.run(visitor_id, id);
      if (result.changes > 0) success++;
    }
  });

  transaction();

  res.json({
    code: 200,
    data: { success, total: task_ids.length },
    message: `成功派单${success}条`,
  });
});

router.post("/:id/visit", (req, res) => {
  const task = db
    .prepare("SELECT * FROM visit_task WHERE id = ?")
    .get(req.params.id);
  if (!task) {
    return res.status(404).json({ code: 404, message: "探访任务不存在" });
  }
  if (!["assigned", "overdue"].includes(task.status)) {
    return res.status(400).json({ code: 400, message: "当前任务状态不可探访" });
  }

  const {
    visit_result,
    recent_situation,
    difficulties,
    need_referral,
    referral_type,
    actual_visit_date,
  } = req.body;

  if (!visit_result || !VISIT_RESULTS.includes(visit_result)) {
    return res.status(400).json({ code: 400, message: "探访结果不正确" });
  }
  if (
    need_referral &&
    (!referral_type || !REFERRAL_TYPES.includes(referral_type))
  ) {
    return res.status(400).json({ code: 400, message: "转介类型不正确" });
  }

  const actualDate = actual_visit_date || dayjs().format("YYYY-MM-DD");
  const missed = visit_result === "未见到";
  const newStatus = need_referral ? "referral" : "visited";

  const elderly = db
    .prepare("SELECT * FROM elderly WHERE id = ?")
    .get(task.elderly_id);

  const newMissedCount = missed ? (elderly.consecutive_missed || 0) + 1 : 0;

  const transaction = db.transaction(() => {
    db.prepare(
      `
      UPDATE visit_task SET
        status = ?,
        visit_result = ?,
        actual_visit_date = ?,
        recent_situation = ?,
        difficulties = ?,
        need_referral = ?,
        referral_type = ?,
        consecutive_missed = ?,
        updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `,
    ).run(
      newStatus,
      visit_result,
      actualDate,
      recent_situation || null,
      difficulties || null,
      need_referral ? 1 : 0,
      referral_type || null,
      newMissedCount,
      req.params.id,
    );

    db.prepare(
      `
      UPDATE elderly SET
        consecutive_missed = ?,
        updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `,
    ).run(newMissedCount, task.elderly_id);

    db.prepare(
      `
      UPDATE visit_task SET
        consecutive_missed = ?,
        updated_at = datetime('now', 'localtime')
      WHERE elderly_id = ? AND status NOT IN ('done', 'visited', 'referral')
    `,
    ).run(newMissedCount, task.elderly_id);

    if (need_referral) {
      db.prepare(
        `
        INSERT INTO service_order (task_id, elderly_id, visitor_id, order_type, description, status)
        VALUES (?, ?, ?, ?, ?, 'pending')
      `,
      ).run(
        task.id,
        task.elderly_id,
        task.visitor_id,
        referral_type,
        difficulties || "探访发现需转介服务",
      );
    }

    if (newMissedCount === 2) {
      db.prepare(
        `
        INSERT INTO alert (task_id, elderly_id, alert_type, alert_level, content)
        VALUES (?, ?, 'missed_twice', 'danger', ?)
      `,
      ).run(
        task.id,
        task.elderly_id,
        `${elderly.name || "老人"}连续${newMissedCount}次未探访到，请乡镇${elderly.township || ""}及时关注核实`,
      );
    }
  });

  transaction();

  const updated = db
    .prepare(
      `
    SELECT vt.*, e.name as elderly_name, e.consecutive_missed as elderly_consecutive_missed
    FROM visit_task vt
    LEFT JOIN elderly e ON vt.elderly_id = e.id
    WHERE vt.id = ?
  `,
    )
    .get(req.params.id);

  updated.status_text = TASK_STATUS_MAP[updated.status] || updated.status;

  res.json({
    code: 200,
    data: updated,
    message: "探访记录已提交",
    alert: newMissedCount === 2 ? "已触发连续未探访预警" : null,
  });
});

router.post("/:id/complete", (req, res) => {
  const task = db
    .prepare("SELECT * FROM visit_task WHERE id = ?")
    .get(req.params.id);
  if (!task) {
    return res.status(404).json({ code: 404, message: "探访任务不存在" });
  }

  const validStatuses = ["visited", "referral"];
  if (!validStatuses.includes(task.status)) {
    return res.status(400).json({ code: 400, message: "当前状态不可办结" });
  }

  if (task.status === "referral") {
    const pendingOrders = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM service_order 
      WHERE task_id = ? AND status != 'done'
    `,
      )
      .get(req.params.id).count;

    if (pendingOrders > 0) {
      return res
        .status(400)
        .json({ code: 400, message: "还有未办结的服务工单，不能办结任务" });
    }
  }

  db.prepare(
    `
    UPDATE visit_task SET status = 'done', updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `,
  ).run(req.params.id);

  generateTasksForElderly(
    task.elderly_id,
    dayjs(task.plan_visit_date).add(1, "day").format("YYYY-MM-DD"),
  );

  const updated = db
    .prepare("SELECT * FROM visit_task WHERE id = ?")
    .get(req.params.id);
  updated.status_text = TASK_STATUS_MAP[updated.status] || updated.status;

  res.json({ code: 200, data: updated, message: "任务已办结" });
});

router.get("/status/list", (req, res) => {
  const list = Object.entries(TASK_STATUS_MAP).map(([value, label]) => ({
    value,
    label,
  }));
  res.json({ code: 200, data: list });
});

router.get("/visit-result/list", (req, res) => {
  const list = VISIT_RESULTS.map((r) => ({ value: r, label: r }));
  res.json({ code: 200, data: list });
});

router.get("/referral-type/list", (req, res) => {
  const list = REFERRAL_TYPES.map((r) => ({ value: r, label: r }));
  res.json({ code: 200, data: list });
});

module.exports = router;
module.exports.TASK_STATUS = TASK_STATUS;
module.exports.TASK_STATUS_MAP = TASK_STATUS_MAP;
module.exports.generateTasksForElderly = generateTasksForElderly;
module.exports.batchGenerateTasks = batchGenerateTasks;
module.exports.checkOverdueTasks = checkOverdueTasks;
module.exports.VISIT_RESULTS = VISIT_RESULTS;
module.exports.REFERRAL_TYPES = REFERRAL_TYPES;
