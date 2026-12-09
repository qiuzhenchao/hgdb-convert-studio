import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;

/**
 * 通用 SQL 脚本执行器（输出可对比的 TSV），用于 Db2 / HGDB-PG 两侧跑同一批查询。
 *
 * 用法：
 *   java -cp "drivers/db2.jar;tools/classes" QueryRunner --url jdbc:db2://... --user u --password p --file q.sql
 * 每行输出制表符分隔字段，NULL 输出 \N；结果集之间用 -- RESULT <n> 分隔。
 */
class QueryRunner {

  public static void main(String[] argv) throws Exception {
    String url = null, user = null, pass = System.getenv("HGS_JDBC_PASSWORD"), file = null;
    for (int i = 0; i < argv.length; i++) {
      switch (argv[i]) {
        case "--url": url = argv[++i]; break;
        case "--user": user = argv[++i]; break;
        case "--password": pass = argv[++i]; break;
        case "--file": file = argv[++i]; break;
        default: throw new IllegalArgumentException("未知参数: " + argv[i]);
      }
    }
    if (url == null || user == null || file == null) {
      System.err.println("需要 --url --user --file");
      System.exit(2);
    }
    if (url.startsWith("jdbc:db2:")) Class.forName("com.ibm.db2.jcc.DB2Driver");
    else if (url.startsWith("jdbc:postgresql:")) Class.forName("org.postgresql.Driver");
    String script = Files.readString(Path.of(file), StandardCharsets.UTF_8);
    List<String> statements = split(script);
    try (Connection connection = DriverManager.getConnection(url, user, pass);
         Statement statement = connection.createStatement()) {
      int index = 0;
      for (String sql : statements) {
        index++;
        try {
          boolean hasResult = statement.execute(sql);
          int resultIndex = 0;
          while (true) {
            if (hasResult) {
              try (ResultSet rows = statement.getResultSet()) {
                resultIndex++;
                System.out.println("-- RESULT " + index + "." + resultIndex);
                print(rows);
              }
            } else if (statement.getUpdateCount() >= 0) {
              System.out.println("-- UPDATE " + statement.getUpdateCount());
            }
            hasResult = statement.getMoreResults();
            if (!hasResult && statement.getUpdateCount() < 0) break;
          }
        } catch (SQLException error) {
          System.out.println("-- ERROR " + error.getErrorCode() + " " + error.getSQLState() + " " + firstLine(error.getMessage()));
          System.exit(1);
        }
      }
    }
  }

  private static void print(ResultSet rows) throws SQLException {
    ResultSetMetaData meta = rows.getMetaData();
    int columns = meta.getColumnCount();
    while (rows.next()) {
      StringBuilder line = new StringBuilder();
      for (int column = 1; column <= columns; column++) {
        if (column > 1) line.append('\t');
        String value = rows.getString(column);
        line.append(value == null ? "\\N" : value.replace("\t", " ").replace("\n", " "));
      }
      System.out.println(line);
    }
  }

  private static String firstLine(String text) {
    if (text == null) return "";
    int index = text.indexOf('\n');
    return index < 0 ? text : text.substring(0, index);
  }

  /** 简单切分：分号在字符串、双引号、注释之外才算语句结束。 */
  private static List<String> split(String script) {
    List<String> out = new ArrayList<String>();
    StringBuilder current = new StringBuilder();
    boolean single = false, doubled = false, lineComment = false, blockComment = false;
    for (int i = 0; i < script.length(); i++) {
      char ch = script.charAt(i);
      char next = i + 1 < script.length() ? script.charAt(i + 1) : '\0';
      if (lineComment) {
        current.append(ch);
        if (ch == '\n') lineComment = false;
        continue;
      }
      if (blockComment) {
        current.append(ch);
        if (ch == '*' && next == '/') { current.append(next); i++; blockComment = false; }
        continue;
      }
      if (single) {
        current.append(ch);
        if (ch == '\'') {
          if (next == '\'') { current.append(next); i++; }
          else single = false;
        }
        continue;
      }
      if (doubled) {
        current.append(ch);
        if (ch == '"') doubled = false;
        continue;
      }
      if (ch == '-' && next == '-') { current.append("--"); i++; lineComment = true; continue; }
      if (ch == '/' && next == '*') { current.append("/*"); i++; blockComment = true; continue; }
      if (ch == '\'') { single = true; current.append(ch); continue; }
      if (ch == '"') { doubled = true; current.append(ch); continue; }
      if (ch == ';') {
        if (current.toString().trim().length() > 0) out.add(current.toString().trim());
        current.setLength(0);
        continue;
      }
      current.append(ch);
    }
    if (current.toString().trim().length() > 0) out.add(current.toString().trim());
    return out;
  }
}