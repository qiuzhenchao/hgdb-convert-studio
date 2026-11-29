import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;

// Pass a MySQL JDBC URL and user. The connection requires verified TLS.
class MysqlSourceMatrix {
  private static void expect(Statement sql, String name, String query, List<String> expected) throws SQLException {
    var actual = new ArrayList<String>();
    try (var rows = sql.executeQuery(query)) {
      while (rows.next()) actual.add(rows.getString(1));
    }
    if (!expected.equals(actual)) throw new AssertionError(name + ": expected " + expected + ", got " + actual);
    System.out.println("PASS " + name);
  }

  public static void main(String[] args) throws SQLException {
    if (args.length != 2 || !args[0].matches("jdbc:mysql://[^?]+")) {
      throw new IllegalArgumentException("Supply a MySQL JDBC URL without query parameters and a user");
    }
    String password = System.getenv("DSH_RULE_TEST_PASSWORD");
    if (password == null || password.isEmpty()) throw new IllegalArgumentException("Set DSH_RULE_TEST_PASSWORD");
    String url = args[0] + "?sslMode=VERIFY_IDENTITY&connectTimeout=5000&socketTimeout=5000";
    DriverManager.setLoginTimeout(5);
    try (var connection = DriverManager.getConnection(url, args[1], password);
         var sql = connection.createStatement()) {
      sql.setQueryTimeout(5);
      String orderedRows = "SELECT n FROM (SELECT 3 AS n UNION ALL SELECT 1 UNION ALL SELECT 4 UNION ALL SELECT 2) q ORDER BY n";
      expect(sql, "offset and limit", orderedRows + " LIMIT 1,2", List.of("2", "3"));
      expect(sql, "zero limit", orderedRows + " LIMIT 2,0", List.of());
      expect(sql, "SQL_CALC_FOUND_ROWS limits the visible rows",
          orderedRows.replaceFirst("SELECT n", "SELECT SQL_CALC_FOUND_ROWS n") + " LIMIT 1", List.of("1"));
      expect(sql, "FOUND_ROWS returns the unpaginated count", "SELECT FOUND_ROWS()", List.of("4"));
      expect(sql, "IFNULL fallback", "SELECT IFNULL(NULL, 0)", List.of("0"));
      expect(sql, "IFNULL preserves zero", "SELECT IFNULL(0, 9)", List.of("0"));
      expect(sql, "IFNULL preserves an empty string", "SELECT IFNULL('', 'fallback')", List.of(""));
      expect(sql, "same statement date and time", """
        SELECT CASE WHEN DATE(NOW()) = CURDATE()
          AND TIME(NOW()) = CURTIME()
          AND NOW() = LOCALTIME()
          AND NOW() = LOCALTIMESTAMP() THEN 1 ELSE 0 END
        """, List.of("1"));
      for (int precision = 0, step = 1_000_000; precision <= 6; precision++, step /= 10) {
        expect(sql, "statement time precision " + precision, """
          SELECT CASE WHEN NOW(%1$d) = LOCALTIMESTAMP(%1$d)
            AND NOW(%1$d) = LOCALTIME(%1$d)
            AND TIME(NOW(%1$d)) = CURTIME(%1$d)
            AND MOD(MICROSECOND(NOW(%1$d)), %2$d) = 0 THEN 1 ELSE 0 END
          """.formatted(precision, step), List.of("1"));
      }
    }
  }
}
