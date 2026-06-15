const express = require("express");
const cors = require("cors");
const path = require("path");
const initData = require("./scripts/initData");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/", (req, res) => {
  res.json({
    name: "探访关爱服务管理系统API",
    version: "2.0.0",
    endpoints: {
      elderly: "/api/elderly",
      visitor: "/api/visitor",
      "visit-task": "/api/visit-task",
      "service-order": "/api/service-order",
      "service-provider": "/api/service-provider",
      alert: "/api/alert",
      statistics: "/api/statistics",
    },
  });
});

app.use("/api/elderly", require("./routes/elderly"));
app.use("/api/visitor", require("./routes/visitor"));
app.use("/api/visit-task", require("./routes/visitTask"));
app.use("/api/service-order", require("./routes/serviceOrder"));
app.use("/api/service-provider", require("./routes/serviceProvider"));
app.use("/api/alert", require("./routes/alert"));
app.use("/api/statistics", require("./routes/statistics"));

app.use((err, req, res, next) => {
  console.error(err.stack);
  res
    .status(500)
    .json({ code: 500, message: "服务器内部错误", error: err.message });
});

initData();

app.listen(PORT, () => {
  console.log(`探访关爱服务API服务已启动: http://localhost:${PORT}`);
});

module.exports = app;
