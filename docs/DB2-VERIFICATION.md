# Db2 → HGDB-PG 迁移联调记录

本文记录 Db2 源支持加入工作台后的实机联调结果，便于复现与排查。连接参数按占位符给出，实际联调使用本地测试实例。

## 环境

| 角色 | 版本 / 连接 |
|---|---|
| 源库 | IBM Db2 for LUW 11.5（`jdbc:db2://127.0.0.1:50000/test`，schema `DB2ADMIN`） |
| 目标库 | HGDB-V9-PostgreSQL（PG 协议，`server 14.23`，`jdbc:postgresql://HOST:PORT/highgo`） |
| 驱动 | `drivers/db2.jar`（IBM JCC 4.26）、`drivers/postgresql.jar`（42.5.1） |
| Java | 8+（工具类按 `--release 8` 编译，`VerifyErpTransactions` 因使用 Java 11 API 单独按 11 编译） |

## 1. 读取源库对象

`ReadDb2Objects` 从 `SYSCAT` 重建 DDL（Db2 没有 `SHOW CREATE`），表按外键依赖排序：

```powershell
java -cp 'drivers/db2.jar;tools/classes' ReadDb2Objects `
  --url 'jdbc:db2://127.0.0.1:50000/test' --user db2admin --password *** `
  --schema DB2ADMIN --types TABLE,VIEW,SEQUENCE,TRIGGER,PROCEDURE,FUNCTION,TYPE,SYNONYM
```

联调对象：`CUSTOMER`、`ORDERS`、`ORDER_AUDIT`（含 IDENTITY / DECIMAL / 时间默认值 / PK / UK / FK / CHECK / 注释 / 普通索引）、`V_ORDER_SUMMARY`、`SEQ_ORDER`、`SP_ADD_ORDER`、`FN_ORDER_TOTAL`、`TRG_ORDER_AUDIT`、`MONEY`（DISTINCT TYPE）、`SYN_CUSTOMER`（SYNONYM）。

依赖读取（`ReadDependencies`）走 `SYSCAT.TABDEP` / `ROUTINEDEP` / `TRIGDEP` / `REFERENCES`：`ORDERS` 的依赖返回 `CUSTOMER`，`V_ORDER_SUMMARY` 返回 `CUSTOMER` + `ORDERS`。

Host 路由集成检查（直接调用 `apply(ctx)` 注册的处理器）：

```powershell
$env:DSH_DB2_PASSWORD='***'; $env:DSH_DB2_SCHEMA='DB2ADMIN'
node tests/db2-host-route.mjs
```

结果：连接测试 `连接成功`、读取 `CUSTOMER, ORDERS, ORDER_AUDIT`、依赖 `CUSTOMER`。

## 2. 本地转换

每条 DDL 交给 `convertLocally(..., { engine: 'db2', target: 'pg', compat: false, schema: 'db2demo' })`：

| 对象 | 转换结果 |
|---|---|
| 表 | `"DB2ADMIN"."CUSTOMER"` → `db2demo.customer`；`DECIMAL(12,2)` → `numeric(12,2)`；`GENERATED ALWAYS/BY DEFAULT AS IDENTITY (START WITH … CACHE …)` 原样保留；`CHAR(1)`、`DEFAULT CURRENT TIMESTAMP` → `DEFAULT CURRENT_TIMESTAMP`；PK/UK/FK/CHECK 保留 |
| 索引 | `CREATE INDEX db2demo.ix_orders_customer`（索引名去掉 schema 前缀，PG 不接受 `schema.index`） |
| 序列 | `CREATE SEQUENCE db2demo.seq_order AS INTEGER START WITH 5000 …` |
| 视图 | `CREATE VIEW db2demo.V_ORDER_SUMMARY …`（大写未加引号，PG 会折叠为小写，执行一致） |
| 过程 | `LANGUAGE SQL BEGIN … END` → `LANGUAGE plpgsql AS $db2$ BEGIN … END;`，`NEXT VALUE FOR` → `nextval('db2demo.seq_order')` |
| 函数 | `DECLARE` 提到 `BEGIN` 之前，`SET v = expr` → `v := expr`，`RETURNS numeric(12,2)` |
| 触发器 | 行级触发器 → `RETURNS trigger` 函数 + `CREATE TRIGGER trg_order_audit … EXECUTE FUNCTION`（触发器名去掉 schema 前缀） |
| DISTINCT TYPE | `CREATE DOMAIN db2demo.money AS numeric(12,2)` |
| SYNONYM / ALIAS | `CREATE SYNONYM s FOR t` → `CREATE OR REPLACE VIEW s AS SELECT * FROM t`（同名视图；简单单表视图自动可写，复杂视图只读） |

## 3. 在 HGDB-PG 执行与验证

`SqlBatchRunner` 按文件顺序执行（`--schema db2demo`），9 个对象文件全部成功；随后做功能验证：

```
customers | orders | audit_rows
2         | 2      | 2

total
200.00

customer_no | order_count | total_amount
C001        | 2           | 200.00
C002        | 0           | 0

last_value
5039              -- 序列 CACHE 20，两次 nextval 后落在缓存块末尾

tables: customer, order_audit, orders, v_order_summary
trigger: trg_order_audit
```

结论：

- `INSERT` 走 IDENTITY，`CALL sp_add_order` 走序列并写入订单；
- 行级触发器把插入写入 `order_audit`（2 行）；
- `fn_order_total(1)` 返回 `200.00`，视图聚合与源库语义一致；
- 转换输出是标准 PostgreSQL 语法（IDENTITY 需 PostgreSQL 10+），同一份 SQL 可直接用于 PostgreSQL 目标连接。

## 4. 已知差异与待人工项

- `SYNONYM` / `ALIAS` 改写为同名视图：简单单表视图自动可写，基表是 JOIN/聚合视图时只读，需要写入要补 `INSTEAD OF` 触发器；应用里对同义词本身的 DDL（ALTER/DROP SYNONYM）需改为直接操作基表。语句级触发器（`FOR EACH STATEMENT`）、外部例程（`EXTERNAL NAME`）、`DECLARE … HANDLER`、`RESIGNAL`、`GOTO` 仍需 AI 或人工改写。
- 触发器里的 `SELECT … FROM` 空表、`COMMIT`/`ROLLBACK` 在 PG 中不适用；本地规则会去掉提交语句并提示。
- `GENERATED ALWAYS AS IDENTITY` 导入存量数据需 `OVERRIDING SYSTEM VALUE`，或改成 `BY DEFAULT`。
- `DECFLOAT` → `NUMERIC(34)`、`GRAPHIC/VARGRAPHIC` → `CHAR/VARCHAR`、`ROWID` → `TEXT` 的语义差异需业务确认。
- Db2 目录里的对象名默认大写，转换统一为小写无引号；应用中带引号的大写 SQL 需要同步调整。
- 本实例（Db2 11.5）不接受视图里的递归 CTE、`FETCH FIRST`（视图内）和 BEFORE 触发器中写其它表；夹具已按实测能力调整，转换器仍支持这些写法（来自其它版本/手工脚本）。

## 5. 全量对象夹具（52 个对象）

`tests/Db2FullFixture.java` 在 `DB2ADMIN` 下创建一套完整对象并灌入种子数据（可按需重复执行，先删后建）：

| 类别 | 数量 | 覆盖点 |
|---|---|---|
| 表 | 13 | 全部常用类型（SMALLINT/BIGINT/DECIMAL/DECFLOAT/REAL/DOUBLE/CHAR/VARCHAR/GRAPHIC/VARGRAPHIC/CLOB/DBCLOB/BLOB/BINARY/VARBINARY/DATE/TIME/TIMESTAMP/BOOLEAN/XML/FOR BIT DATA）、IDENTITY、生成列、`COMPRESS YES`/`DATA CAPTURE CHANGES`/`IN USERSPACE1`、`CREATE TABLE LIKE`、自引用外键 |
| 约束/索引 | 全部 | PK、UK、FK（CASCADE/SET NULL/RESTRICT）、CHECK、复合索引、DESC、`ALLOW REVERSE SCANS` |
| 序列 | 5 | BIGINT/INTEGER/SMALLINT/DECIMAL、START/INCREMENT/MIN/MAX/CACHE/CYCLE/NO CACHE |
| 视图 | 8 | 多表 JOIN、`GROUP BY ROLLUP`、窗口函数、`CASE`、`CAST`、日期/字符串函数、`UNION ALL`、视图套视图、`HAVING` |
| MQT | 1 | `CREATE TABLE … AS (…) DATA INITIALLY DEFERRED REFRESH DEFERRED` → `CREATE MATERIALIZED VIEW` |
| 触发器 | 6 | BEFORE INSERT（`SET N.COL`）、AFTER UPDATE OF + `WHEN`、AFTER INSERT/DELETE、`DECLARE` 变量、`IF` |
| 过程 | 7 | `IF/ELSEIF/ELSE`、`WHILE`、`LEAVE`/`ITERATE` 标签、`FOR … DO`、`CALL`、序列 `NEXT VALUE FOR`、`MERGE` upsert、`SIGNAL` |
| 函数 | 6 | 标量函数、`DECLARE`+`SET`+`RETURN`、`CASE`、`RETURNS TABLE` 表函数、日期 `+ 7 DAYS` |
| 类型 | 3 | `DISTINCT TYPE` → `CREATE DOMAIN` |
| 别名/同义词 | 3 | 改写为同名视图（`D2_ALIAS_ORDER`、`D2_SYN_CUSTOMER`、`SYN_CUSTOMER`） |

读取结果：52 个对象（13 表 / 8 视图 / 1 MQT / 5 序列 / 7 过程 / 6 函数 / 6 触发器 / 3 类型 / 3 同义词）；本地转换产出 **52 个可执行文件**（3 个同义词/别名改写为同名视图，不再跳过）。

在 HGDB-PG 上执行：

- 52/52 个对象文件全部成功（`SqlBatchRunner`，schema `db2full`，含 3 个 DOMAIN、13 张表、8 个视图 + 3 个同义词视图、1 个物化视图、5 个序列、6 个触发器、19 个例程）。
- 种子数据 36 条 INSERT 全部成功；触发器在两侧产生一致结果（订单合计随明细累加、商品改价写审计）。
- **查询一致性**：`tests/db2full-parity.sql`（18 条查询，覆盖 JOIN、聚合、ROLLUP、窗口、视图、MQT、标量/表函数、`FETCH FIRST`、CTE、日期运算、IN 子查询、自连接）在 Db2 与 HGDB-PG 上输出**逐字节一致**。
- **过程一致性**：7 个过程（新增客户/订单、改状态、循环求和、循环计数、两次 upsert）在两侧执行后，客户、订单、审计明细完全一致（例如循环求和 `25`、计数 `4`、订单 `5000`、客户 `500`/`999`）。

复跑：

```powershell
$env:DSH_DB2_PASSWORD = '<db2 密码>'
java -cp 'drivers/db2.jar;tests' tests/Db2FullFixture.java 'jdbc:db2://127.0.0.1:50000/test' db2admin
# 读取 → 本地转换 → SqlBatchRunner 执行（工作台 GUI 亦可）→ 用 QueryRunner 跑两边查询对比
java -cp 'drivers/db2.jar;drivers/postgresql.jar;tests' tests/QueryRunner.java `
  --url 'jdbc:db2://127.0.0.1:50000/test' --user db2admin --password *** --file tests/db2full-parity.sql
```

> 目标库对象按约定保留在 `db2full` schema，不自动清理；源库夹具同样保留在 `DB2ADMIN`。

## 6. 常见问题：读取到 0 个对象

现象：任务详情里「读取」很快结束，提示「已读取 0 个对象 · 清单 0.4s · DDL 0.0s」。

原因：Db2 的 schema 是对象命名空间，而任务里的 schema 字段是**目标库 schema**（例如 `db2full`、`test`）。旧逻辑把任务 schema 当作源 schema 去查 `SYSCAT`，自然查不到；另外 Db2 目录里未加引号的对象名是大写，传小写 `db2admin` 也会查不到。

现在的处理：

- 读取对象时，Db2 源 schema 取**连接上的「默认 schema」**，为空则用连接用户名（`db2admin` → `DB2ADMIN`），不再使用任务的 schema；依赖读取同理。
- 读取器兜底：给定 schema 查不到对象时，先按大写重试，再退回**当前用户的同名 schema**，并在日志里打印 `INFO:` 说明实际使用的 schema。
- 建议在连接管理的 Db2 连接里把「默认 schema」明确填成业务 schema（例如 `DB2ADMIN`），多 schema 场景更可控。

排查顺序：连接测试是否成功 → 连接默认 schema 是否正确 → 该用户对目标 schema 是否有 `SELECT` 权限（`SYSCAT` 只读也会受权限限制）。

## 7. 执行前预检里的 `varchar` / `numeric` / `SYSDUMMY1`

这三类条目是**静态依赖扫描的误报**，不是真实缺失：

- `CREATE DOMAIN … AS varchar(4)` / `AS numeric(12,2)`：扫描器把 `AS` 后面的**数据类型**当成了被引用对象。已移除 `CREATE DOMAIN … AS <ident>` 规则，并把常用 SQL 类型加入依赖停用词。
- `SYSIBM.SYSDUMMY1`：Db2 的伪表，只出现在源 SQL 里（转换后的视图已去掉 `FROM SYSIBM.SYSDUMMY1`）。已把 `sysdummy1` 加入停用词，`ReadDependencies` 也会过滤 `SYSIBM/SYSCAT/SYSSTAT/…` 等系统 schema。
- “部分对象的删除、修改或运行时权限需在目标库核对”是**依赖列表非空时的通用提示**，依赖清空后就不再出现；它不是权限检测结果。

真实依赖（例如 `D2_V_ORDER_DETAIL` → `D2_CUSTOMER`/`D2_ORDER`/`D2_REGION`）仍会保留，这些对象都在同一批迁移里创建。若更新后仍看到 `SYSDUMMY1`，那是旧版缓存的依赖结果：依赖缓存键已升到 `deps.v7`，刷新页面/重启 DSH 后会自然失效；也可以点「获取依赖」强制刷新该对象的缓存。