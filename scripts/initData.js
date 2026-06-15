const db = require("../db");
const dayjs = require("dayjs");

const elderlyData = [
  {
    name: "张桂兰",
    id_card: "330102193501011234",
    gender: "女",
    age: 89,
    phone: "13800000001",
    address: "阳光小区1号楼1单元101室",
    county: "西湖区",
    township: "西溪街道",
    village: "石灰桥社区",
    category: "高龄",
    visit_frequency: "每周",
  },
  {
    name: "李建国",
    id_card: "330102194002022345",
    gender: "男",
    age: 84,
    phone: "13800000002",
    address: "幸福里小区3号楼2单元202室",
    county: "西湖区",
    township: "西溪街道",
    village: "花园亭社区",
    category: "失能",
    visit_frequency: "每周",
  },
  {
    name: "王秀英",
    id_card: "330102194503033456",
    gender: "女",
    age: 79,
    phone: "13800000003",
    address: "和平家园5号楼3单元303室",
    county: "拱墅区",
    township: "米市巷街道",
    village: "沈塘桥社区",
    category: "独居",
    visit_frequency: "半月",
  },
  {
    name: "陈德明",
    id_card: "330102195004044567",
    gender: "男",
    age: 74,
    phone: "13800000004",
    address: "康乐新村7号楼1单元401室",
    county: "拱墅区",
    township: "米市巷街道",
    village: "红石板社区",
    category: "空巢",
    visit_frequency: "每月",
  },
  {
    name: "刘美华",
    id_card: "330102193805055678",
    gender: "女",
    age: 86,
    phone: "13800000005",
    address: "金秋花园2号楼2单元502室",
    county: "上城区",
    township: "湖滨街道",
    village: "岳王路社区",
    category: "高龄",
    visit_frequency: "每周",
  },
  {
    name: "周志强",
    id_card: "330102194206066789",
    gender: "男",
    age: 82,
    phone: "13800000006",
    address: "望江家园4号楼3单元603室",
    county: "上城区",
    township: "望江街道",
    village: "近江东园社区",
    category: "失能",
    visit_frequency: "每周",
  },
  {
    name: "吴菊英",
    id_card: "330102194807077890",
    gender: "女",
    age: 76,
    phone: "13800000007",
    address: "朝晖小区6号楼1单元102室",
    county: "拱墅区",
    township: "朝晖街道",
    village: "应家桥社区",
    category: "独居",
    visit_frequency: "半月",
  },
  {
    name: "郑文华",
    id_card: "330102195208088901",
    gender: "男",
    age: 72,
    phone: "13800000008",
    address: "翠苑三区8号楼2单元301室",
    county: "西湖区",
    township: "翠苑街道",
    village: "翠苑三区社区",
    category: "空巢",
    visit_frequency: "每月",
  },
  {
    name: "孙玉珍",
    id_card: "330102193209099012",
    gender: "女",
    age: 92,
    phone: "13800000009",
    address: "古荡新村1号楼1单元201室",
    county: "西湖区",
    township: "古荡街道",
    village: "古荡东区社区",
    category: "高龄",
    visit_frequency: "每周",
  },
  {
    name: "马富贵",
    id_card: "330102194710100123",
    gender: "男",
    age: 77,
    phone: "13800000010",
    address: "北景园小区5号楼2单元402室",
    county: "下城区",
    township: "石桥街道",
    village: "景荣社区",
    category: "失能",
    visit_frequency: "每周",
  },
  {
    name: "赵丽娟",
    id_card: "330102195111111234",
    gender: "女",
    age: 73,
    phone: "13800000011",
    address: "大关小区3号楼3单元503室",
    county: "拱墅区",
    township: "大关街道",
    village: "德胜社区",
    category: "独居",
    visit_frequency: "半月",
  },
  {
    name: "钱卫国",
    id_card: "330102195412122345",
    gender: "男",
    age: 70,
    phone: "13800000012",
    address: "三墩镇新星小区9号楼1单元601室",
    county: "西湖区",
    township: "三墩镇",
    village: "新星社区",
    category: "空巢",
    visit_frequency: "每月",
  },
];

const visitorData = [
  { name: "徐小芳", phone: "13900000001", township: "西溪街道" },
  { name: "黄伟明", phone: "13900000002", township: "米市巷街道" },
  { name: "林雅琴", phone: "13900000003", township: "湖滨街道" },
  { name: "张伟东", phone: "13900000004", township: "望江街道" },
  { name: "陈美丽", phone: "13900000005", township: "朝晖街道" },
  { name: "周建国", phone: "13900000006", township: "翠苑街道" },
  { name: "吴丽华", phone: "13900000007", township: "古荡街道" },
  { name: "郑小明", phone: "13900000008", township: "石桥街道" },
  { name: "孙晓燕", phone: "13900000009", township: "大关街道" },
  { name: "钱大勇", phone: "13900000010", township: "三墩镇" },
];

function initData() {
  console.log("正在初始化数据...");

  const insertElderly = db.prepare(`
    INSERT OR IGNORE INTO elderly (name, id_card, gender, age, phone, address, county, township, village, category, visit_frequency)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const transaction1 = db.transaction(() => {
    for (const e of elderlyData) {
      insertElderly.run(
        e.name,
        e.id_card,
        e.gender,
        e.age,
        e.phone,
        e.address,
        e.county,
        e.township,
        e.village,
        e.category,
        e.visit_frequency,
      );
    }
  });
  transaction1();
  console.log(`已初始化 ${elderlyData.length} 位老人数据`);

  const insertVisitor = db.prepare(`
    INSERT OR IGNORE INTO visitor (name, phone, township)
    VALUES (?, ?, ?)
  `);

  const transaction2 = db.transaction(() => {
    for (const v of visitorData) {
      insertVisitor.run(v.name, v.phone, v.township);
    }
  });
  transaction2();
  console.log(`已初始化 ${visitorData.length} 位探访员数据`);

  const allElderly = db
    .prepare("SELECT * FROM elderly WHERE status = 'active'")
    .all();
  const allVisitors = db
    .prepare("SELECT * FROM visitor WHERE status = 'active'")
    .all();

  const visitorMap = {};
  for (const v of allVisitors) {
    if (!visitorMap[v.township]) {
      visitorMap[v.township] = [];
    }
    visitorMap[v.township].push(v);
  }

  const { generateTasksForElderly } = require("../routes/visitTask");
  let taskCount = 0;

  for (const elderly of allElderly) {
    taskCount += generateTasksForElderly(elderly.id);
  }
  console.log(`已生成 ${taskCount} 条探访任务`);

  const pendingTasks = db
    .prepare(
      "SELECT * FROM visit_task WHERE status = 'pending' ORDER BY plan_visit_date ASC",
    )
    .all();
  let assignedCount = 0;

  const assignStmt = db.prepare(`
    UPDATE visit_task SET visitor_id = ?, status = 'assigned', updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `);

  const transaction3 = db.transaction(() => {
    for (const task of pendingTasks) {
      const elder = allElderly.find((e) => e.id === task.elderly_id);
      if (elder && visitorMap[elder.township]) {
        const townVisitors = visitorMap[elder.township];
        const visitor =
          townVisitors[Math.floor(Math.random() * townVisitors.length)];
        assignStmt.run(visitor.id, task.id);
        assignedCount++;
      }
    }
  });
  transaction3();
  console.log(`已派单 ${assignedCount} 条探访任务`);

  const assignedTasks = db
    .prepare(
      `
    SELECT vt.* FROM visit_task vt
    WHERE vt.status = 'assigned'
    ORDER BY vt.plan_visit_date ASC
    LIMIT 15
  `,
    )
    .all();

  let visitedCount = 0;
  let referralCount = 0;
  let missedCount = 0;

  const visitResults = [
    "见到本人",
    "见到本人",
    "见到本人",
    "见到本人",
    "家属代见",
    "未见到",
    "邻居代见",
  ];

  const updateVisitStmt = db.prepare(`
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
  `);

  const insertOrderStmt = db.prepare(`
    INSERT INTO service_order (task_id, elderly_id, visitor_id, order_type, description, status)
    VALUES (?, ?, ?, ?, ?, 'pending')
  `);

  const transaction4 = db.transaction(() => {
    for (let i = 0; i < assignedTasks.length; i++) {
      const task = assignedTasks[i];
      const result = visitResults[i % visitResults.length];
      const planDate = dayjs(task.plan_visit_date);
      const actualDate = planDate
        .subtract(Math.floor(Math.random() * 2), "day")
        .format("YYYY-MM-DD");

      const isMissed = result === "未见到";
      const needReferral = !isMissed && Math.random() < 0.3;
      const referralTypes = ["助餐", "医疗", "家政", "心理疏导"];
      const referralType = needReferral
        ? referralTypes[Math.floor(Math.random() * referralTypes.length)]
        : null;

      const newStatus = needReferral ? "referral" : "visited";

      const situations = [
        "老人身体状况良好，生活能自理",
        "老人最近食欲不错，精神状态好",
        "老人腿脚不太方便，但日常起居没问题",
        "老人喜欢看电视，作息规律",
        "老人最近有点感冒，已服药",
        "老人需要人帮忙买东西",
        "老人希望有人陪聊",
      ];
      const situation = situations[i % situations.length];

      const difficulties = [
        "",
        "买菜不方便",
        "需要定期测量血压",
        "家里灯泡坏了需要换",
        "",
      ];
      const diff = needReferral
        ? difficulties[(i + 1) % difficulties.length] || "需要转介服务"
        : "";

      updateVisitStmt.run(
        newStatus,
        result,
        actualDate,
        situation,
        diff,
        needReferral ? 1 : 0,
        referralType,
        isMissed ? 1 : 0,
        task.id,
      );

      if (needReferral) {
        insertOrderStmt.run(
          task.id,
          task.elderly_id,
          task.visitor_id,
          referralType,
          diff || "探访发现需转介服务",
        );
        referralCount++;
      }

      visitedCount++;
      if (isMissed) missedCount++;
    }
  });
  transaction4();

  console.log(`已模拟完成 ${visitedCount} 条探访记录`);
  console.log(`其中转介服务 ${referralCount} 条，未探访到 ${missedCount} 条`);

  const pendingOrders = db
    .prepare("SELECT * FROM service_order WHERE status = 'pending'")
    .all();
  let completedOrders = 0;

  const updateOrderStmt = db.prepare(`
    UPDATE service_order SET
      status = 'done',
      handler = ?,
      handle_result = ?,
      finished_at = datetime('now', 'localtime')
    WHERE id = ?
  `);

  const handlers = ["社区服务中心", "街道卫生院", "助餐点", "家政服务公司"];
  const results = [
    "已安排每周一三五上门送餐",
    "已预约家庭医生每周上门检查",
    "已安排保洁员每周上门打扫",
    "已安排心理咨询师上门服务",
  ];

  const transaction5 = db.transaction(() => {
    for (let i = 0; i < Math.ceil(pendingOrders.length / 2); i++) {
      const order = pendingOrders[i];
      updateOrderStmt.run(
        handlers[i % handlers.length],
        results[i % results.length],
        order.id,
      );
      completedOrders++;
    }
  });
  transaction5();

  console.log(`已办结 ${completedOrders} 条服务工单`);

  const { checkOverdueTasks } = require("../routes/visitTask");
  const overdueCount = checkOverdueTasks();
  console.log(`检查超时任务：${overdueCount} 条`);

  const totalElderly = db
    .prepare("SELECT COUNT(*) as count FROM elderly")
    .get().count;
  const totalTasks = db
    .prepare("SELECT COUNT(*) as count FROM visit_task")
    .get().count;
  const totalOrders = db
    .prepare("SELECT COUNT(*) as count FROM service_order")
    .get().count;
  const totalVisitors = db
    .prepare("SELECT COUNT(*) as count FROM visitor")
    .get().count;
  const totalAlerts = db
    .prepare("SELECT COUNT(*) as count FROM alert")
    .get().count;

  console.log("\n======== 数据初始化完成 ========");
  console.log(`  老人总数: ${totalElderly}`);
  console.log(`  探访员总数: ${totalVisitors}`);
  console.log(`  探访任务总数: ${totalTasks}`);
  console.log(`  服务工单总数: ${totalOrders}`);
  console.log(`  预警记录总数: ${totalAlerts}`);
  console.log("================================\n");
}

if (require.main === module) {
  initData();
}

module.exports = initData;
