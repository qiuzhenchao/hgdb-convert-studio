import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;

// Feed UTF-8 TSV rows: case name, base64 SQL, and zero or more base64 expected values.
class HgdbReadOnlyMatrix {
  private static String decode(String value) {
    return new String(Base64.getDecoder().decode(value), StandardCharsets.UTF_8);
  }

  public static void main(String[] args) throws Exception {
    if (args.length != 2) throw new IllegalArgumentException("Supply a JDBC URL and a user");
    String password = System.getenv("DSH_RULE_TEST_PASSWORD");
    if (password == null || password.isEmpty()) throw new IllegalArgumentException("Set DSH_RULE_TEST_PASSWORD");
    var cases = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8)).lines()
        .map(line -> line.split("\\t", -1)).toList();
    if (cases.isEmpty()) throw new IllegalArgumentException("No test cases supplied");
    for (String[] test : cases) {
      if (test.length < 2 || !decode(test[1]).startsWith("SELECT ")) {
        throw new IllegalArgumentException("Expected a SELECT test case");
      }
    }
    DriverManager.setLoginTimeout(8);
    int failures = 0;
    try (var connection = DriverManager.getConnection(args[0], args[1], password);
         var statement = connection.createStatement()) {
      connection.setReadOnly(true);
      statement.setQueryTimeout(8);
      for (String[] test : cases) {
        var expected = Arrays.stream(test).skip(2).map(HgdbReadOnlyMatrix::decode).toList();
        var actual = new ArrayList<String>();
        try (var rows = statement.executeQuery(decode(test[1]))) {
          while (rows.next()) actual.add(rows.getString(1));
          if (!expected.equals(actual)) {
            throw new AssertionError("Expected " + expected + ", received " + actual);
          }
          System.out.println("PASS " + test[0]);
        } catch (SQLException | AssertionError error) {
          failures++;
          System.out.println("FAIL " + test[0] + ": " + error.getMessage());
        }
      }
    }
    if (failures != 0) System.exit(1);
  }
}
