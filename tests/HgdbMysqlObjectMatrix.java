import java.sql.*;
import java.nio.file.*;
import java.util.Base64;
class HgdbMysqlObjectMatrix {
 static String decode(String s){return new String(Base64.getDecoder().decode(s), java.nio.charset.StandardCharsets.UTF_8);}
 public static void main(String[] args) throws Exception {
  if(args.length!=3) throw new IllegalArgumentException("Supply JDBC URL, user and object matrix TSV");
  int failures=0;
  try(var c=DriverManager.getConnection(args[0],args[1],System.getenv("DSH_RULE_TEST_PASSWORD"));var s=c.createStatement()){
   s.setQueryTimeout(8);
   for(String row:Files.readAllLines(Path.of(args[2]))){
    var f=row.split("\t",5);
    if(!f[0].matches("VIEW|FUNCTION|PROCEDURE|TEMPORARY TABLE")||!f[1].matches("dsh_verify_[0-9a-f]{14}"))throw new IllegalArgumentException("Unexpected fixture");
    boolean created=false;
    try{
     s.execute(decode(f[2])); created=true;
     try(var r=s.executeQuery(decode(f[3]))){
      if(!r.next()||!f[4].equals(r.getString(1)))throw new AssertionError("Unexpected result");
      System.out.println("PASS "+f[0]);
     }
    }catch(SQLException|AssertionError e){failures++;System.out.println("FAIL "+f[0]+": "+e.getMessage());}
    finally{if(created && !f[0].equals("TEMPORARY TABLE")){s.execute("DROP "+f[0]+" "+f[1]);System.out.println("CLEANED "+f[0]);}}
   }
  }
  if(failures>0)System.exit(1);
 }
}



