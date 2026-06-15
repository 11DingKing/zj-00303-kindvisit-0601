const express = require("express");
const router = express.Router();
const db = require("../db");
const dayjs = require("dayjs");
const { VALID_CATEGORIES } = require("./elderly");

router.get("/overview", (req, res) => {
  const { startDate, endDate, township } = req.query;

  const today = dayjs();
  const start = startDate || today.startOf("month").format("YYYY-MM-DD");
  const end = endDate || today.endOf("month").format("YYYY-MM-DD");

  let whereElderly = ["status = 'active'"];
  let paramsElderly = [];
  if (township) {
    whereElderly.push("township = ?");
    paramsElderly.push(township);
  }
  const whereElderlySql = whereElderly.join(" AND ");

  let whereTask = ["1=1"];
  let paramsTask = [];
  if (township) {
    whereTask.push("e.township = ?");
    paramsTask.push(township);
  }
  whereTask.push("vt.plan_visit_date BETWEEN ? AND ?");
  paramsTask.push(start, end);
  const whereTaskSql = whereTask.join(" AND ");

  const totalElderly = db
    .prepare(`SELECT COUNT(*) as count FROM elderly WHERE ${whereElderlySql}`)
    .get(...paramsElderly).count;

  const totalTasks = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM visit_task vt
    LEFT JOIN elderly e ON vt.elderly_id = e.id
    WHERE ${whereTaskSql}
  `,
    )
    .get(...paramsTask).count;

  const visitedTasks = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM visit_task vt
    LEFT JOIN elderly e ON vt.elderly_id = e.id
    WHERE ${whereTaskSql}
    AND vt.status IN ('visited', 'referral', 'done')
    AND vt.actual_visit_date IS NOT NULL
  `,
    )
    .get(...paramsTask).count;

  const onTimeVisited = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM visit_task vt
    LEFT JOIN elderly e ON vt.elderly_id = e.id
    WHERE ${whereTaskSql}
    AND vt.status IN ('visited', 'referral', 'done')
    AND vt.actual_visit_date IS NOT NULL
    AND vt.actual_visit_date <= vt.plan_visit_date
  `,
    )
    .get(...paramsTask).count;

  const totalOrders = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    WHERE date(so.created_at) BETWEEN ? AND ?
    ${township ? "AND e.township = ?" : ""}
  `,
    )
    .get(start, end, ...(township ? [township] : [])).count;

  const doneOrders = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    WHERE date(so.created_at) BETWEEN ? AND ?
    AND so.status = 'done'
    ${township ? "AND e.township = ?" : ""}
  `,
    )
    .get(start, end, ...(township ? [township] : [])).count;

  const pendingTasks = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM visit_task vt
    LEFT JOIN elderly e ON vt.elderly_id = e.id
    WHERE ${whereTaskSql}
    AND vt.status = 'pending'
  `,
    )
    .get(...paramsTask).count;

  const overdueTasks = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM visit_task vt
    LEFT JOIN elderly e ON vt.elderly_id = e.id
    WHERE ${whereTaskSql}
    AND vt.status = 'overdue'
  `,
    )
    .get(...paramsTask).count;

  const unreadAlerts = db
    .prepare("SELECT COUNT(*) as count FROM alert WHERE is_read = 0")
    .get().count;

  const visitRate =
    totalTasks > 0 ? ((visitedTasks / totalTasks) * 100).toFixed(1) : "0.0";
  const onTimeRate =
    totalTasks > 0 ? ((onTimeVisited / totalTasks) * 100).toFixed(1) : "0.0";
  const orderDoneRate =
    totalOrders > 0 ? ((doneOrders / totalOrders) * 100).toFixed(1) : "0.0";

  res.json({
    code: 200,
    data: {
      total_elderly: totalElderly,
      total_tasks: totalTasks,
      visited_tasks: visitedTasks,
      pending_tasks: pendingTasks,
      overdue_tasks: overdueTasks,
      visit_rate: visitRate + "%",
      on_time_rate: onTimeRate + "%",
      total_orders: totalOrders,
      done_orders: doneOrders,
      order_done_rate: orderDoneRate + "%",
      unread_alerts: unreadAlerts,
      period: { start, end },
    },
  });
});

router.get("/by-category", (req, res) => {
  const { startDate, endDate, township } = req.query;

  const today = dayjs();
  const start = startDate || today.startOf("month").format("YYYY-MM-DD");
  const end = endDate || today.endOf("month").format("YYYY-MM-DD");

  let townshipCond = "";
  let townshipParams = [];
  if (township) {
    townshipCond = "AND e.township = ?";
    townshipParams.push(township);
  }

  const result = [];

  for (const category of VALID_CATEGORIES) {
    const elderlyCount = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM elderly 
      WHERE status = 'active' AND category = ?
      ${townshipCond}
    `,
      )
      .get(category, ...townshipParams).count;

    const taskTotal = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM visit_task vt
      LEFT JOIN elderly e ON vt.elderly_id = e.id
      WHERE vt.category = ?
      AND vt.plan_visit_date BETWEEN ? AND ?
      ${townshipCond}
    `,
      )
      .get(category, start, end, ...townshipParams).count;

    const taskVisited = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM visit_task vt
      LEFT JOIN elderly e ON vt.elderly_id = e.id
      WHERE vt.category = ?
      AND vt.plan_visit_date BETWEEN ? AND ?
      AND vt.status IN ('visited', 'referral', 'done')
      AND vt.actual_visit_date IS NOT NULL
      ${townshipCond}
    `,
      )
      .get(category, start, end, ...townshipParams).count;

    const taskOnTime = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM visit_task vt
      LEFT JOIN elderly e ON vt.elderly_id = e.id
      WHERE vt.category = ?
      AND vt.plan_visit_date BETWEEN ? AND ?
      AND vt.status IN ('visited', 'referral', 'done')
      AND vt.actual_visit_date IS NOT NULL
      AND vt.actual_visit_date <= vt.plan_visit_date
      ${townshipCond}
    `,
      )
      .get(category, start, end, ...townshipParams).count;

    const orderTotal = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM service_order so
      LEFT JOIN elderly e ON so.elderly_id = e.id
      WHERE e.category = ?
      AND date(so.created_at) BETWEEN ? AND ?
      ${townshipCond}
    `,
      )
      .get(category, start, end, ...townshipParams).count;

    const orderDone = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM service_order so
      LEFT JOIN elderly e ON so.elderly_id = e.id
      WHERE e.category = ?
      AND date(so.created_at) BETWEEN ? AND ?
      AND so.status = 'done'
      ${townshipCond}
    `,
      )
      .get(category, start, end, ...townshipParams).count;

    result.push({
      category,
      elderly_count: elderlyCount,
      task_total: taskTotal,
      task_visited: taskVisited,
      task_on_time: taskOnTime,
      visit_rate:
        taskTotal > 0
          ? ((taskVisited / taskTotal) * 100).toFixed(1) + "%"
          : "0.0%",
      on_time_rate:
        taskTotal > 0
          ? ((taskOnTime / taskTotal) * 100).toFixed(1) + "%"
          : "0.0%",
      order_total: orderTotal,
      order_done: orderDone,
      order_done_rate:
        orderTotal > 0
          ? ((orderDone / orderTotal) * 100).toFixed(1) + "%"
          : "0.0%",
    });
  }

  res.json({ code: 200, data: result, period: { start, end } });
});

router.get("/by-township", (req, res) => {
  const { startDate, endDate } = req.query;

  const today = dayjs();
  const start = startDate || today.startOf("month").format("YYYY-MM-DD");
  const end = endDate || today.endOf("month").format("YYYY-MM-DD");

  const townships = db
    .prepare(
      `
    SELECT DISTINCT township FROM elderly 
    WHERE status = 'active' AND township IS NOT NULL AND township != ''
    ORDER BY township
  `,
    )
    .all()
    .map((t) => t.township);

  const result = [];

  for (const township of townships) {
    const elderlyCount = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM elderly 
      WHERE status = 'active' AND township = ?
    `,
      )
      .get(township).count;

    const taskTotal = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM visit_task vt
      LEFT JOIN elderly e ON vt.elderly_id = e.id
      WHERE e.township = ?
      AND vt.plan_visit_date BETWEEN ? AND ?
    `,
      )
      .get(township, start, end).count;

    const taskVisited = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM visit_task vt
      LEFT JOIN elderly e ON vt.elderly_id = e.id
      WHERE e.township = ?
      AND vt.plan_visit_date BETWEEN ? AND ?
      AND vt.status IN ('visited', 'referral', 'done')
      AND vt.actual_visit_date IS NOT NULL
    `,
      )
      .get(township, start, end).count;

    const orderTotal = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM service_order so
      LEFT JOIN elderly e ON so.elderly_id = e.id
      WHERE e.township = ?
      AND date(so.created_at) BETWEEN ? AND ?
    `,
      )
      .get(township, start, end).count;

    const orderDone = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM service_order so
      LEFT JOIN elderly e ON so.elderly_id = e.id
      WHERE e.township = ?
      AND date(so.created_at) BETWEEN ? AND ?
      AND so.status = 'done'
    `,
      )
      .get(township, start, end).count;

    result.push({
      township,
      elderly_count: elderlyCount,
      task_total: taskTotal,
      task_visited: taskVisited,
      visit_rate:
        taskTotal > 0
          ? ((taskVisited / taskTotal) * 100).toFixed(1) + "%"
          : "0.0%",
      order_total: orderTotal,
      order_done: orderDone,
      order_done_rate:
        orderTotal > 0
          ? ((orderDone / orderTotal) * 100).toFixed(1) + "%"
          : "0.0%",
    });
  }

  res.json({ code: 200, data: result, period: { start, end } });
});

module.exports = router;
