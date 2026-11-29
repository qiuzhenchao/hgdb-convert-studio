import java.nio.file.*;
import java.sql.*;

class VerifyErpTransactions {
    private static final String URL = System.getenv("DSH_ERP_VERIFY_URL");
    private static final String USER = System.getenv("DSH_ERP_VERIFY_USER");
    private static final String PASSWORD = System.getenv("DSH_ERP_VERIFY_PASSWORD");

    public static void main(String[] args) throws Exception {
        String schema = "dsh_erp_verify_" + Long.toString(System.nanoTime() & Long.MAX_VALUE, 36);
        try (Connection writer = DriverManager.getConnection(URL, USER, PASSWORD)) {
            execute(writer, "CREATE SCHEMA " + schema);
            try {
                execute(writer, "SET search_path TO " + schema);
                execute(writer, "CREATE TABLE erp_sync_log (sync_id NUMBER PRIMARY KEY, run_at DATE, order_count NUMBER DEFAULT 0, note VARCHAR2(4000))");
                execute(writer, "CREATE TABLE erp_sales_orders (order_id NUMBER PRIMARY KEY, customer_id NUMBER, status VARCHAR2(20), total_amount NUMBER)");
                execute(writer, "CREATE TABLE erp_sales_order_lines (line_id NUMBER PRIMARY KEY, order_id NUMBER, product_id NUMBER, quantity NUMBER, unit_price NUMBER, line_amount NUMBER GENERATED ALWAYS AS (quantity * unit_price) STORED)");
                execute(writer, "CREATE TABLE erp_customers (customer_id NUMBER PRIMARY KEY, customer_name VARCHAR2(100), credit_limit NUMBER)");
                execute(writer, "CREATE TABLE erp_invoices (order_id NUMBER, amount NUMBER, status VARCHAR2(20))");
                execute(writer, "INSERT INTO erp_sales_orders VALUES (1, 1, 'NEW', -1), (2, 1, 'NEW', -1), (3, 1, 'NEW', -1)");
                for (String path : args) execute(writer, Files.readString(Path.of(path)));

                try (Connection observer = DriverManager.getConnection(URL, USER, PASSWORD)) {
                    execute(observer, "SET search_path TO " + schema);
                    writer.setAutoCommit(false);
                    execute(writer, "UPDATE erp_sales_orders SET status = 'CLOSED' WHERE order_id = 1");
                    execute(writer, "CALL sp_erp_write_log(1, 'independent')");
                    expect(observer, "SELECT COUNT(*) FROM erp_sync_log WHERE sync_id = 1 AND note = 'independent'", 1);
                    writer.rollback();
                    writer.setAutoCommit(true);
                    expect(observer, "SELECT COUNT(*) FROM erp_sync_log WHERE sync_id = 1", 1);
                    expect(observer, "SELECT COUNT(*) FROM erp_sales_orders WHERE order_id = 1 AND status = 'NEW'", 1);
                    System.out.println("Autonomous log survives caller rollback");

                    execute(writer, "CALL pkg_erp_so.add_line(3, 1, 1, 7)");
                    execute(writer, "CALL pkg_erp_so.sync_totals(2)");
                    expect(observer, "SELECT COUNT(*) FROM erp_sales_orders WHERE order_id = 1 AND total_amount = 0", 1);
                    expect(observer, "SELECT COUNT(*) FROM erp_sales_orders WHERE order_id = 2 AND total_amount = -1", 1);
                    execute(writer, "UPDATE erp_sales_orders SET total_amount = -2 WHERE order_id = 1");
                    execute(writer, "CALL pkg_erp_so.sync_totals(2)");
                    expect(observer, "SELECT COUNT(*) FROM erp_sales_orders WHERE order_id = 1 AND total_amount = -2", 1);
                    execute(observer, "CALL pkg_erp_so.sync_totals(1)");
                    expect(observer, "SELECT COUNT(*) FROM erp_sales_orders WHERE order_id = 1 AND total_amount = 0", 1);
                    System.out.println("Package counter persists between calls and starts fresh in another session");

                    execute(writer, "UPDATE erp_sales_orders SET status = 'SHIPPED' WHERE order_id = 2");
                    execute(writer, "CALL pkg_erp_so.close_order(2)");
                    expect(observer, "SELECT COUNT(*) FROM erp_sales_orders WHERE order_id = 2 AND status = 'CLOSED'", 1);
                    expect(observer, "SELECT COUNT(*) FROM erp_sync_log WHERE sync_id = 2 AND note = 'order closed'", 1);
                    System.out.println("Close order commits the order and the autonomous log");

                    writer.setAutoCommit(false);
                    execute(writer, "INSERT INTO erp_customers VALUES (99, 'rollback only', 0)");
                    execute(writer, "CALL sp_erp_so_sync(1)");
                    writer.rollback();
                    writer.setAutoCommit(true);
                    expect(observer, "SELECT COUNT(*) FROM erp_sync_log WHERE sync_id = 1 AND order_count = 1 AND note = 'sync ok'", 1);
                    expect(observer, "SELECT COUNT(*) FROM erp_customers WHERE customer_id = 99", 0);
                    System.out.println("Sales order sync and its log survive caller rollback");
                }
            } finally {
                if (!writer.getAutoCommit()) {
                    writer.rollback();
                    writer.setAutoCommit(true);
                }
                execute(writer, "DROP SCHEMA " + schema + " CASCADE");
            }
        }
    }

    private static void execute(Connection connection, String sql) throws SQLException {
        try (Statement statement = connection.createStatement()) {
            statement.execute(sql);
        } catch (SQLException error) {
            throw new SQLException(sql.lines().findFirst().orElse("") + ": " + error.getMessage(), error);
        }
    }

    private static void expect(Connection connection, String sql, int expected) throws SQLException {
        try (Statement statement = connection.createStatement(); ResultSet rows = statement.executeQuery(sql)) {
            if (!rows.next() || rows.getInt(1) != expected) throw new AssertionError(sql);
        }
    }
}
