# HGDB Convert Studio

运行在 DeepSeek Harness（DSH）里的数据库迁移工作台：把 Oracle / MySQL / Db2 的对象读进来，转换成目标库可执行的 SQL，并在同一个界面里完成依赖分析、差异复核、批量执行和报告导出。

- **不连生产库也能干活**：粘贴或导入 SQL，本地规则先转一遍，复杂的例程再交给 AI。
- **执行前先看清楚**：源/结果逐行 diff、命中规则、风险、依赖缺失，确认后才落库。
- **落库是批量且有序的**：先按依赖倒序删、再按依赖正序建，一次 JDBC 连接跑完整批。

## 两种用法

安装后你会同时得到两个入口，按场景挑一个：

- **图形工作台**（日常迁移首选）：侧边栏 **HGDB Convert Studio** 打开整页界面，连接、读取、转换、复核、执行、报告都在这里完成，每一步都能看见。
- **对话里的智能体**：新会话的智能体选择器里多出 **HGDB Convert Studio**，它自带 `skills/oracle-to-hgdb` 规则库与探测脚本，适合「把这个目录的 SQL 全转一遍并出报告」这类批量活，或需要逐对象语义级改写时使用。产物是 `converted/` 目录加 `CONVERSION_REPORT.md`。

两边共用同一套规则与同一个智能体，先在对话里跑通、再回工作台执行也是常见路径。

## 支持的数据库

| 角色 | 类型 | 读取方式 | 转换规则 |
| --- | --- | --- | --- |
| 源库 | Oracle | Host 侧 JDBC，一条查询取对象清单 + 6 路并行抓 DDL | 本地规则 / AI |
| 源库 | MySQL | Host 侧 JDBC，`information_schema` + `SHOW CREATE` | 本地规则 / AI |
| 源库 | Db2 for LUW | Host 侧 JDBC（IBM JCC），`SYSCAT` 目录视图重建 DDL + 外键/对象依赖排序 | 本地规则 / AI |
| 源库 | SQL Server | 暂不支持直连读取 | 仅 AI 在线转换 |
| 目标库 | PostgreSQL | 官方 PostgreSQL JDBC 驱动，`jdbc:postgresql://` | 与 HGDB-V9-PostgreSQL 共用 |
| 目标库 | HGDB-V9-PostgreSQL | PostgreSQL 协议 | 标准 PG 写法 |
| 目标库 | HGDB-V9-Oracle | PostgreSQL 协议（Oracle 兼容实例） | 保留 NVL / DECODE / ROWNUM / PACKAGE |
| 目标库 | HGDB-V9-MySQL | MySQL 驱动 + MySQL 协议端口 | MySQL 方言最小改写 |

兼容模式共四种：PostgreSQL / Oracle / MySQL / SQL Server。选定目标库后，任务会自动锁定成目标库对应的模式；未选目标库时由用户在任务向导里单选。

## 能力一览

### 读取与依赖

- 按对象类型读取：表、视图、物化视图、函数、过程、包、包体、触发器、类型、序列、同义词、JOB（MySQL 另含 EVENT；Db2 为表、视图、物化视图、函数、过程、触发器、序列、类型、同义词）。
- 依赖是**两层**的：先给静态识别结果兜底（FROM / JOIN / REFERENCES / CALL / EXECUTE FUNCTION 等），再连源库读真实依赖（Oracle `ALL_DEPENDENCIES`；MySQL 外键、视图与例程体引用；Db2 `SYSCAT.TABDEP` / `ROUTINEDEP` / `TRIGDEP` / `REFERENCES`）。
- 依赖项带 DDL、可展开查看，并标注「工作台已有 / 仅源库」；「获取对象时自动读取依赖」开启后，读取完成即批量预取。

### 转换

- **本地规则**：类型映射、函数改写、DDL/约束/索引、PL-SQL 例程、MySQL 方言机械改写；命中项全部可追溯。
- **AI 在线转换**：把语义级改写交给智能体（自治事务、包级状态、复杂游标等），结果同样进入差异与执行流程。
- **标识符归一**：`"TEST"."FN_X"` 统一输出为小写无引号 `test.fn_x`，Oracle 兼容与 PG 两种形态都能执行。
- **删除语句**：开启后自动在 CREATE 前补 `DROP ... IF EXISTS`，函数/过程按参数签名生成，避免同名重载报 42725。

### 执行

- 两阶段：先批量删（依赖方 → 被依赖方），再批量建（被依赖方 → 依赖方）。
- 包体排在同名包规范之后；触发器函数先删触发器（PG）或随函数 `CASCADE`（MySQL 兼容目标）。
- 失败对象里，只有「依赖对象尚未创建」的会在建完后自动重跑一次，其余保留首轮错误。
- 执行后做部署校验（类型 / 长度 / 可空 / 默认值 / 外键），并保留执行历史与「与上次执行对比」。

### 交付

- 报告：Markdown / CSV / HTML，含概览、对象明细、规则、风险、失败详情。
- 迁移脚本：删除脚本、创建脚本、影响清单，按依赖排序并可整体导出。
- 任务备份 / 恢复：SQL 与执行历史一起打包，重名任务自动追加编号。

## 安装

**环境要求**：DSH `>= 0.2.2-rc.5`；Host 侧执行需要 **Java 8+**（不需要 JDK）。JDBC 驱动与预编译 Java 工具都已随包分发，目标机器无需另装驱动。

### 方式一：本地目录（离线可用，最稳）

```bash
git clone https://github.com/qiuzhenchao/hgdb-convert-studio.git
```

在 DSH 的 **插件** 页选择该目录（含 `package.json` 的那一层）安装；或让 agent 调用 `plugin_manager` 的 `install_bundle` 指向该目录绝对路径。刷新后：

- 侧边栏出现 **HGDB Convert Studio** 入口（整页工作台）；
- 新会话的智能体选择器里出现 **HGDB Convert Studio** 预设；
- **系统设置 → HGDB Convert Studio** 保留同一个入口。

链接安装（link）时，改动 `skills/` 下的规则文件对新会话立即生效。

### 方式二：Git 直装（锁定 commit）

```bash
dsh plugin --profile <profile> add "git+https://github.com/qiuzhenchao/hgdb-convert-studio.git#<40 位 commit SHA>"
```

`#` 后必须是完整 40 位 SHA，分支名与短 SHA 不被接受。

### 方式三：npm

```bash
dsh plugin --profile <profile> add dsh-hgdb-convert-studio@1.1.0
```

### 方式四：插件市场

在 DSH 插件市场（dsh-market）或 **插件 → 发现** 里搜索「HGDB」「Oracle 转换」；市场尚未同步时用方式一或方式二安装。

内网机器无法访问 GitHub 时，把仓库打包成 zip 传过去解压，再用方式一安装即可。

## 五分钟上手

1. **建连接**：连接管理 → 左栏加源库（Oracle / MySQL / Db2）、右栏加目标库（HGDB-V9 三种形态，最后一项是原生 PostgreSQL）→ 「测试连接」会显示真实内核版本。
2. **建任务**：任务中心 → 新建任务，填名称、来源方式、源库与目标库、目标 schema，勾选要读的对象类型。
3. **拿 SQL**：源库任务点「读取」；本地 SQL 任务直接导入文件或粘贴。
4. **转一遍**：选中文件 → 「本地转换」；复杂例程用「AI 在线转换」。
5. **复核**：右栏看「差异 / 规则 / 执行」，确认无误 → 「批量执行」→ 「下载报告」。

## 界面导览

顶部是五个标签页，会记住上次停留的位置：

- **项目总览**：趋势图、运行概览、最近转换；没有连接和文件时展示带「演示数据」标记的示例。
- **任务中心**：任务列表（状态、进度、对象类型、兼容模式），支持读取 / 编辑 / 删除 / 备份 / 恢复。
- **任务详情**：三栏工作台（下详）。
- **连接管理**：左右两栏维护源库与目标库连接，支持导入 / 导出。
- **系统设置**：外观、转换选项、数据清理、版本。

**任务详情**的三栏与页签：

- 左栏：任务选择、对象类型与状态过滤、按类型分组的 SQL 文件列表；文件右侧是转换状态与执行状态（✓ 成功 / ✕ 失败 / 🗑 已删除 / 🕐 未确认 / ≠ 有差异）。
- 中栏：「源 SQL」行号编辑器 + 「依赖对象」列表。
- 右栏：结果 / 差异 / 规则 / 执行四个页签；底部常驻 `规则 N / 风险 N / 执行状态` 芯片。
- 顶部：批量转换、批量执行、导出文件、下载报告。

## 转换细节

### 兼容模式

目标库决定模式：PostgreSQL 与 HGDB-V9-PostgreSQL 走标准 PG 写法；HGDB-V9-Oracle 保留 Oracle 语法；HGDB-V9-MySQL 走 MySQL 方言。判断依据是「实测能不能跑」，不是语法猜测。

### 对象覆盖

| 对象 | 本地规则 | 说明 |
| --- | --- | --- |
| 表 / 约束 / 索引 / 注释 | ✅ | 类型映射、自增、表选项、外键 |
| 视图 / 物化视图 | ✅ | 查询方言改写 |
| 函数 / 过程 / 匿名块 | ✅ 常见形态 | 复杂过程体转 AI |
| 包 / 包体 | ✅ Oracle 兼容目标 | 需要拆分时提示 |
| 触发器 | ✅ | 行级 / 语句级 / OF 列清单 / 事件触发器 |
| 序列 / 同义词 / 类型 / JOB / EVENT | ✅ | JOB 需改写成 pgAgent / pg_cron |
| 权限、DBMS_*、自治事务 | ⚠️ | 标风险，人工确认 |

### MySQL 源

- 目标选 HGDB-V9-MySQL：只改写实测不支持的部分，其余 MySQL 写法原样保留（反引号、`AUTO_INCREMENT`、`ENGINE`、`ENUM`、`ON DUPLICATE KEY`、`LIMIT n,m` …）。
- 目标选 PG 系：完整的 PG 化改写（标识符、类型、自增、索引/约束外置、注释）。
- 未绑定连接时，含反引号 / `ENGINE=` / `AUTO_INCREMENT` 的文件也会被识别为 MySQL 源。

### Db2 源

- **读取**：Host 侧 JDBC（`drivers/db2.jar`），从 `SYSCAT` 目录视图重建 DDL（Db2 没有 `SHOW CREATE`），表按外键依赖排序；源 schema 取连接的「默认 schema」，为空则用用户名，`db2admin` / 未知 schema 会自动回退到 `DB2ADMIN`。
- **表与约束**：全部常用类型（含 `DECFLOAT`、`GRAPHIC`、`CLOB/DBCLOB`、`BLOB`、`FOR BIT DATA`、`XML`）、`GENERATED ALWAYS/BY DEFAULT AS IDENTITY`、生成列、`IN <tablespace>`/`ORGANIZE BY`/`COMPRESS`/`DATA CAPTURE` 清理、PK/UK/FK（CASCADE/SET NULL/RESTRICT）/CHECK、注释、复合/DESC/反向扫描索引（索引名去 schema 前缀）。
- **视图与 MQT**：`CURRENT DATE/TIME/TIMESTAMP`、`FETCH FIRST n ROWS ONLY`、`SYSIBM.SYSDUMMY1`、`DAYS`、`POSSTR`、`CHAR(date, ISO)`、`CURRENT DATE + n DAYS`、`FROM TABLE(fn())` 等方言改写；MQT → `CREATE MATERIALIZED VIEW`。
- **触发器**：行级触发器 → PL/pgSQL 触发函数 + `CREATE TRIGGER`，保留 `WHEN`、`DECLARE` 变量与 `NEW./OLD.` 赋值；触发器名不带 schema。
- **SQL PL**：`IF/ELSEIF/WHILE/FOR`、`ITERATE/LEAVE`、`SIGNAL`、`IDENTITY_VAL_LOCAL`、游标 `OPEN/FETCH/CLOSE`、`MERGE`（→ `INSERT … ON CONFLICT`）、`RETURNS TABLE` 表函数；`SYNONYM` / `ALIAS` → 同名视图（简单单表视图自动可写）。
- **限制**：同义词无原生等价物（用视图替代）、语句级触发器、外部例程、`DECLARE … HANDLER` / `RESIGNAL` / `GOTO` 需 AI 或人工处理；部分版本不支持视图内递归 CTE。
- **实测**：52 个对象夹具、20 条对照查询与 7 个过程在 Db2 与 HGDB-PG 两侧结果一致，详见 `docs/DB2-VERIFICATION.md`。

## 执行细节

**两阶段**：删除阶段按依赖倒序执行，创建阶段按正序执行，因此不需要 `CASCADE` 也不会误删刚建好的对象。

**依赖排序**额外覆盖三种隐式关系：

- 包体依赖同名包规范；
- 触发器依赖它的目标表；
- 触发器函数被 `CREATE TRIGGER ... EXECUTE FUNCTION` 引用。

**触发器函数的删除**：PG 目标先 `DROP TRIGGER IF EXISTS ... ON ...` 再删函数；MySQL 兼容目标不接受 `DROP TRIGGER`，改为 `DROP FUNCTION ... CASCADE`，随后同一条脚本会重建两者。

**失败处理**：只重试「依赖对象尚未创建」的失败（等前面的对象建完再跑一次），其余保持首轮错误并给出可操作的中文提示。

**执行前确认**：本次执行包含 DROP、存在未在工作台创建的依赖、或权限无法确认时，会先弹确认框列出受影响对象。

**恢复**：批量执行会写执行日志；中断后可按日志判断哪些对象已建、哪些未开始。

## 连接与驱动

### 连接类型与默认端口

| 形态 | 默认端口 | 连接要点 |
| --- | --- | --- |
| PostgreSQL | 5432 | 用户一般为 `postgres`，库填业务库；转换规则与 HGDB-V9-PostgreSQL 完全一致 |
| HGDB-V9-PostgreSQL | 5866 | 标准 PostgreSQL 协议实例，按 HGDB 标准写法输出 |
| HGDB-V9-Oracle | 1521 | Oracle 兼容实例（`ivorysql_ora` 等），库常用 `highgo`；仍走 PostgreSQL 协议，任务默认开兼容模式 |
| HGDB-V9-MySQL | 3306 | MySQL 协议端口，库名即默认 schema；执行走 MySQL 驱动 + MySQL 语法 |
| Oracle（源） | 1521 | 读 `ALL_OBJECTS` / `ALL_DEPENDENCIES` 与 DDL |
| Db2（源） | 50000 | 读 `SYSCAT` 目录视图重建 DDL；「数据库」填库名，「默认 schema」填业务 schema（如 `DB2ADMIN`） |
| MySQL（源） | 3306 | 「数据库/服务名」填库名，「默认 schema」留空时用库名 |

连接测试会显示真实内核版本（例如 `连接成功（PostgreSQL 14.x）`）。注意 HGDB-V9-MySQL 与「MySQL 源」是两回事：前者是 HGDB 的 MySQL 协议目标，后者是真正的 MySQL 源库。

### 驱动

| 驱动 | 组件 | 用途 |
| --- | --- | --- |
| `drivers/postgresql.jar` | PostgreSQL JDBC Driver 42.5.1（官方，BSD-2-Clause） | PostgreSQL / HGDB-V9-PostgreSQL / HGDB-V9-Oracle |
| `drivers/mysql.jar` | MySQL Connector/J | MySQL 源 / HGDB-V9-MySQL |
| `drivers/oracle.jar` | Oracle JDBC Driver (ojdbc) | Oracle 源 |
| `drivers/db2.jar` | IBM Db2 JDBC Driver (JCC, db2jcc4) | Db2 源 |

驱动按插件目录相对解析，不依赖本机安装路径；HGDB-V9-Oracle 需要瀚高提供的驱动时，可放到 `drivers/hgdb-oracle.jar` 或在插件配置里指定。

密码用 **AES-GCM** 加密后存在本机 localStorage，密钥是 IndexedDB 里的不可导出 CryptoKey；密码不会上传到转换会话。

## 报告与导出

- **下载报告**：Markdown（概览、对象明细、规则、风险、失败）、CSV（对象明细，带 UTF-8 BOM）、HTML。
- **导出文件**：源 SQL、转换后 SQL（多文件打 zip，只弹一次保存框）、删除脚本、创建脚本、迁移影响清单。
- **任务备份 / 恢复**：备份文件带校验值，恢复时重名任务自动追加编号。

## 系统设置

| 卡片 | 选项 |
| --- | --- |
| 外观 | 深色 / 浅色主题；中文 / English |
| 转换选项 | 生成删除语句；级联删除（`DROP ... CASCADE`，默认关闭）；获取对象时自动读取依赖 |
| 数据 | 清理已获取的 SQL、清理已转换的结果 |
| 关于 | 插件版本 |

语言与主题保存在本机，刷新与重开都保持；未翻译的文案回退到宿主语言，不会出现空白。

## 目录结构

```
hgdb-convert-studio/
  package.json          DSH bundle 清单：补丁入口、client 注入、engines.dsh
  cordis.patch.yml      bundle 补丁：智能体预设、工作台入口、工具行、技能目录
  index.js              Host 侧：连接测试、读取对象与依赖、批量执行（HTTP 路由）
  client.js             Web 端整页工作台（预构建产物，安装时无需构建）
  contracts.js          前后端共享的响应结构定义
  locale/{zh,en}.json   插件在 DSH 中的显示名称与说明
  docs/DETAIL.md        插件详情页正文
  icon.svg              矢量图标
  assets/icon-180.png   180×180 位图图标（市场卡片用）
  drivers/              postgresql.jar / mysql.jar / oracle.jar / db2.jar
  tools/                Host 侧 Java 工具源码与预编译 classes
  skills/               oracle-to-hgdb（规则库 + 脚本 + 模板）、mysql-to-hgdb、db2-to-hgdb
  sql/                  测试数据脚本（建用户、对象、ERP 样例、事务链路）
  tests/                规则回归、路由守卫与实库矩阵测试
  contrib/              awesome-dsh-plugin 收录条目
```

## 开发与测试

```bash
# 语法与规则回归（node:test，直接跑文件比 --test 更稳）
node tests/local-rules.test.mjs
node tests/route-gate.test.mjs
node tests/route-guard.test.mjs
node tests/version-sync.test.mjs
node tests/default-ports.test.mjs
node tests/db2-source.test.mjs

# 实库联调记录（Db2 → HGDB-PG 的读取/转换/执行结果）
# docs/DB2-VERIFICATION.md

# JavaScript 语法检查（需要 typescript devDependency）
npm i && npm run check:js
```

实库矩阵测试是 Java 侧的 `tests/Hgdb*Matrix.java`，需要一个可用的目标库；`sql/` 下有配套的 Oracle 测试数据脚本，用例说明见 `tests/README.md`。

## 能力边界

- 兼容模式以「实测为准」：每条 Oracle 兼容能力都应用 `skills/oracle-to-hgdb/scripts/probe-hgdb.sql` 验证过，未验证的走标准 PG 写法。
- 转换是语义等价改写，不是字符串替换：自治事务、提交语义、空串与 NULL、ROWNUM 求值时机、包级状态都需要人工复核。
- MySQL 本地规则只做机械改写；`ON UPDATE CURRENT_TIMESTAMP`、`ENUM`/`SET`、`FULLTEXT`/`SPATIAL`、分区、例程体等会给风险提示，需要 AI 或人工处理。`BIGINT UNSIGNED` 会缩到有符号范围，需确认取值。
- SQL Server 源暂不支持直连读取与本地规则，只能走 AI 在线转换。
- Db2 源按标准 PG 写法转换：本地规则覆盖表/约束/索引/序列/视图/MQT（物化视图）/`DISTINCT TYPE`/`SYNONYM`·`ALIAS`（→ 同名视图，简单表自动可写）/行级触发器（含 `WHEN`）/SQL PL 控制流与 `MERGE`（→ `ON CONFLICT`）/标量与表函数；语句级触发器、外部例程与 `HANDLER` 等需 AI 或人工改写。`GENERATED ALWAYS AS IDENTITY` 导存量数据需 `OVERRIDING SYSTEM VALUE`；输出为标准 PostgreSQL 语法（IDENTITY 需 PostgreSQL 10+）。
- 工具不会擅自对生产库执行 DDL/DML：执行目标、schema 与删除策略都在界面上确认。

## 第三方组件

`drivers/` 下的 JDBC 驱动版权归各自厂商所有：

| 文件 | 组件 | 许可证 |
| --- | --- | --- |
| `drivers/postgresql.jar` | PostgreSQL JDBC Driver | BSD-2-Clause |
| `drivers/mysql.jar` | MySQL Connector/J | GPL-2.0 + FOSS Exception |
| `drivers/oracle.jar` | Oracle JDBC Driver (ojdbc) | Oracle Free Use Terms and Conditions |
| `drivers/db2.jar` | IBM Db2 JDBC Driver (JCC, db2jcc4) | IBM International Program License Agreement |

品牌图标：Oracle / MySQL / PostgreSQL 使用 Simple Icons（CC0）的单色图形，Db2 使用 IBM Carbon Design System 的 `ibm--db2` 图标（Apache-2.0），仅在界面上标识连接类型。

本项目的 MIT 许可证只覆盖仓库自身代码，不改变上述组件各自的许可条款。仓库随附这些驱动是为了开箱即用；如需再分发或用于商业产品，请自行确认对应驱动的授权是否允许（Oracle、MySQL 驱动的再分发限制尤其需要注意）。

## 反馈

问题、建议，或对某次转换结果有疑问，任选一种方式：

| 渠道 | 地址 | 适合 |
| --- | --- | --- |
| 邮件 | [517344244@163.com](mailto:517344244@163.com) | 转换结果不对、规则缺失、需要远程协助 |
| GitHub Issues | <https://github.com/qiuzhenchao/hgdb-convert-studio/issues> | 可复现的缺陷、功能建议 |
| GitHub 仓库 | <https://github.com/qiuzhenchao/hgdb-convert-studio> | 源码、变更记录、收录条目 |

顶栏右侧有两个图标，点一下就到：

- ✉️ **信封图标**：直接打开邮件客户端，收件人已填好
- 🐙 **GitHub 图标**：打开仓库首页，Issues 在仓库标签栏里

发邮件时附上这些信息，定位会快很多：

- 源 SQL（或出错对象的最小片段）
- 源库类型与版本、目标库类型与版本（`SELECT version()` 的输出）
- 用的是「本地转换」还是「AI 在线转换」
- 「规则」页签里的命中项和风险提示，或「执行」页签的报错

邮件与 Issues 都是公开可复现的内容更受欢迎；涉及内网结构时，把库名、主机名、账号替换成占位符即可。
## 许可证

[MIT](LICENSE) © 2026 qiuzhenchao
