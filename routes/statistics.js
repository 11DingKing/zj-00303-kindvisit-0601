const express = require("express");
const router = express.Router();
const db = require("../db");
const dayjs = require("dayjs");
const { VALID_CATEGORIES } = require("./elderly");

function buildOrderStats(start, end, township = null) {
  let townshipCond = "";
  let townshipParams = [];
  if (township) {
    townshipCond = "AND e.township = ?";
    townshipParams.push(township);
  }

  const totalOrders = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    WHERE date(so.created_at) BETWEEN ? AND ?
    ${townshipCond}
  `,
    )
    .get(start, end, ...townshipParams).count;

  const doneOrders = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    WHERE date(so.created_at) BETWEEN ? AND ?
    AND so.status IN ('followup_done', 'done')
    ${townshipCond}
  `,
    )
    .get(start, end, ...townshipParams).count;

  const followupDoneOrders = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    WHERE date(so.created_at) BETWEEN ? AND ?
    AND so.status = 'followup_done'
    ${townshipCond}
  `,
    )
    .get(start, end, ...townshipParams).count;

  const satisfiedOrders = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    WHERE date(so.created_at) BETWEEN ? AND ?
    AND so.followup_satisfied = 1
    ${townshipCond}
  `,
    )
    .get(start, end, ...townshipParams).count;

  const returnedOrders = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    WHERE date(so.created_at) BETWEEN ? AND ?
    AND so.return_count > 0
    ${townshipCond}
  `,
    )
    .get(start, end, ...townshipParams).count;

  const pendingOrders = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    WHERE date(so.created_at) BETWEEN ? AND ?
    AND so.status NOT IN ('followup_done', 'done')
    ${townshipCond}
  `,
    )
    .get(start, end, ...townshipParams).count;

  const pendingFollowup = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM service_order so
    LEFT JOIN elderly e ON so.elderly_id = e.id
    WHERE date(so.created_at) BETWEEN ? AND ?
    AND so.status = 'service_done'
    ${townshipCond}
  `,
    )
    .get(start, end, ...townshipParams).count;

  const orderDoneRate =
    totalOrders > 0 ? ((doneOrders / totalOrders) * 100).toFixed(1) : "0.0";

  const satisfactionRate =
    followupDoneOrders > 0
      ? ((satisfiedOrders / followupDoneOrders) * 100).toFixed(1)
      : "0.0";

  const returnRate =
    totalOrders > 0 ? ((returnedOrders / totalOrders) * 100).toFixed(1) : "0.0";

  return {
    total_orders: totalOrders,
    done_orders: doneOrders,
    followup_done_orders: followupDoneOrders,
    satisfied_orders: satisfiedOrders,
    returned_orders: returnedOrders,
    pending_orders: pendingOrders,
    pending_followup: pendingFollowup,
    order_done_rate: orderDoneRate + "%",
    satisfaction_rate: satisfactionRate + "%",
    return_rate: returnRate + "%",
  };
}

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

  const orderStats = buildOrderStats(start, end, township);

  const visitRate =
    totalTasks > 0 ? ((visitedTasks / totalTasks) * 100).toFixed(1) : "0.0";
  const onTimeRate =
    totalTasks > 0 ? ((onTimeVisited / totalTasks) * 100).toFixed(1) : "0.0";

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
      ...orderStats,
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

    const orderStats = db
      .prepare(
        `
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN status IN ('followup_done', 'done') THEN 1 ELSE 0 END) as done,
        SUM(CASE WHEN status = 'followup_done' THEN 1 ELSE 0 END) as followup_done,
        SUM(CASE WHEN followup_satisfied = 1 THEN 1 ELSE 0 END) as satisfied,
        SUM(CASE WHEN return_count > 0 THEN 1 ELSE 0 END) as returned
      FROM service_order so
      LEFT JOIN elderly e ON so.elderly_id = e.id
      WHERE e.category = ?
      AND date(so.created_at) BETWEEN ? AND ?
      ${townshipCond}
    `,
      )
      .get(category, start, end, ...townshipParams);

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
      order_total: orderStats.total || 0,
      order_done: orderStats.done || 0,
      order_followup_done: orderStats.followup_done || 0,
      order_satisfied: orderStats.satisfied || 0,
      order_returned: orderStats.returned || 0,
      order_done_rate:
        (orderStats.total || 0) > 0
          ? (((orderStats.done || 0) / (orderStats.total || 0)) * 100).toFixed(
              1,
            ) + "%"
          : "0.0%",
      satisfaction_rate:
        (orderStats.followup_done || 0) > 0
          ? (
              ((orderStats.satisfied || 0) / (orderStats.followup_done || 0)) *
              100
            ).toFixed(1) + "%"
          : "0.0%",
      return_rate:
        (orderStats.total || 0) > 0
          ? (
              ((orderStats.returned || 0) / (orderStats.total || 0)) *
              100
            ).toFixed(1) + "%"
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

    const orderStats = db
      .prepare(
        `
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN status IN ('followup_done', 'done') THEN 1 ELSE 0 END) as done,
        SUM(CASE WHEN status = 'followup_done' THEN 1 ELSE 0 END) as followup_done,
        SUM(CASE WHEN followup_satisfied = 1 THEN 1 ELSE 0 END) as satisfied,
        SUM(CASE WHEN return_count > 0 THEN 1 ELSE 0 END) as returned
      FROM service_order so
      LEFT JOIN elderly e ON so.elderly_id = e.id
      WHERE e.township = ?
      AND date(so.created_at) BETWEEN ? AND ?
    `,
      )
      .get(township, start, end);

    result.push({
      township,
      elderly_count: elderlyCount,
      task_total: taskTotal,
      task_visited: taskVisited,
      visit_rate:
        taskTotal > 0
          ? ((taskVisited / taskTotal) * 100).toFixed(1) + "%"
          : "0.0%",
      order_total: orderStats.total || 0,
      order_done: orderStats.done || 0,
      order_followup_done: orderStats.followup_done || 0,
      order_satisfied: orderStats.satisfied || 0,
      order_returned: orderStats.returned || 0,
      order_done_rate:
        (orderStats.total || 0) > 0
          ? (((orderStats.done || 0) / (orderStats.total || 0)) * 100).toFixed(
              1,
            ) + "%"
          : "0.0%",
      satisfaction_rate:
        (orderStats.followup_done || 0) > 0
          ? (
              ((orderStats.satisfied || 0) / (orderStats.followup_done || 0)) *
              100
            ).toFixed(1) + "%"
          : "0.0%",
      return_rate:
        (orderStats.total || 0) > 0
          ? (
              ((orderStats.returned || 0) / (orderStats.total || 0)) *
              100
            ).toFixed(1) + "%"
          : "0.0%",
    });
  }

  res.json({ code: 200, data: result, period: { start, end } });
});

router.get("/by-order-type", (req, res) => {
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

  const types = db
    .prepare(
      `
    SELECT DISTINCT order_type FROM service_order
    WHERE order_type IS NOT NULL AND order_type != ''
    ORDER BY order_type
  `,
    )
    .all()
    .map((t) => t.order_type);

  const result = [];

  for (const orderType of types) {
    const stats = db
      .prepare(
        `
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN status IN ('followup_done', 'done') THEN 1 ELSE 0 END) as done,
        SUM(CASE WHEN status = 'followup_done' THEN 1 ELSE 0 END) as followup_done,
        SUM(CASE WHEN followup_satisfied = 1 THEN 1 ELSE 0 END) as satisfied,
        SUM(CASE WHEN return_count > 0 THEN 1 ELSE 0 END) as returned,
        SUM(CASE WHEN status = 'service_done' THEN 1 ELSE 0 END) as pending_followup
      FROM service_order so
      LEFT JOIN elderly e ON so.elderly_id = e.id
      WHERE so.order_type = ?
      AND date(so.created_at) BETWEEN ? AND ?
      ${townshipCond}
    `,
      )
      .get(orderType, start, end, ...townshipParams);

    result.push({
      order_type: orderType,
      total: stats.total || 0,
      done: stats.done || 0,
      followup_done: stats.followup_done || 0,
      satisfied: stats.satisfied || 0,
      returned: stats.returned || 0,
      pending_followup: stats.pending_followup || 0,
      done_rate:
        (stats.total || 0) > 0
          ? (((stats.done || 0) / (stats.total || 0)) * 100).toFixed(1) + "%"
          : "0.0%",
      satisfaction_rate:
        (stats.followup_done || 0) > 0
          ? (
              ((stats.satisfied || 0) / (stats.followup_done || 0)) *
              100
            ).toFixed(1) + "%"
          : "0.0%",
      return_rate:
        (stats.total || 0) > 0
          ? (((stats.returned || 0) / (stats.total || 0)) * 100).toFixed(1) +
            "%"
          : "0.0%",
    });
  }

  res.json({ code: 200, data: result, period: { start, end } });
});

module.exports = router;
