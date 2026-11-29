import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;

/** Read the target catalog without creating a schema or executing user SQL. */
public class CheckTargetObjects {
    private static String encoded(String text) {
        return java.util.Base64.getEncoder().encodeToString((text == null ? "" : text).getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    private static void printRows(Connection connection, String tag, String query, String schema, int columns) throws Exception {
        try (PreparedStatement statement = connection.prepareStatement(query)) {
            statement.setString(1, schema);
            statement.setQueryTimeout(10);
            try (ResultSet rows = statement.executeQuery()) {
                while (rows.next()) {
                    StringBuilder line = new StringBuilder(tag);
                    for (int index = 1; index <= columns; index++) line.append('\t').append(encoded(rows.getString(index)));
                    System.out.println(line);
                }
            }
        }
    }

    public static void main(String[] args) throws Exception {
        String url = args[0];
        boolean mysql = url.startsWith("jdbc:mysql:");
        String query = mysql
            ? "SELECT table_name FROM information_schema.tables WHERE table_schema = COALESCE(NULLIF(?, ''), DATABASE())"
            : "SELECT c.relname FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace"
                + " WHERE c.relkind IN ('r','p','v','m','f','S')"
                + " AND (n.nspname = NULLIF(?, '') OR (? = '' AND pg_catalog.pg_table_is_visible(c.oid)))";
        try (Connection connection = DriverManager.getConnection(url, args[1], args[2])) {
            if (args.length > 4 && "verify".equals(args[4])) {
                String schema = args[3];
                if (schema.isEmpty()) {
                    try (java.sql.Statement statement = connection.createStatement();
                         ResultSet rows = statement.executeQuery(mysql ? "SELECT DATABASE()" : "SELECT current_schema()")) {
                        if (!rows.next() || rows.getString(1) == null) throw new IllegalStateException("No target schema");
                        schema = rows.getString(1);
                    }
                }
                System.out.println("VERIFY");
                System.out.println("SCOPE\t" + encoded(schema));
                String relations = mysql
                    ? "SELECT table_name, CASE WHEN table_type='VIEW' THEN 'VIEW' ELSE 'TABLE' END FROM information_schema.tables WHERE table_schema=?"
                    : "SELECT c.relname, CASE c.relkind WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW'"
                        + " WHEN 'S' THEN 'SEQUENCE' WHEN 'i' THEN 'INDEX' WHEN 'I' THEN 'INDEX' WHEN 'c' THEN 'TYPE' ELSE 'TABLE' END"
                        + " FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace"
                        + " WHERE n.nspname=? AND c.relkind IN ('r','p','v','m','f','S','i','I','c')";
                printRows(connection, "OBJECT", relations, schema, 2);
                printRows(connection, "OBJECT", "SELECT routine_name,routine_type FROM information_schema.routines WHERE routine_schema=?", schema, 2);
                printRows(connection, "OBJECT", "SELECT trigger_name,'TRIGGER' FROM information_schema.triggers WHERE trigger_schema=?", schema, 2);
                if (!mysql) printRows(connection, "OBJECT",
                    "SELECT domain_name,'DOMAIN' FROM information_schema.domains WHERE domain_schema=?", schema, 2);
                printRows(connection, "COLUMN", "SELECT table_name,column_name,data_type,character_maximum_length,is_nullable,column_default"
                    + " FROM information_schema.columns WHERE table_schema=?", schema, 6);
                printRows(connection, "PRIMARY", "SELECT table_name FROM information_schema.table_constraints WHERE table_schema=? AND constraint_type='PRIMARY KEY'", schema, 1);
                String foreignKeys = mysql
                    ? "SELECT table_name,column_name,referenced_table_schema,referenced_table_name,referenced_column_name"
                        + " FROM information_schema.key_column_usage WHERE table_schema=? AND referenced_table_name IS NOT NULL"
                    : "SELECT fk.table_name,fk.column_name,pk.table_schema,pk.table_name,pk.column_name"
                        + " FROM information_schema.referential_constraints ref"
                        + " JOIN information_schema.key_column_usage fk ON fk.constraint_catalog=ref.constraint_catalog"
                        + " AND fk.constraint_schema=ref.constraint_schema AND fk.constraint_name=ref.constraint_name"
                        + " JOIN information_schema.key_column_usage pk ON pk.constraint_catalog=ref.unique_constraint_catalog"
                        + " AND pk.constraint_schema=ref.unique_constraint_schema AND pk.constraint_name=ref.unique_constraint_name"
                        + " AND pk.ordinal_position=fk.position_in_unique_constraint WHERE fk.table_schema=?";
                printRows(connection, "FOREIGN", foreignKeys, schema, 5);
                return;
            }
            if (!mysql) {
                try {
                    printRows(connection, "PERMISSION",
                        "SELECT s.name, CASE WHEN n.oid IS NULL THEN has_database_privilege(current_database(),'CREATE')"
                            + " ELSE has_schema_privilege(n.oid,'CREATE') END,"
                            + " CASE WHEN n.oid IS NULL THEN NULL ELSE has_schema_privilege(n.oid,'USAGE') END"
                            + " FROM (SELECT COALESCE(NULLIF(?,''),current_schema()) AS name) s"
                            + " LEFT JOIN pg_catalog.pg_namespace n ON n.nspname=s.name", args[3], 3);
                    printRows(connection, "OWNER",
                        "SELECT c.relname, pg_has_role(c.relowner,'USAGE'), pg_has_role(n.nspowner,'USAGE')"
                            + " FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace"
                            + " WHERE n.nspname=COALESCE(NULLIF(?,''),current_schema())"
                            + " AND c.relkind IN ('r','p','v','m','f','S','i','I')", args[3], 3);
                } catch (java.sql.SQLException ignored) {
                    // Permission metadata is optional on compatibility servers.
                }
            }
            try (PreparedStatement statement = connection.prepareStatement(query)) {
                statement.setString(1, args[3]);
                if (!mysql) statement.setString(2, args[3]);
                statement.setQueryTimeout(10);
                try (ResultSet rows = statement.executeQuery()) {
                    System.out.println("CATALOG");
                    while (rows.next()) System.out.println(encoded(rows.getString(1)));
                }
            }
        }
    }
}
