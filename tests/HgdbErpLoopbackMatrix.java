import java.sql.*;
import java.nio.file.*;
import java.util.UUID;
import java.util.Base64;
import java.nio.charset.StandardCharsets;
class HgdbErpLoopbackMatrix {
 static void expect(Statement s,String sql,int value) throws SQLException {
  try(var r=s.executeQuery(sql)){if(!r.next()||r.getInt(1)!=value)throw new AssertionError(sql);}
 }
 static void init(Statement s, String schema) throws SQLException {
  var c=s.getConnection();
  var name="dsh_loop_"+UUID.randomUUID().toString().replace("-","");
  c.setAutoCommit(false);
  try {
   s.execute("CREATE SERVER "+name+" FOREIGN DATA WRAPPER dblink_fdw OPTIONS (host '127.0.0.1', port '58669', dbname 'highgo', connect_timeout '3')");
   s.execute("CREATE USER MAPPING FOR CURRENT_USER SERVER "+name+" OPTIONS (user 'highgo')");
   s.execute("CALL "+schema+".open_erp_session('"+name+"')");
  } finally {
   c.rollback();
   c.setAutoCommit(true);
   expect(s,"SELECT count(*) FROM pg_foreign_server WHERE srvname='"+name+"'",0);
  }
  expect(s,"SELECT counter::integer FROM public.dblink('erp_autonomous','SELECT counter FROM pg_temp.erp_package_state') AS t(counter bigint)",0);
 }
 public static void main(String[] args) throws Exception {
  var password=System.getenv("DSH_RULE_TEST_PASSWORD");
  String schema="dsh_loopback_"+UUID.randomUUID().toString().replace("-","");
  String row = Files.readAllLines(Path.of(args[1])).stream()
      .filter(line -> line.startsWith("ERP transaction definitions\t"))
      .findFirst().orElseThrow();
  String ddl = new String(Base64.getDecoder().decode(row.split("\t", 4)[1]), StandardCharsets.UTF_8);
  String schemaDeclaration = "CREATE SCHEMA hcs_rule_pkg;\n";
  if (!ddl.startsWith(schemaDeclaration)) throw new IllegalArgumentException("Unexpected ERP test fixture");
  String sql = ddl.substring(schemaDeclaration.length()).replace("hcs_rule_pkg", schema);
  try(var c=DriverManager.getConnection(args[0],"highgo",password);var s=c.createStatement()){
   s.setQueryTimeout(8);
   s.execute("CREATE SCHEMA "+schema);
   try{
    s.execute("CREATE TABLE "+schema+".erp_sales_order_lines(line_id numeric primary key,order_id numeric,product_id numeric,quantity numeric,unit_price numeric,line_amount numeric GENERATED ALWAYS AS(quantity*unit_price) STORED)");
    s.execute("CREATE TABLE "+schema+".erp_sales_orders(order_id numeric primary key,status text,total_amount numeric)");
    s.execute("INSERT INTO "+schema+".erp_sales_orders VALUES (1,'NEW',-1),(2,'NEW',-1),(3,'NEW',-1)");
    s.execute("CREATE TABLE "+schema+".erp_sync_log(sync_id numeric PRIMARY KEY, run_at timestamp, order_count numeric DEFAULT 0, note text)");
    s.execute("CREATE TABLE "+schema+".caller_marker(n integer)");
    s.execute(sql);
    init(s,schema);
    try(var observer=DriverManager.getConnection(args[0],"highgo",password);var check=observer.createStatement()){
     check.setQueryTimeout(8);
     init(check,schema);
     c.setAutoCommit(false);
     s.execute("INSERT INTO "+schema+".caller_marker VALUES(1)");
     s.execute("CALL "+schema+".sp_erp_write_log(71,'independent')");
     expect(check,"SELECT count(*) FROM "+schema+".erp_sync_log WHERE sync_id=71 AND note='independent'",1);
     c.rollback();
     c.setAutoCommit(true);
     expect(check,"SELECT count(*) FROM "+schema+".caller_marker",0);
     expect(check,"SELECT count(*) FROM "+schema+".erp_sync_log WHERE sync_id=71",1);
     System.out.println("PASS named initialization and log independence");
     c.setAutoCommit(false);
     s.execute("CALL "+schema+".add_line(3,1,1,7)");
     c.rollback();
     c.setAutoCommit(true);
     expect(check,"SELECT count(*) FROM "+schema+".erp_sales_order_lines",0);
     s.execute("CALL "+schema+".sync_totals(2)");
     expect(check,"SELECT count(*) FROM "+schema+".erp_sales_orders WHERE order_id=1 AND total_amount=0",1);
     expect(check,"SELECT count(*) FROM "+schema+".erp_sales_orders WHERE order_id=2 AND total_amount=-1",1);
     s.execute("UPDATE "+schema+".erp_sales_orders SET total_amount=-2 WHERE order_id=1");
     s.execute("CALL "+schema+".sync_totals(2)");
     expect(check,"SELECT count(*) FROM "+schema+".erp_sales_orders WHERE order_id=1 AND total_amount=-2",1);
     check.execute("CALL "+schema+".sync_totals(1)");
     expect(check,"SELECT count(*) FROM "+schema+".erp_sales_orders WHERE order_id=1 AND total_amount=0",1);
     System.out.println("PASS package counter persists and is session isolated");
     s.execute("UPDATE "+schema+".erp_sales_orders SET status='SHIPPED' WHERE order_id=2");
     s.execute("CALL "+schema+".close_order(2)");
     expect(check,"SELECT count(*) FROM "+schema+".erp_sales_orders WHERE order_id=2 AND status='CLOSED'",1);
     expect(check,"SELECT count(*) FROM "+schema+".erp_sync_log WHERE sync_id=2 AND note='order closed'",1);
     System.out.println("PASS close order and autonomous log");
     c.setAutoCommit(false);
     s.execute("INSERT INTO "+schema+".caller_marker VALUES(1)");
     s.execute("CALL "+schema+".sp_erp_so_sync(1)");
     c.rollback();
     c.setAutoCommit(true);
     expect(check,"SELECT count(*) FROM "+schema+".caller_marker",0);
     expect(check,"SELECT count(*) FROM "+schema+".erp_sync_log WHERE sync_id=1 AND order_count=1 AND note='sync ok'",1);
     System.out.println("PASS autonomous sync and log survive caller rollback");
    }
   } finally {
    if(!c.getAutoCommit()){c.rollback();c.setAutoCommit(true);}
    s.execute("DROP SCHEMA "+schema+" CASCADE");
    expect(s,"SELECT count(*) FROM pg_catalog.pg_namespace WHERE nspname='"+schema+"'",0);
    System.out.println("PASS generated scratch schema removed");
   }
  }
 }
}
