import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.Base64;
import java.util.UUID;

// TSV fields: name, base64 setup SQL, base64 assertion query, expected first-column value.
// Use only fixtures whose setup and assertions are safe to run in an isolated transaction.
class HgdbPgObjectMatrix {
  private static String decode(String value) {
    return new String(Base64.getDecoder().decode(value), StandardCharsets.UTF_8);
  }

  public static void main(String[] args) throws Exception {
    if (args.length != 3) throw new IllegalArgumentException("Supply a JDBC URL, user, and TSV file");
    String password = System.getenv("DSH_RULE_TEST_PASSWORD");
    if (password == null || password.isEmpty()) throw new IllegalArgumentException("Set DSH_RULE_TEST_PASSWORD");
    var rows = Files.readAllLines(Path.of(args[2]));
    if (rows.isEmpty()) throw new IllegalArgumentException("No object test cases supplied");
    DriverManager.setLoginTimeout(8);
    int failures = 0;
    try (var connection = DriverManager.getConnection(args[0], args[1], password);
         var statement = connection.createStatement()) {
      connection.setAutoCommit(false);
      statement.setQueryTimeout(8);
      for (String row : rows) {
        String[] fields = row.split("\\t", 4);
        if (fields.length != 4) throw new IllegalArgumentException("Invalid object test row");
        String schema = "dsh_verify_" + UUID.randomUUID().toString().replace("-", "");
        try {
          statement.execute("CREATE SCHEMA " + schema);
          statement.execute("SET LOCAL search_path TO " + schema + ", pg_catalog");
          for (String sql : decode(fields[1]).split("\\R-- DSH_NEXT_OBJECT\\R")) {
            statement.execute(sql.replace("hcs_rule_pkg", schema + "_pkg"));
          }
          try (var result = statement.executeQuery(decode(fields[2]).replace("hcs_rule_pkg", schema + "_pkg"))) {
            if (!result.next() || !fields[3].equals(result.getString(1)) || result.next()) {
              throw new AssertionError("Expected one row containing " + fields[3]);
            }
          }
          System.out.println("PASS " + fields[0]);
        } catch (SQLException | AssertionError error) {
          failures++;
          System.out.println("FAIL " + fields[0] + ": " + error.getMessage());
        } finally {
          connection.rollback();
        }
        try (var check = connection.prepareStatement("SELECT count(*) FROM pg_catalog.pg_namespace WHERE nspname IN (?, ?)")) {
          check.setString(1, schema);
          check.setString(2, schema + "_pkg");
          try (var result = check.executeQuery()) {
            if (!result.next() || result.getInt(1) != 0) throw new AssertionError("Test schema remains: " + schema);
          }
        } finally {
          connection.rollback();
        }
      }
    }
    if (failures != 0) System.exit(1);
  }
}
