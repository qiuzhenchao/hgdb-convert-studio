import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 从 IBM Db2 for LUW 源库读取对象清单与 DDL，输出一个 JSON 数组（name/type/ddl）。
 * 只读：仅查询 SYSCAT 目录视图，不修改任何对象。
 *
 * Db2 没有 SHOW CREATE / DBMS_METADATA，DDL 由目录视图重建（等价于 db2look 的核心部分）：
 *   SYSCAT.TABLES / COLUMNS / INDEXES / INDEXCOLUSE / TABCONST / KEYCOLUSE
 *   SYSCAT.REFERENCES / CHECKS / COLCHECKS / VIEWS / SEQUENCES / TRIGGERS
 *   SYSCAT.ROUTINES / ROUTINEPARMS / DATATYPES / ATTRIBUTES
 *
 * 用法：
 *   java -cp db2.jar ReadDb2Objects --url jdbc:db2://host:50000/test \
 *        --user u --password p [--schema DB2ADMIN] [--types TABLE,VIEW,...] [--limit 200]
 */
public class ReadDb2Objects {

    private static final String DEFAULT_TYPES =
        "TABLE,VIEW,MATERIALIZED VIEW,FUNCTION,PROCEDURE,TRIGGER,SEQUENCE,TYPE,SYNONYM";

    private static final Set<String> SYSTEM_SCHEMAS = new HashSet<String>(java.util.Arrays.asList(
        "syscat", "sysibm", "sysstat", "sysfun", "sysproc", "sysibmadm", "syspublic",
        "nullid", "sqlj", "sysibmon", "sysibm", "syscat", "sysdba", "syshadoop"));

    public static void main(String[] argv) throws Exception {
        String url = null, user = null, pass = System.getenv("HGS_JDBC_PASSWORD"), schema = null, types = DEFAULT_TYPES;
        int limit = 200, offset = -1;
        for (int i = 0; i < argv.length; i++) {
            String key = argv[i];
            if ("--url".equals(key)) url = argv[++i];
            else if ("--user".equals(key)) user = argv[++i];
            else if ("--password".equals(key)) pass = argv[++i];
            else if ("--schema".equals(key)) schema = argv[++i];
            else if ("--types".equals(key)) types = argv[++i];
            else if ("--limit".equals(key)) limit = Integer.parseInt(argv[++i]);
            else if ("--offset".equals(key)) offset = Math.max(0, Integer.parseInt(argv[++i]));
            else throw new IllegalArgumentException("未知参数: " + key);
        }
        if (url == null || user == null) {
            System.err.println("需要 --url 与 --user");
            System.exit(2);
        }

        String targetSchema = schema == null || schema.trim().isEmpty() ? null : schema.trim();
        if (targetSchema == null) {
            System.err.println("Db2 读取需要 --schema（Db2 的 schema 是对象命名空间，例如 DB2ADMIN）");
            System.exit(2);
        }
        if (SYSTEM_SCHEMAS.contains(targetSchema.toLowerCase(Locale.ROOT))) {
            System.err.println("schema '" + targetSchema + "' 属于 Db2 系统 schema，读取会返回系统对象；请改用业务 schema");
            System.exit(3);
        }

        Set<String> typeSet = new LinkedHashSet<String>();
        for (String item : types.split(",")) {
            String value = item.trim().toUpperCase(Locale.ROOT);
            if (!value.isEmpty()) typeSet.add(value);
        }
        if (typeSet.isEmpty()) typeSet.add("TABLE");

        Class.forName("com.ibm.db2.jcc.DB2Driver");

        try (Connection connection = DriverManager.getConnection(url, user, pass)) {
            long phaseStarted = System.nanoTime();
            List<String[]> objects = collectObjects(connection, targetSchema, typeSet, offset < 0 ? Integer.MAX_VALUE : limit);
            String effectiveSchema = targetSchema;
            // Db2 未加引号的对象名在目录里是大写；用户填 db2admin / DB2Admin 时按大写再试一次。
            if (objects.isEmpty() && !targetSchema.equals(targetSchema.toUpperCase(Locale.ROOT))) {
                String upper = targetSchema.toUpperCase(Locale.ROOT);
                List<String[]> retried = collectObjects(connection, upper, typeSet, offset < 0 ? Integer.MAX_VALUE : limit);
                if (!retried.isEmpty()) {
                    System.err.println("INFO: schema '" + targetSchema + "' 下没有对象，已按 Db2 习惯使用 '" + upper + "'");
                    objects = retried;
                    effectiveSchema = upper;
                }
            }
            // 仍为空时退回当前用户同名 schema（Db2 的默认 schema 通常就是用户名），
            // 兼容连接里误填目标库 schema 的情况。
            if (objects.isEmpty()) {
                String userSchema = user.toUpperCase(Locale.ROOT);
                if (!userSchema.equals(effectiveSchema.toUpperCase(Locale.ROOT))) {
                    List<String[]> retried = collectObjects(connection, userSchema, typeSet, offset < 0 ? Integer.MAX_VALUE : limit);
                    if (!retried.isEmpty()) {
                        System.err.println("INFO: schema '" + effectiveSchema + "' 下没有对象，已改用当前用户 schema '" + userSchema + "'");
                        objects = retried;
                        effectiveSchema = userSchema;
                    }
                }
            }
            System.err.println("TIMING catalog " + (System.nanoTime() - phaseStarted) / 1000000);
            if (offset >= 0) {
                int from = Math.min(offset, objects.size());
                int to = Math.min(offset + limit, objects.size());
                System.err.println("PAGE " + (to < objects.size() ? to : -1) + " " + (to - from) + " "
                    + ReadObjects.catalogFingerprint(objects));
                objects.subList(to, objects.size()).clear();
                objects.subList(0, from).clear();
            }
            phaseStarted = System.nanoTime();
            int total = objects.size();
            System.err.println("PROGRESS 0/" + total);
            List<String> ddls = new ArrayList<String>(total);
            int done = 0;
            for (String[] object : objects) {
                String ddl = null;
                try {
                    ddl = buildDdl(connection, effectiveSchema, object[1], object[0]);
                } catch (SQLException error) {
                    System.err.println("WARN: " + object[1] + " " + object[0] + " 读取失败: " + error.getMessage());
                }
                ddls.add(ddl);
                done++;
                System.err.println("PROGRESS " + done + "/" + total);
            }
            System.err.println("TIMING ddl " + (System.nanoTime() - phaseStarted) / 1000000);

            StringBuilder out = new StringBuilder("[");
            boolean first = true;
            boolean any = false;
            for (int index = 0; index < objects.size(); index++) {
                String ddl = ddls.get(index);
                if (ddl == null || ddl.trim().isEmpty()) continue;
                any = true;
                if (!first) out.append(',');
                first = false;
                out.append("{\"name\":").append(quote(objects.get(index)[0]))
                   .append(",\"type\":").append(quote(objects.get(index)[1]))
                   .append(",\"ddl\":").append(quote(ddl.trim())).append('}');
            }
            out.append(']');
            if (!any && !objects.isEmpty()) {
                System.err.println("所有对象的 DDL 均读取失败（共 " + objects.size() + " 个）");
                System.exit(4);
            }
            System.out.println(out.toString());
        }
    }

    /* ------------------------------------------------------------------ 对象清单 */

    private static List<String[]> collectObjects(Connection connection, String schema, Set<String> types, int limit)
            throws SQLException {
        List<String[]> objects = new ArrayList<String[]>();
        if (types.contains("TABLE")) {
            List<String[]> tables = new ArrayList<String[]>();
            try (PreparedStatement ps = connection.prepareStatement(
                    "SELECT TABNAME FROM SYSCAT.TABLES WHERE TABSCHEMA = ? AND TYPE = 'T' AND STATUS = 'N'"
                        + " ORDER BY TABNAME")) {
                ps.setString(1, schema);
                try (ResultSet rows = ps.executeQuery()) {
                    while (rows.next()) tables.add(new String[] { rows.getString(1), "TABLE" });
                }
            }
            objects.addAll(orderTablesByDependencies(connection, schema, tables));
        }
        if (types.contains("VIEW")) {
            // 排除 MQT（TYPE='S' 同时出现在 SYSCAT.VIEWS）和表达式索引生成的内部视图（<索引名>_V）
            collect(connection, objects, "VIEW", schema,
                "SELECT v.VIEWNAME FROM SYSCAT.VIEWS v"
                    + " WHERE v.VIEWSCHEMA = ? AND v.VIEWNAME NOT LIKE 'SYS%'"
                    + " AND NOT EXISTS (SELECT 1 FROM SYSCAT.TABLES t"
                    + "   WHERE t.TABSCHEMA = v.VIEWSCHEMA AND t.TABNAME = v.VIEWNAME AND t.TYPE = 'S')"
                    + " AND NOT EXISTS (SELECT 1 FROM SYSCAT.INDEXES i"
                    + "   WHERE i.INDSCHEMA = v.VIEWSCHEMA AND v.VIEWNAME = i.INDNAME || '_V')"
                    + " ORDER BY v.VIEWNAME");
        }
        if (types.contains("MATERIALIZED VIEW")) {
            collect(connection, objects, "MATERIALIZED VIEW", schema,
                "SELECT TABNAME FROM SYSCAT.TABLES WHERE TABSCHEMA = ? AND TYPE = 'S' ORDER BY TABNAME");
        }
        if (types.contains("SEQUENCE")) {
            collect(connection, objects, "SEQUENCE", schema,
                "SELECT SEQNAME FROM SYSCAT.SEQUENCES WHERE SEQSCHEMA = ? AND SEQTYPE = 'S' ORDER BY SEQNAME");
        }
        if (types.contains("PROCEDURE")) {
            collect(connection, objects, "PROCEDURE", schema,
                "SELECT DISTINCT ROUTINENAME FROM SYSCAT.ROUTINES WHERE ROUTINESCHEMA = ? AND ROUTINETYPE = 'P'"
                    + " AND ORIGIN <> 'S' ORDER BY ROUTINENAME");
        }
        if (types.contains("FUNCTION")) {
            collect(connection, objects, "FUNCTION", schema,
                "SELECT DISTINCT ROUTINENAME FROM SYSCAT.ROUTINES WHERE ROUTINESCHEMA = ? AND ROUTINETYPE = 'F'"
                    + " AND ORIGIN <> 'S' ORDER BY ROUTINENAME");
        }
        if (types.contains("TRIGGER")) {
            collect(connection, objects, "TRIGGER", schema,
                "SELECT TRIGNAME FROM SYSCAT.TRIGGERS WHERE TRIGSCHEMA = ? ORDER BY TRIGNAME");
        }
        if (types.contains("TYPE")) {
            collect(connection, objects, "TYPE", schema,
                "SELECT TYPENAME FROM SYSCAT.DATATYPES WHERE TYPESCHEMA = ? ORDER BY TYPENAME");
        }
        if (types.contains("SYNONYM")) {
            collect(connection, objects, "SYNONYM", schema,
                "SELECT TABNAME FROM SYSCAT.TABLES WHERE TABSCHEMA = ? AND TYPE = 'A' ORDER BY TABNAME");
        }
        if (objects.size() > limit) objects.subList(limit, objects.size()).clear();
        return objects;
    }

    private static void collect(Connection connection, List<String[]> objects, String type, String schema, String sql)
            throws SQLException {
        if (objects.size() >= 100000) return;
        try (PreparedStatement ps = connection.prepareStatement(sql)) {
            ps.setString(1, schema);
            try (ResultSet rows = ps.executeQuery()) {
                while (rows.next()) objects.add(new String[] { rows.getString(1), type });
            }
        }
    }

    /** 外键依赖排序：被引用的表先出现，建表顺序即不会撞外键。 */
    private static List<String[]> orderTablesByDependencies(Connection connection, String schema, List<String[]> tables)
            throws SQLException {
        if (tables.size() < 2) return tables;
        Map<String, Set<String>> references = new LinkedHashMap<String, Set<String>>();
        for (String[] table : tables) references.put(table[0], new LinkedHashSet<String>());
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT TABNAME, REFTABNAME FROM SYSCAT.REFERENCES WHERE TABSCHEMA = ? AND REFTABSCHEMA = ?")) {
            ps.setString(1, schema);
            ps.setString(2, schema);
            try (ResultSet rows = ps.executeQuery()) {
                while (rows.next()) {
                    String table = rows.getString(1);
                    String referenced = rows.getString(2);
                    if (table == null || referenced == null || table.equals(referenced)) continue;
                    if (references.containsKey(table) && references.containsKey(referenced)) {
                        references.get(table).add(referenced);
                    }
                }
            }
        } catch (SQLException error) {
            System.err.println("WARN: 无法读取外键依赖，按名称顺序输出表: " + error.getMessage());
            return tables;
        }
        List<String[]> ordered = new ArrayList<String[]>();
        Set<String> done = new HashSet<String>();
        List<String[]> remaining = new ArrayList<String[]>(tables);
        while (!remaining.isEmpty()) {
            List<String[]> deferred = new ArrayList<String[]>();
            boolean progressed = false;
            for (String[] table : remaining) {
                boolean ready = true;
                for (String dependency : references.get(table[0])) {
                    if (!done.contains(dependency)) { ready = false; break; }
                }
                if (ready) {
                    ordered.add(table);
                    done.add(table[0]);
                    progressed = true;
                } else {
                    deferred.add(table);
                }
            }
            if (!progressed) {
                System.err.println("WARN: 检测到循环外键依赖，以下表保持名称顺序输出，需人工调整执行顺序: " + deferred.size() + " 个");
                ordered.addAll(deferred);
                break;
            }
            remaining = deferred;
        }
        return ordered;
    }

    /* ------------------------------------------------------------------ DDL 重建 */

    /** 单个对象的重建 DDL（依赖行按需展开也用它）。 */
    static String buildDdl(Connection connection, String schema, String type, String name) throws SQLException {
        switch (type) {
            case "TABLE": return tableDdl(connection, schema, name);
            case "VIEW": return viewDdl(connection, schema, name, false);
            case "MATERIALIZED VIEW": return viewDdl(connection, schema, name, true);
            case "SEQUENCE": return sequenceDdl(connection, schema, name);
            case "TRIGGER": return triggerDdl(connection, schema, name);
            case "PROCEDURE":
            case "FUNCTION": return routineDdl(connection, schema, name, type);
            case "TYPE": return typeDdl(connection, schema, name);
            case "SYNONYM": return synonymDdl(connection, schema, name);
            default: return null;
        }
    }

    private static String tableDdl(Connection connection, String schema, String name) throws SQLException {
        StringBuilder ddl = new StringBuilder();
        ddl.append("CREATE TABLE ").append(qualified(schema, name)).append(" (");
        boolean first = true;
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT c.COLNAME, c.TYPENAME, c.TYPESCHEMA, c.LENGTH, c.SCALE, c.NULLS, c.DEFAULT, c.REMARKS,"
                    + " c.IDENTITY, c.GENERATED, c.CODEPAGE, c.TEXT,"
                    + " i.START AS IDENTITYSTART, i.INCREMENT AS IDENTITYINCREMENT,"
                    + " i.MINVALUE AS IDENTITYMINVALUE, i.MAXVALUE AS IDENTITYMAXVALUE,"
                    + " i.CYCLE AS IDENTITYCYCLE, i.CACHE AS IDENTITYCACHE"
                    + " FROM SYSCAT.COLUMNS c"
                    + " LEFT JOIN SYSCAT.COLIDENTATTRIBUTES i"
                    + "   ON i.TABSCHEMA = c.TABSCHEMA AND i.TABNAME = c.TABNAME AND i.COLNAME = c.COLNAME"
                    + " WHERE c.TABSCHEMA = ? AND c.TABNAME = ? AND c.HIDDEN <> 'S' ORDER BY c.COLNO")) {
            ps.setString(1, schema);
            ps.setString(2, name);
            try (ResultSet rows = ps.executeQuery()) {
                while (rows.next()) {
                    if (!first) ddl.append(',');
                    first = false;
                    ddl.append("\n  ").append(columnDefinition(rows));
                }
            }
        }
        for (String constraint : tableConstraints(connection, schema, name)) {
            if (!first) ddl.append(',');
            first = false;
            ddl.append("\n  ").append(constraint);
        }
        ddl.append("\n)");
        String tablespace = tablespaceOf(connection, schema, name);
        if (tablespace != null) ddl.append(" IN ").append(tablespace);
        ddl.append(';');
        appendTableComments(connection, schema, name, ddl);
        appendIndexes(connection, schema, name, ddl);
        return ddl.toString();
    }

    private static String columnDefinition(ResultSet rows) throws SQLException {
        String column = rows.getString("COLNAME");
        String typeName = rows.getString("TYPENAME") == null ? null : rows.getString("TYPENAME").trim();
        String typeSchema = rows.getString("TYPESCHEMA") == null ? null : rows.getString("TYPESCHEMA").trim();
        int length = rows.getInt("LENGTH");
        int scale = rows.getInt("SCALE");
        boolean nullable = "Y".equalsIgnoreCase(rows.getString("NULLS"));
        String defaultValue = rows.getString("DEFAULT");
        boolean identity = "Y".equalsIgnoreCase(rows.getString("IDENTITY"));
        String generated = rows.getString("GENERATED");
        int codePage = rows.getInt("CODEPAGE");

        StringBuilder out = new StringBuilder();
        out.append(quoteIdent(column)).append(' ');
        String lower = typeName == null ? "" : typeName.toLowerCase(Locale.ROOT);
        switch (lower) {
            case "character":
            case "char":
                out.append("CHAR(").append(length).append(')');
                break;
            case "graphic":
                out.append("GRAPHIC(").append(length).append(')');
                break;
            case "varchar":
                out.append("VARCHAR(").append(length).append(')');
                break;
            case "vargraphic":
                out.append("VARGRAPHIC(").append(length).append(')');
                break;
            case "long varchar":
                out.append("LONG VARCHAR");
                break;
            case "decimal":
            case "numeric":
                out.append("DECIMAL(").append(length).append(',').append(scale).append(')');
                break;
            case "float":
            case "double":
            case "double precision":
            case "real":
                out.append("DOUBLE");
                break;
            case "timestamp":
                out.append("TIMESTAMP");
                break;
            case "rowid":
                out.append("ROWID");
                break;
            default:
                out.append(typeName == null ? "VARCHAR(255)" : typeName.toUpperCase(Locale.ROOT));
                if (typeSchema != null && !typeSchema.isEmpty()
                    && !typeSchema.equalsIgnoreCase("SYSIBM") && !typeSchema.equalsIgnoreCase("SYS")) {
                    out = new StringBuilder(quoteIdent(column)).append(' ').append(qualified(typeSchema, typeName));
                }
        }
        if (codePage == 0 && (lower.contains("char") || lower.contains("graphic"))) {
            out.append(" FOR BIT DATA");
        }
        if (identity) {
            long start = rows.getLong("IDENTITYSTART");
            long increment = rows.getLong("IDENTITYINCREMENT");
            long min = rows.getLong("IDENTITYMINVALUE");
            long max = rows.getLong("IDENTITYMAXVALUE");
            out.append(" NOT NULL GENERATED ")
               .append("A".equalsIgnoreCase(generated) ? "ALWAYS" : "BY DEFAULT")
               .append(" AS IDENTITY");
            if (increment != 0) {
                out.append(" (START WITH ").append(start)
                   .append(" INCREMENT BY ").append(increment)
                   .append(" MINVALUE ").append(min)
                   .append(" MAXVALUE ").append(max);
                if ("Y".equalsIgnoreCase(rows.getString("IDENTITYCYCLE"))) out.append(" CYCLE");
                out.append(" CACHE ").append(rows.getInt("IDENTITYCACHE"));
                out.append(')');
            }
        } else if (!nullable) {
            out.append(" NOT NULL");
        }
        if (!identity && defaultValue != null && !defaultValue.trim().isEmpty()) {
            out.append(" DEFAULT ").append(defaultValue.trim());
        }
        String generatedText = rows.getString("TEXT");
        if (!identity && "A".equalsIgnoreCase(generated) && generatedText != null && !generatedText.trim().isEmpty()) {
            String expression = generatedText.trim().replaceFirst("(?i)^AS\\s+", "");
            // COLUMNS.TEXT 通常自带外层括号，避免重复包裹
            out.append(" GENERATED ALWAYS AS ").append(expression.startsWith("(") ? expression : "(" + expression + ")");
        }
        return out.toString();
    }

    private static List<String> tableConstraints(Connection connection, String schema, String name) throws SQLException {
        List<String> constraints = new ArrayList<String>();
        // 主键 / 唯一约束（SYSCAT.TABCONST 的 P / U）
        Map<String, String> types = new LinkedHashMap<String, String>();
        Map<String, String> columns = new LinkedHashMap<String, String>();
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT CONSTNAME, TYPE FROM SYSCAT.TABCONST WHERE TABSCHEMA = ? AND TABNAME = ? AND TYPE IN ('P','U')")) {
            ps.setString(1, schema);
            ps.setString(2, name);
            try (ResultSet rows = ps.executeQuery()) {
                while (rows.next()) types.put(rows.getString(1), rows.getString(2));
            }
        }
        if (!types.isEmpty()) {
            try (PreparedStatement ps = connection.prepareStatement(
                    "SELECT CONSTNAME, COLNAME FROM SYSCAT.KEYCOLUSE WHERE TABSCHEMA = ? AND TABNAME = ? ORDER BY CONSTNAME, COLSEQ")) {
                ps.setString(1, schema);
                ps.setString(2, name);
                try (ResultSet rows = ps.executeQuery()) {
                    while (rows.next()) {
                        String constraint = rows.getString(1);
                        String column = rows.getString(2);
                        String previous = columns.get(constraint);
                        columns.put(constraint, previous == null ? quoteIdent(column) : previous + ", " + quoteIdent(column));
                    }
                }
            }
        }
        for (Map.Entry<String, String> entry : types.entrySet()) {
            String list = columns.get(entry.getKey());
            if (list == null) continue;
            constraints.add("CONSTRAINT " + quoteIdent(entry.getKey()) + ' '
                + ("P".equals(entry.getValue()) ? "PRIMARY KEY" : "UNIQUE") + " (" + list + ")");
        }
        // 外键
        Map<String, String> references = new LinkedHashMap<String, String>();
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT CONSTNAME, REFTABSCHEMA, REFTABNAME, DELETERULE, UPDATERULE, FK_COLNAMES, PK_COLNAMES"
                    + " FROM SYSCAT.REFERENCES WHERE TABSCHEMA = ? AND TABNAME = ?")) {
            ps.setString(1, schema);
            ps.setString(2, name);
            try (ResultSet rows = ps.executeQuery()) {
                while (rows.next()) {
                    String constraint = rows.getString(1);
                    String refSchema = rows.getString(2);
                    String refTable = rows.getString(3);
                    String deleteRule = rows.getString(4);
                    String updateRule = rows.getString(5);
                    String fkColumns = rows.getString(6);
                    String pkColumns = rows.getString(7);
                    StringBuilder text = new StringBuilder("CONSTRAINT ").append(quoteIdent(constraint))
                        .append(" FOREIGN KEY (").append(columnList(fkColumns)).append(") REFERENCES ")
                        .append(qualified(refSchema, refTable)).append(" (").append(columnList(pkColumns)).append(')');
                    String delete = ruleText(deleteRule, "NO ACTION");
                    if (!"NO ACTION".equals(delete)) text.append(" ON DELETE ").append(delete);
                    String update = ruleText(updateRule, "NO ACTION");
                    if (!"NO ACTION".equals(update)) text.append(" ON UPDATE ").append(update);
                    references.put(constraint, text.toString());
                }
            }
        }
        constraints.addAll(references.values());
        // 检查约束
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT CONSTNAME, TEXT FROM SYSCAT.CHECKS WHERE TABSCHEMA = ? AND TABNAME = ?")) {
            ps.setString(1, schema);
            ps.setString(2, name);
            try (ResultSet rows = ps.executeQuery()) {
                while (rows.next()) {
                    String constraint = rows.getString(1);
                    String text = rows.getString(2);
                    if (text == null || text.trim().isEmpty()) continue;
                    constraints.add("CONSTRAINT " + quoteIdent(constraint) + " CHECK (" + text.trim() + ")");
                }
            }
        }
        return constraints;
    }

    private static void appendTableComments(Connection connection, String schema, String name, StringBuilder ddl)
            throws SQLException {
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT REMARKS FROM SYSCAT.TABLES WHERE TABSCHEMA = ? AND TABNAME = ?")) {
            ps.setString(1, schema);
            ps.setString(2, name);
            try (ResultSet rows = ps.executeQuery()) {
                if (rows.next()) {
                    String remark = rows.getString(1);
                    if (remark != null && !remark.trim().isEmpty()) {
                        ddl.append("\nCOMMENT ON TABLE ").append(qualified(schema, name))
                           .append(" IS ").append(literal(remark.trim())).append(';');
                    }
                }
            }
        }
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT COLNAME, REMARKS FROM SYSCAT.COLUMNS WHERE TABSCHEMA = ? AND TABNAME = ?"
                    + " AND REMARKS IS NOT NULL ORDER BY COLNO")) {
            ps.setString(1, schema);
            ps.setString(2, name);
            try (ResultSet rows = ps.executeQuery()) {
                while (rows.next()) {
                    String remark = rows.getString(2);
                    if (remark == null || remark.trim().isEmpty()) continue;
                    ddl.append("\nCOMMENT ON COLUMN ").append(qualified(schema, name)).append('.')
                       .append(quoteIdent(rows.getString(1))).append(" IS ").append(literal(remark.trim())).append(';');
                }
            }
        }
    }

    private static void appendIndexes(Connection connection, String schema, String name, StringBuilder ddl)
            throws SQLException {
        // 主键/唯一约束本身已经在 CREATE TABLE 里，不重复生成同名索引。
        Set<String> constraintBacked = new HashSet<String>();
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT CONSTNAME FROM SYSCAT.TABCONST WHERE TABSCHEMA = ? AND TABNAME = ? AND TYPE IN ('P','U')")) {
            ps.setString(1, schema);
            ps.setString(2, name);
            try (ResultSet rows = ps.executeQuery()) {
                while (rows.next()) constraintBacked.add(rows.getString(1));
            }
        }
        Map<String, String> indexes = new LinkedHashMap<String, String>();
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT INDNAME, UNIQUERULE FROM SYSCAT.INDEXES WHERE TABSCHEMA = ? AND TABNAME = ?"
                    + " AND UNIQUERULE IN ('D','U','C') AND INDEXTYPE = 'REG' ORDER BY INDNAME")) {
            ps.setString(1, schema);
            ps.setString(2, name);
            try (ResultSet rows = ps.executeQuery()) {
                while (rows.next()) {
                    String indexName = rows.getString(1);
                    if (constraintBacked.contains(indexName)) continue;
                    indexes.put(indexName, rows.getString(2));
                }
            }
        }
        for (Map.Entry<String, String> entry : indexes.entrySet()) {
            StringBuilder columns = new StringBuilder();
            try (PreparedStatement ps = connection.prepareStatement(
                    "SELECT COLNAME, COLORDER FROM SYSCAT.INDEXCOLUSE WHERE INDSCHEMA = ? AND INDNAME = ? ORDER BY COLSEQ")) {
                ps.setString(1, schema);
                ps.setString(2, entry.getKey());
                try (ResultSet rows = ps.executeQuery()) {
                    while (rows.next()) {
                        if (columns.length() > 0) columns.append(", ");
                        columns.append(quoteIdent(rows.getString(1)));
                        if ("D".equalsIgnoreCase(rows.getString(2))) columns.append(" DESC");
                    }
                }
            }
            if (columns.length() == 0) continue;
            ddl.append("\nCREATE ").append("U".equals(entry.getValue()) ? "UNIQUE " : "")
               .append("INDEX ").append(qualified(schema, entry.getKey())).append(" ON ")
               .append(qualified(schema, name)).append(" (").append(columns).append(");");
            try (PreparedStatement ps = connection.prepareStatement(
                    "SELECT REMARKS FROM SYSCAT.INDEXES WHERE INDSCHEMA = ? AND INDNAME = ?")) {
                ps.setString(1, schema);
                ps.setString(2, entry.getKey());
                try (ResultSet rows = ps.executeQuery()) {
                    if (rows.next()) {
                        String remark = rows.getString(1);
                        if (remark != null && !remark.trim().isEmpty()) {
                            ddl.append("\nCOMMENT ON INDEX ").append(qualified(schema, entry.getKey()))
                               .append(" IS ").append(literal(remark.trim())).append(';');
                        }
                    }
                }
            }
        }
    }

    private static String tablespaceOf(Connection connection, String schema, String name) {
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT TBSPACE FROM SYSCAT.TABLES WHERE TABSCHEMA = ? AND TABNAME = ?")) {
            ps.setString(1, schema);
            ps.setString(2, name);
            try (ResultSet rows = ps.executeQuery()) {
                if (rows.next()) {
                    String tablespace = rows.getString(1);
                    // 自动存储的表空间不必显式指定
                    return tablespace == null || tablespace.trim().isEmpty() || tablespace.trim().startsWith("USERSPACE")
                        ? null : quoteIdent(tablespace.trim());
                }
            }
        } catch (SQLException ignored) {
            // 无权限时省略表空间子句
        }
        return null;
    }

    private static String viewDdl(Connection connection, String schema, String name, boolean materialized)
            throws SQLException {
        String text;
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT TEXT FROM SYSCAT.VIEWS WHERE VIEWSCHEMA = ? AND VIEWNAME = ? ORDER BY SEQNO")) {
            ps.setString(1, schema);
            ps.setString(2, name);
            StringBuilder body = new StringBuilder();
            try (ResultSet rows = ps.executeQuery()) {
                while (rows.next()) {
                    String part = rows.getString(1);
                    if (part != null) body.append(part);
                }
            }
            text = body.toString();
        }
        if (text.isEmpty()) return null;
        String trimmedText = text.trim();
        StringBuilder ddl = new StringBuilder();
        if (trimmedText.regionMatches(true, 0, "CREATE ", 0, 7)) {
            // 新版 Db2 的 SYSCAT.VIEWS.TEXT 已经是完整 CREATE 语句
            ddl.append(trimmedText);
        } else {
            ddl.append(materialized ? "CREATE MATERIALIZED QUERY TABLE " : "CREATE VIEW ")
               .append(qualified(schema, name)).append(" AS\n").append(trimmedText);
        }
        if (!ddl.toString().trim().endsWith(";")) ddl.append(';');
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT REMARKS FROM SYSCAT.TABLES WHERE TABSCHEMA = ? AND TABNAME = ?")) {
            ps.setString(1, schema);
            ps.setString(2, name);
            try (ResultSet rows = ps.executeQuery()) {
                if (rows.next()) {
                    String remark = rows.getString(1);
                    if (remark != null && !remark.trim().isEmpty()) {
                        ddl.append("\nCOMMENT ON TABLE ").append(qualified(schema, name))
                           .append(" IS ").append(literal(remark.trim())).append(';');
                    }
                }
            }
        }
        return ddl.toString();
    }

    private static String sequenceDdl(Connection connection, String schema, String name) throws SQLException {
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT PRECISION, START, INCREMENT, MINVALUE, MAXVALUE, CYCLE, CACHE"
                    + " FROM SYSCAT.SEQUENCES WHERE SEQSCHEMA = ? AND SEQNAME = ?")) {
            ps.setString(1, schema);
            ps.setString(2, name);
            try (ResultSet rows = ps.executeQuery()) {
                if (!rows.next()) return null;
                int precision = rows.getInt(1);
                StringBuilder ddl = new StringBuilder("CREATE SEQUENCE ").append(qualified(schema, name));
                ddl.append(" AS ").append(precision <= 5 ? "SMALLINT" : precision <= 10 ? "INTEGER" : "BIGINT");
                ddl.append(" START WITH ").append(rows.getLong(2))
                   .append(" INCREMENT BY ").append(rows.getLong(3))
                   .append(" MINVALUE ").append(rows.getLong(4))
                   .append(" MAXVALUE ").append(rows.getLong(5));
                if ("Y".equalsIgnoreCase(rows.getString(6))) ddl.append(" CYCLE");
                else ddl.append(" NO CYCLE");
                ddl.append(" CACHE ").append(rows.getInt(7));
                ddl.append(';');
                return ddl.toString();
            }
        }
    }

    private static String sqlType(String db2Type, String fallback) {
        String lower = db2Type.toLowerCase(Locale.ROOT);
        if (lower.contains("smallint")) return "SMALLINT";
        if (lower.contains("bigint")) return "BIGINT";
        if (lower.contains("integer") || lower.contains("int")) return "INTEGER";
        if (lower.contains("decimal") || lower.contains("numeric")) return db2Type.toUpperCase(Locale.ROOT);
        return fallback.toUpperCase(Locale.ROOT);
    }

    private static String triggerDdl(Connection connection, String schema, String name) throws SQLException {
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT TRIGSCHEMA, TRIGNAME, TABSCHEMA, TABNAME, TRIGTIME, TRIGEVENT, GRANULARITY, TEXT"
                    + " FROM SYSCAT.TRIGGERS WHERE TRIGSCHEMA = ? AND TRIGNAME = ?")) {
            ps.setString(1, schema);
            ps.setString(2, name);
            try (ResultSet rows = ps.executeQuery()) {
                if (!rows.next()) return null;
                String timing = "B".equals(rows.getString(5)) ? "BEFORE"
                    : "I".equals(rows.getString(5)) ? "INSTEAD OF" : "AFTER";
                String event = "I".equals(rows.getString(6)) ? "INSERT"
                    : "D".equals(rows.getString(6)) ? "DELETE" : "UPDATE";
                boolean rowLevel = "R".equals(rows.getString(7));
                String body = rows.getString(8);
                if (body == null) return null;
                String trimmedBody = body.trim();
                if (trimmedBody.regionMatches(true, 0, "CREATE ", 0, 7)) {
                    return trimmedBody.endsWith(";") ? trimmedBody : trimmedBody + ';';
                }
                StringBuilder ddl = new StringBuilder("CREATE TRIGGER ")
                    .append(qualified(schema, name)).append('\n')
                    .append(timing).append(' ').append(event).append(" ON ")
                    .append(qualified(rows.getString(3), rows.getString(4))).append('\n');
                if (rowLevel) ddl.append("REFERENCING NEW AS N_ROW OLD AS O_ROW\nFOR EACH ROW\n");
                else ddl.append("FOR EACH STATEMENT\n");
                ddl.append("MODE DB2SQL\n").append(body.trim());
                if (!body.trim().endsWith(";")) ddl.append(';');
                return ddl.toString();
            }
        }
    }

    private static String routineDdl(Connection connection, String schema, String name, String objectType)
            throws SQLException {
        String routineType = "PROCEDURE".equals(objectType) ? "P" : "F";
        StringBuilder signature = new StringBuilder();
        String language = null;
        String body = null;
        String specific = null;
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT SPECIFICNAME, LANGUAGE, TEXT FROM SYSCAT.ROUTINES"
                    + " WHERE ROUTINESCHEMA = ? AND ROUTINENAME = ? AND ROUTINETYPE = ? ORDER BY SPECIFICNAME")) {
            ps.setString(1, schema);
            ps.setString(2, name);
            ps.setString(3, routineType);
            try (ResultSet rows = ps.executeQuery()) {
                if (!rows.next()) return null;
                specific = rows.getString(1);
                language = rows.getString(2);
                body = rows.getString(3);
            }
        }
        StringBuilder params = new StringBuilder();
        String returnType = null;
        if (body != null && body.trim().regionMatches(true, 0, "CREATE ", 0, 7)) {
            // 新版 Db2 的 SYSCAT.ROUTINES.TEXT 带完整 CREATE 头与过程体，直接用
            String text = body.trim();
            return text.endsWith(";") ? text : text + ';';
        }
        if (specific != null) {
            try (PreparedStatement ps = connection.prepareStatement(
                    "SELECT ROWTYPE, PARMNAME, TYPENAME, TYPESCHEMA, LENGTH, SCALE, ORDINAL"
                        + " FROM SYSCAT.ROUTINEPARMS WHERE ROUTINESCHEMA = ? AND ROUTINENAME = ?"
                        + " AND SPECIFICNAME = ? ORDER BY ORDINAL")) {
                ps.setString(1, schema);
                ps.setString(2, name);
                ps.setString(3, specific);
                try (ResultSet rows = ps.executeQuery()) {
                    while (rows.next()) {
                        if ("C".equals(rows.getString(1)) || "R".equals(rows.getString(1))) {
                            returnType = parameterType(rows);
                            continue;
                        }
                        if (params.length() > 0) params.append(", ");
                        String parmName = rows.getString(2);
                        params.append(parmName == null || parmName.trim().isEmpty() ? "" : quoteIdent(parmName.trim()) + ' ')
                              .append(parameterType(rows));
                    }
                }
            }
        }
        StringBuilder ddl = new StringBuilder("CREATE ").append(objectType).append(' ')
            .append(qualified(schema, name)).append('(').append(params).append(')');
        if ("FUNCTION".equals(objectType) && returnType != null) ddl.append(" RETURNS ").append(returnType);
        if (language != null && !language.trim().isEmpty()) {
            ddl.append(" LANGUAGE ").append("SQL".equalsIgnoreCase(language.trim()) ? "SQL" : language.trim().toUpperCase(Locale.ROOT));
        }
        ddl.append('\n');
        if (body != null && !body.trim().isEmpty()) {
            String text = body.trim();
            ddl.append(text);
            if (!text.endsWith(";")) ddl.append(';');
        } else {
            ddl.append("-- TODO: Db2 外部例程（EXTERNAL NAME）需要人工迁移\n");
        }
        return ddl.toString();
    }

    private static String parameterType(ResultSet rows) throws SQLException {
        String typeName = rows.getString(3);
        String typeSchema = rows.getString(4);
        int length = rows.getInt(5);
        int scale = rows.getInt(6);
        if (typeName == null) return "VARCHAR(255)";
        String lower = typeName.toLowerCase(Locale.ROOT);
        switch (lower) {
            case "character":
            case "char":
            case "varchar":
            case "graphic":
            case "vargraphic":
                return "VARCHAR(" + length + ")";
            case "decimal":
            case "numeric":
                return "DECIMAL(" + length + "," + scale + ")";
            case "double":
            case "real":
            case "float":
                return "DOUBLE";
            default:
                if (typeSchema != null && !typeSchema.isEmpty() && !typeSchema.equalsIgnoreCase("SYSIBM")) {
                    return qualified(typeSchema, typeName);
                }
                return typeName.toUpperCase(Locale.ROOT);
        }
    }

    private static String typeDdl(Connection connection, String schema, String name) throws SQLException {
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT METATYPE, SOURCENAME, SOURCESCHEMA, LENGTH, SCALE FROM SYSCAT.DATATYPES"
                    + " WHERE TYPESCHEMA = ? AND TYPENAME = ?")) {
            ps.setString(1, schema);
            ps.setString(2, name);
            try (ResultSet rows = ps.executeQuery()) {
                if (!rows.next()) return null;
                String meta = rows.getString(1);
                String sourceName = rows.getString(2);
                String sourceSchema = rows.getString(3);
                int length = rows.getInt(4);
                int scale = rows.getInt(5);
                if ("T".equals(meta) && sourceName != null) {
                    // METATYPE 'T'：DISTINCT TYPE，基于 SOURCENAME 的内置或用户类型
                    return "CREATE DISTINCT TYPE " + qualified(schema, name) + " AS "
                        + parameterTypeOf(sourceName, sourceSchema, length, scale) + ';';
                }
                StringBuilder ddl = new StringBuilder("CREATE TYPE ").append(qualified(schema, name)).append(" AS (");
                boolean first = true;
                try (PreparedStatement attributes = connection.prepareStatement(
                        "SELECT ATTR_NAME, ATTR_TYPENAME, ATTR_TYPESCHEMA, LENGTH, SCALE FROM SYSCAT.ATTRIBUTES"
                            + " WHERE TYPESCHEMA = ? AND TYPENAME = ? ORDER BY ORDINAL")) {
                    attributes.setString(1, schema);
                    attributes.setString(2, name);
                    try (ResultSet attrRows = attributes.executeQuery()) {
                        while (attrRows.next()) {
                            if (!first) ddl.append(',');
                            first = false;
                            ddl.append("\n  ").append(quoteIdent(attrRows.getString(1))).append(' ')
                               .append(parameterTypeOf(attrRows.getString(2), attrRows.getString(3),
                                   attrRows.getInt(4), attrRows.getInt(5)));
                        }
                    }
                }
                ddl.append("\n);");
                return ddl.toString();
            }
        }
    }

    private static String parameterTypeOf(String typeName, String typeSchema, int length, int scale) {
        if (typeName == null) return "VARCHAR(255)";
        String lower = typeName.toLowerCase(Locale.ROOT);
        if (lower.contains("varchar") || lower.contains("character") || lower.contains("graphic")) {
            return "VARCHAR(" + length + ")";
        }
        if (lower.contains("decimal") || lower.contains("numeric")) return "DECIMAL(" + length + "," + scale + ")";
        if (typeSchema != null && !typeSchema.isEmpty() && !typeSchema.equalsIgnoreCase("SYSIBM")) {
            return qualified(typeSchema, typeName);
        }
        return typeName.toUpperCase(Locale.ROOT);
    }

    private static String synonymDdl(Connection connection, String schema, String name) throws SQLException {
        try (PreparedStatement ps = connection.prepareStatement(
                "SELECT BASE_TABSCHEMA, BASE_TABNAME FROM SYSCAT.TABLES WHERE TABSCHEMA = ? AND TABNAME = ?")) {
            ps.setString(1, schema);
            ps.setString(2, name);
            try (ResultSet rows = ps.executeQuery()) {
                if (!rows.next()) return null;
                String baseSchema = rows.getString(1);
                String baseName = rows.getString(2);
                if (baseName == null) return null;
                return "CREATE SYNONYM " + qualified(schema, name) + " FOR "
                    + qualified(baseSchema == null ? schema : baseSchema, baseName) + ';';
            }
        }
    }

    /* ------------------------------------------------------------------ 工具 */

    private static String ruleText(String rule, String fallback) {
        if (rule == null || rule.trim().isEmpty()) return fallback;
        switch (rule.trim().toUpperCase(Locale.ROOT)) {
            case "C": return "CASCADE";
            case "R": return "RESTRICT";
            case "N": return "SET NULL";
            case "A": return "NO ACTION";
            default: return fallback;
        }
    }

    private static String columnList(String value) {
        if (value == null || value.trim().isEmpty()) return "";
        StringBuilder out = new StringBuilder();
        for (String item : value.split(",")) {
            if (out.length() > 0) out.append(", ");
            out.append(quoteIdent(item.trim()));
        }
        return out.toString();
    }

    private static String qualified(String schema, String name) {
        return schema == null || schema.isEmpty() ? quoteIdent(name) : quoteIdent(schema) + '.' + quoteIdent(name);
    }

    private static String quoteIdent(String value) {
        StringBuilder out = new StringBuilder("\"");
        for (int index = 0; index < value.length(); index++) {
            char ch = value.charAt(index);
            if (ch == '"') out.append("\"\"");
            else out.append(ch);
        }
        return out.append('"').toString();
    }

    private static String literal(String value) {
        return "'" + value.replace("'", "''") + "'";
    }

    static String quote(String value) {
        StringBuilder builder = new StringBuilder("\"");
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            switch (ch) {
                case '\\': builder.append("\\\\"); break;
                case '"': builder.append("\\\""); break;
                case '\n': builder.append("\\n"); break;
                case '\r': builder.append("\\r"); break;
                case '\t': builder.append("\\t"); break;
                default:
                    if (ch < 0x20) builder.append(String.format("\\u%04x", (int) ch));
                    else builder.append(ch);
            }
        }
        return builder.append('"').toString();
    }
}