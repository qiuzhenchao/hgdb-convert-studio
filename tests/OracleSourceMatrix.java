import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
// Run with the bundled Oracle JDBC driver and DSH_RULE_TEST_PASSWORD set.
class OracleSourceMatrix {
  static void expect(Statement sql, String query, String expected) throws SQLException {
    try (var rows = sql.executeQuery(query)) {
      if (!rows.next() || !expected.equals(rows.getString(1)) || rows.next()) throw new AssertionError(query);
    }
    System.out.println("PASS " + query);
  }

  static void expectBlock(Statement sql, String name, String block) throws SQLException {
    sql.execute(block);
    System.out.println("PASS " + name);
  }

  public static void main(String[] args) throws SQLException {
    String password = System.getenv("DSH_RULE_TEST_PASSWORD");
    if (password == null || password.isEmpty()) throw new IllegalArgumentException("Set DSH_RULE_TEST_PASSWORD");
    DriverManager.setLoginTimeout(5);
    try (var conn = DriverManager.getConnection("jdbc:oracle:thin:@//127.0.0.1:1521/orcl", "system", password);
         var sql = conn.createStatement()) {
      sql.setQueryTimeout(5);
      expect(sql, "SELECT NVL(NULL, 0) + NVL(7, 0) FROM dual", "7");
      expect(sql, "SELECT SYS_CONTEXT('USERENV', 'SESSION_USER') FROM dual", "SYSTEM");
      sql.execute("ALTER SESSION SET CURRENT_SCHEMA = SYS");
      expect(sql, "SELECT SYS_CONTEXT('USERENV', 'SESSION_USER') || '/' || SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA') FROM dual", "SYSTEM/SYS");
      expect(sql, "SELECT 2 FROM dual MINUS SELECT 1 FROM dual", "2");
      expect(sql, """
        SELECT COUNT(*) FROM (
          SELECT 2 AS n FROM dual UNION ALL SELECT 2 FROM dual UNION ALL SELECT NULL FROM dual
          MINUS SELECT NULL FROM dual
        )
        """, "1");
      expect(sql, "SELECT LENGTH(RAWTOHEX(SYS_GUID())) FROM dual", "32");
      expect(sql, """
        SELECT TO_CHAR(CAST(123.456 AS NUMBER(6,2)), 'FM9990D00', 'NLS_NUMERIC_CHARACTERS=''.,''')
        FROM dual
        """, "123.46");
      expect(sql, """
        SELECT TO_CHAR(CAST(TIMESTAMP '2026-01-02 03:04:05.678' AS DATE), 'YYYY-MM-DD HH24:MI:SS')
        FROM dual
        """, "2026-01-02 03:04:05");
      expect(sql, "SELECT RAWTOHEX(CAST(HEXTORAW('00FF80') AS RAW(3))) FROM dual", "00FF80");
      expect(sql, "SELECT LENGTH(CAST(UNISTR('\\4E2D') AS NVARCHAR2(1))) FROM dual", "1");
      expect(sql, "SELECT CASE WHEN CAST('' AS VARCHAR2(1)) IS NULL THEN 1 ELSE 0 END FROM dual", "1");
      expect(sql, "SELECT CASE WHEN SYSDATE IS NOT NULL AND SYSTIMESTAMP IS NOT NULL THEN 1 ELSE 0 END FROM dual", "1");
      expect(sql, "SELECT XMLELEMENT(item, '<&').getClobVal() FROM dual", "<ITEM>&lt;&amp;</ITEM>");
      expect(sql, "SELECT XMLELEMENT(\"MixedCase\", NULL).getClobVal() FROM dual", "<MixedCase></MixedCase>");
      expectBlock(sql, "empty and exhausted cursor", """
        DECLARE c SYS_REFCURSOR; n NUMBER;
        BEGIN
          OPEN c FOR SELECT 1 FROM dual WHERE 1=0;
          FETCH c INTO n;
          IF NOT c%NOTFOUND THEN RAISE_APPLICATION_ERROR(-20000, 'empty'); END IF;
          CLOSE c;
          OPEN c FOR SELECT 9 FROM dual;
          FETCH c INTO n;
          IF c%NOTFOUND OR n<>9 THEN RAISE_APPLICATION_ERROR(-20000, 'row'); END IF;
          FETCH c INTO n;
          IF NOT c%NOTFOUND THEN RAISE_APPLICATION_ERROR(-20000, 'exhausted'); END IF;
          CLOSE c;
        END;
        """);
      expectBlock(sql, "collection count, order, NULL and apostrophe", """
        DECLARE
          TYPE t IS TABLE OF VARCHAR2(20);
          empty_collection t := t();
          items t := t('x', NULL, 'a''b');
        BEGIN
          IF empty_collection.COUNT<>0 OR items.COUNT<>3 OR items(1)<>'x'
            OR items(2) IS NOT NULL OR items(3)<>'a''b' THEN
            RAISE_APPLICATION_ERROR(-20000, 'unexpected collection');
          END IF;
        END;
        """);
      expectBlock(sql, "dynamic SQL binding and INTO", """
        DECLARE n NUMBER;
        BEGIN
          EXECUTE IMMEDIATE 'SELECT :1 + :2 FROM dual' INTO n USING 2, 3;
          IF n<>5 THEN RAISE_APPLICATION_ERROR(-20000, 'unexpected binding'); END IF;
        END;
        """);
      try {
        sql.execute("BEGIN RAISE_APPLICATION_ERROR(-20001, 'failure'); END;");
        throw new AssertionError("Expected ORA-20001");
      } catch (SQLException error) {
        if (error.getErrorCode() != 20001 || !error.getMessage().contains("failure")) throw error;
        System.out.println("PASS RAISE_APPLICATION_ERROR ORA-20001");
      }
    }
  }
}

