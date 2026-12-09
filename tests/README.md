# 本地转换与实库测试

## JavaScript 类型检查

在插件目录安装开发依赖后，运行 `npm run check:js` 检查插件入口、共享契约和 JavaScript 测试。已有本机 TypeScript 时，也可将 `TYPESCRIPT_PATH` 指向其 `lib/typescript.js`，无需联网安装。

使用 `npm run check:js -- --details` 查看文件和行号。清理历史诊断期间，可以用 `npm run check:js -- --report` 查看汇总，便于和后续检查结果比较。

离线检查如需复用本机的 Node 类型声明，可将 `TYPESCRIPT_TYPE_ROOTS` 指向包含 `node` 子目录的 `@types` 目录。

## 发布冒烟测试

将获准测试的 HGDB PG 连接设置到 `HGS_TEST_HOST`、`HGS_TEST_PORT`、`HGS_TEST_DATABASE`、`HGS_TEST_USER` 和 `DSH_RULE_TEST_PASSWORD`，然后运行 `node tests/hgdb-release-smoke.mjs`。测试使用随机 schema 验证人工修订保护、备份校验、实际 DDL、部署校验和宿主重载后的中断恢复，并在结束时核查隔离 schema 已清理。

桌面验收使用独立的 PG 测试任务和隔离 schema，按以下步骤复跑。

1. 转换测试表，将结果里的 `VARCHAR(12)` 修订为 `VARCHAR(24)`。点「转换全部」后核对修订仍在。再对单个对象点本地转换，确认预览显示长度变化，取消后仍保留修订。
2. 执行修订结果，确认部署校验通过。下载报告并核对对象和校验状态。导出、导入备份，核对完整性提示和同名建议。修改备份里的 SQL 再导入，确认创建任务前报错。
3. 在同一个隔离连接下执行由 `SELECT 1;`、`SELECT pg_sleep(20);`、`SELECT 2;` 组成的三个独立测试文件。第二条运行时退出测试实例，再重开同一任务。核对第一条已完成、第二条结果未确认、第三条未开始，并核对报告中的状态。

在插件目录执行命令。JDBC 测试从环境变量 `DSH_RULE_TEST_PASSWORD` 读取密码，连接参数由调用方提供。ERP 回环测试在远端新建随机命名的测试对象，只应对获准实测的实例运行。

| 测试 | 入口 | 验证内容 |
| --- | --- | --- |
| 本地转换回归 | `node --test --test-isolation=none tests/local-rules.test.mjs` | Oracle 和 MySQL 正则规则清单、兼容路线、边界值、注释和字符串保护 |
| Oracle 源库 | `OracleSourceMatrix.java` | 绑定参数、游标、集合、XML、数据类型及错误码 |
| MySQL 源库 | `MysqlSourceMatrix.java` | 分页、空字符串、空值和时间精度，此入口默认校验 TLS |
| Db2 源库 | `Db2SourceMatrix.java` | 在业务 schema 内建表/索引/视图/序列/触发器/过程/函数/类型/同义词，验证 `ReadDb2Objects` 重建的 DDL、comments 与依赖（`ReadDependencies`） |
| Db2 全量夹具 | `Db2FullFixture.java`、`db2full-parity.sql`、`QueryRunner.java` | 52 个对象（全部常用类型/约束/索引/序列/视图/MQT/触发器/过程/函数/类型/同义词）建库灌数；转换后在目标库执行，并用同一批查询对比两边结果 |
| Db2 Host 路由 | `db2-host-route.mjs` | 直接调用 `apply(ctx)` 注册的 `/test` / `/read-objects` / `/dependencies` 路由，验证 Host 侧 Db2 支持（需要可用的 Db2 实例） |
| HGDB 三种兼容模式 | `hgdb-read-only-cases.json` 和 `HgdbReadOnlyMatrix.java` | 原生兼容语法与已确认的差异 |
| HGDB MySQL 专用转换 | `generate-hgdb-mysql-cases.mjs` 和 `HgdbReadOnlyMatrix.java` | 顶层与嵌套 JSON 路径、排序规则替换 |
| HGDB PG 只读回归 | `generate-hgdb-pg-cases.mjs` 和 `HgdbReadOnlyMatrix.java` | 使用当前工作台规则生成查询，再检查目标返回值 |
| HGDB PG 对象回归 | `generate-hgdb-pg-object-cases.mjs` 和 `HgdbPgObjectMatrix.java` | 每项使用单独的测试 schema，测试后回滚并核查清理 |
| HGDB PG ERP 双会话 | `generate-hgdb-pg-object-cases.mjs` 和 `HgdbErpLoopbackMatrix.java` | 首次初始化、日志独立提交、计数跨调用且按会话隔离、关闭订单与同步 |

## 复跑 HGDB PG

以下 PowerShell 示例假定调用者已提供连接 URL、用户名和密码。对象矩阵验证预期成功及预期拒绝两类结果。

```powershell
$rows = node tests/generate-hgdb-pg-cases.mjs
if ($LASTEXITCODE) { throw 'Query generation failed' }
$rows | java -cp 'drivers/postgresql.jar' tests/HgdbReadOnlyMatrix.java $jdbcUrl $dbUser
if ($LASTEXITCODE) { throw 'Query verification failed' }

$matrix = Join-Path ([System.IO.Path]::GetTempPath()) ([System.IO.Path]::GetRandomFileName())
try {
    node tests/generate-hgdb-pg-object-cases.mjs | Set-Content -LiteralPath $matrix -Encoding utf8NoBOM
    if ($LASTEXITCODE) { throw 'Object generation failed' }
    java -cp 'drivers/postgresql.jar' tests/HgdbPgObjectMatrix.java $jdbcUrl $dbUser $matrix
    if ($LASTEXITCODE) { throw 'Object verification failed' }
} finally {
    if (Test-Path -LiteralPath $matrix) { Remove-Item -LiteralPath $matrix }
}
```

## 复跑 Db2 源库

```powershell
$env:DSH_DB2_PASSWORD = '<db2 密码>'
java -cp 'drivers/db2.jar;tools/classes;tests' Db2SourceMatrix 'jdbc:db2://127.0.0.1:50000/test' db2admin DB2ADMIN
if ($LASTEXITCODE) { throw 'Db2 reader verification failed' }
```

`Db2SourceMatrix` 会在给定 schema（默认用 `DB2ADMIN`）里先删后建一套固定命名的对象，并对 `ReadDb2Objects` 的 JSON 输出做断言（类型、IDENTITY 选项、PK/UK/FK/CHECK、索引、视图、序列、触发器、过程、函数、DISTINCT TYPE、SYNONYM、注释）。只应对获准实测的实例运行。

## 复跑 Db2 全量夹具

`Db2FullFixture` 在 `DB2ADMIN` 下建 52 个对象（13 表 / 8 视图 / 1 MQT / 5 序列 / 7 过程 / 6 函数 / 6 触发器 / 3 类型 / 3 同义词）并灌入种子数据，重复执行会先删后建。测试源码用 `java xxx.java` 直接启动，需要 **Java 11+**（插件运行时的 Host 工具类仍是 Java 8 字节码）：

```powershell
$env:DSH_DB2_PASSWORD = '<db2 密码>'
java -cp 'drivers/db2.jar;tests' tests/Db2FullFixture.java `
  'jdbc:db2://127.0.0.1:50000/test' db2admin
if ($LASTEXITCODE) { throw 'Db2 full fixture failed' }
```

然后在工作台「读取 → 本地转换 → 批量执行」到目标 schema（联调使用 `db2full`），或按 `docs/DB2-VERIFICATION.md` 的步骤用 `ReadDb2Objects` + `SqlBatchRunner` 跑。

两侧结果对比使用通用执行器 `QueryRunner.java`（输出 TSV，NULL 为 `\N`）：

```powershell
$cp = 'drivers/db2.jar;drivers/postgresql.jar;tests'
java -cp $cp tests/QueryRunner.java --url 'jdbc:db2://127.0.0.1:50000/test' `
  --user db2admin --password $env:DSH_DB2_PASSWORD --file tests/db2full-parity.sql
java -cp $cp tests/QueryRunner.java --url 'jdbc:postgresql://HOST:PORT/highgo' `
  --user highgo --password $env:HGS_JDBC_PASSWORD --file db2full-parity.pg.sql
```

`db2full-parity.pg.sql` 由 `node tests/build-db2-parity-pg.mjs` 生成（schema 换成目标名、去掉 `SYSIBM.SYSDUMMY1`、处理 `TABLE()` 表函数与 `FETCH FIRST`）。18 条查询覆盖 JOIN、ROLLUP、窗口、视图、MQT、标量/表函数、分页、CTE、日期运算、IN 子查询与自连接；最近一次联调两侧输出逐字节一致。

## 已复现的兼容差异

- HGDB MySQL 不能直接比较 `NOW(3)` 与 `LOCALTIMESTAMP(3)`，也不接受 `MICROSECOND(NOW(3))`。两者各自的毫秒输出通过检查，转成字符后可比较。
- HGDB MySQL 缺少 `FOUND_ROWS()`。本地转换会标为需要改写。
- HGDB PG 要求先建好 `FORCE VIEW` 的依赖对象。Oracle 同义词和带 Oracle 绑定占位符的动态 SQL 需要改写。
- PG 链路保留空字符串，Oracle 将空字符串视作 `NULL`。`BIGINT UNSIGNED` 的 MySQL 最大值超出当前目标映射范围。
- MySQL 零日期默认值会让 PG 建表失败。`ON UPDATE CURRENT_TIMESTAMP` 自动刷新行为需要补充触发器。
- PG 链路将 MySQL 前缀索引转为整列索引，全文和空间索引需另行实现。
