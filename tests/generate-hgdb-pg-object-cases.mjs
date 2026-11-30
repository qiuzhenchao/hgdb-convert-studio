import { readFileSync } from 'node:fs'
import { loadClientConverter } from './load-client-converter.mjs'

const { __convertLocally: convert, __mysqlTypeMap: mysqlTypeMap } = loadClientConverter(true)
if (!mysqlTypeMap) throw new Error('MySQL type map unavailable')
/** @param {string} text */
const encode = text => Buffer.from(text, 'utf8').toString('base64')
const erp = readFileSync(new URL('../sql/06-erp-advanced.sql', import.meta.url), 'utf8')
/** @param {string} kind @param {string} name */
function erpObject(kind, name) {
  const pattern = new RegExp(`^CREATE OR REPLACE ${kind} ${name}\\b[\\s\\S]*?(?=^/)`, 'im')
  const result = erp.match(pattern)
  if (!result) throw new Error(`ERP fixture missing ${kind} ${name}`)
  return result[0]
}
/** @type {[string, string, string, string, string, string, string?][]} */
const cases = [
  ['oracle', 'sequence cache and bounds',
    'CREATE SEQUENCE s MINVALUE -999999999999999999999 MAXVALUE 999999999999999999999 START WITH 7 NOCACHE NOCYCLE;',
    '', "SELECT nextval('s')", '7'],
  ['oracle', 'collection domain', 'CREATE TYPE t AS TABLE OF VARCHAR2(4);',
    '', "SELECT (ARRAY['a','b']::t)::text", '{a,b}'],
  ['oracle', 'global temporary table uses session-local storage',
    'CREATE GLOBAL TEMPORARY TABLE t(n NUMBER) ON COMMIT PRESERVE ROWS;',
    'INSERT INTO t VALUES (9);',
    "SELECT n::text || '/' || (c.relpersistence = 't' AND c.relnamespace=pg_my_temp_schema())::text FROM t CROSS JOIN pg_class c WHERE c.oid='t'::regclass",
    '9/true'],
  ['oracle', 'derived table alias', 'CREATE FORCE VIEW v AS SELECT * FROM (SELECT 9 AS n FROM dual);',
    '', 'SELECT n FROM v', '9'],
  ['oracle', 'materialized view build and refresh clauses',
    `CREATE MATERIALIZED VIEW mv BUILD IMMEDIATE REFRESH COMPLETE ON DEMAND ENABLE QUERY REWRITE
      AS SELECT sum(n) AS total FROM t;`,
    'INSERT INTO t VALUES (7); REFRESH MATERIALIZED VIEW mv;',
    'SELECT total FROM mv', '9', 'CREATE TABLE t(n integer); INSERT INTO t VALUES (2);'],
  ['oracle', 'primary key with index statistics',
    'CREATE TABLE t (id NUMBER, PRIMARY KEY (id) USING INDEX COMPUTE STATISTICS);',
    'INSERT INTO t VALUES (3);', 'SELECT id FROM t', '3'],
  ['oracle', 'Oracle physical storage clauses do not affect the target table',
    `CREATE TABLE t (id NUMBER PRIMARY KEY)
    SEGMENT CREATION IMMEDIATE PCTFREE 10 PCTUSED 40 INITRANS 1 MAXTRANS 255
    STORAGE (INITIAL 65536 NEXT 1048576) NOCOMPRESS LOGGING TABLESPACE users;`,
    `INSERT INTO t VALUES (3);
    DO $verify$ BEGIN
      BEGIN INSERT INTO t VALUES (3);
        RAISE EXCEPTION 'Expected the primary key to be enforced';
      EXCEPTION WHEN unique_violation THEN NULL; END;
    END; $verify$;`,
    'SELECT id FROM t', '3'],
  ['mysql', 'identity and secondary index',
    'CREATE TABLE t (id INT AUTO_INCREMENT PRIMARY KEY, note VARCHAR(16), KEY idx_note(note));',
    "INSERT INTO t(note) VALUES ('first'),('second');", "SELECT id FROM t WHERE note='second'", '2'],
  ['mysql', 'prefix index and unsupported index kinds',
    `CREATE TABLE t (note VARCHAR(30), location POINT,
      KEY idx_prefix(note(5)), FULLTEXT KEY idx_full(note), SPATIAL KEY idx_space(location));`,
    '',
    "SELECT string_agg(indexname, ',' ORDER BY indexname) FROM pg_indexes WHERE schemaname=current_schema() AND tablename='t'",
    'idx_prefix'],
  ['mysql', 'quoted identifiers and table and column comments',
    "CREATE TABLE `order` (`group` VARCHAR(16) COMMENT 'customer''s group') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='orders table';",
    "INSERT INTO \"order\"(\"group\") VALUES ('sales');",
    `SELECT concat_ws('/',"group",obj_description('"order"'::regclass,'pg_class'),
      col_description('"order"'::regclass,1)) FROM "order"`,
    "sales/orders table/customer's group"],
  ['mysql', 'compound uniqueness and foreign key actions',
    `CREATE TABLE parent (id INT PRIMARY KEY);
    CREATE TABLE child (id INT PRIMARY KEY, parent_id INT NOT NULL, code VARCHAR(10),
      UNIQUE KEY child_uq(parent_id,code),
      CONSTRAINT child_fk FOREIGN KEY(parent_id) REFERENCES parent(id) ON DELETE CASCADE ON UPDATE CASCADE);`,
    `INSERT INTO parent VALUES (1),(2);
    INSERT INTO child VALUES (11,1,'a'),(12,2,'a');
    DO $verify$
    BEGIN
      BEGIN INSERT INTO child VALUES (13,1,'a');
        RAISE EXCEPTION 'duplicate key accepted';
      EXCEPTION WHEN unique_violation THEN NULL; END;
      BEGIN INSERT INTO child VALUES (14,99,'a');
        RAISE EXCEPTION 'missing parent accepted';
      EXCEPTION WHEN foreign_key_violation THEN NULL; END;
    END;
    $verify$;
    UPDATE parent SET id=3 WHERE id=2;
    DELETE FROM parent WHERE id=1;`,
    "SELECT concat_ws('/',id,parent_id,code) FROM child", '12/3/a'],
  ['mysql', 'ENUM and SET constraints',
    "CREATE TABLE t (stage ENUM('NEW','DONE'), tags SET('A','B'));",
    `INSERT INTO t VALUES ('NEW', ARRAY['A','B']), ('DONE', ARRAY[]::text[]);
    DO $verify$
    BEGIN
      BEGIN INSERT INTO t VALUES ('BAD', ARRAY['A']);
        RAISE EXCEPTION 'invalid enum was accepted';
      EXCEPTION WHEN check_violation THEN NULL; END;
      BEGIN INSERT INTO t VALUES ('NEW', ARRAY['C']);
        RAISE EXCEPTION 'invalid set value was accepted';
      EXCEPTION WHEN check_violation THEN NULL; END;
    END;
    $verify$;`,
    "SELECT string_agg(stage || cardinality(tags)::text, ',' ORDER BY stage) FROM t", 'DONE0,NEW2'],
  ['mysql', 'unsigned type widening and BIGINT limit',
    'CREATE TABLE t (a TINYINT UNSIGNED, b SMALLINT UNSIGNED, c MEDIUMINT UNSIGNED, d INT UNSIGNED, e BIGINT UNSIGNED);',
    `INSERT INTO t VALUES (255,65535,16777215,4294967295,9223372036854775807);
    DO $verify$
    BEGIN
      BEGIN INSERT INTO t(e) VALUES (18446744073709551615);
        RAISE EXCEPTION 'BIGINT bound unexpectedly changed';
      EXCEPTION WHEN numeric_value_out_of_range THEN NULL; END;
    END;
    $verify$;`,
    "SELECT concat_ws('/',a,b,c,d,e) FROM t", '255/65535/16777215/4294967295/9223372036854775807'],
  ['mysql', 'JSON, boolean and stored generated column',
    `CREATE TABLE t (flags JSON, enabled TINYINT(1) DEFAULT 1,
      disabled TINYINT(1) DEFAULT 0 NOT NULL,
      quoted_true TINYINT(1) DEFAULT '1', quoted_false TINYINT(1) DEFAULT '0',
      qty INT, total INT GENERATED ALWAYS AS (qty * 2) STORED);`,
    "INSERT INTO t (flags, qty) VALUES ('{\"flag\":true}', 6); UPDATE t SET qty=7;",
    "SELECT concat_ws('/', flags ->> 'flag', enabled::text, disabled::text, quoted_true::text, quoted_false::text, total) FROM t",
    'true/true/false/true/false/14'],
  ['mysql', 'numeric, temporal and binary type aliases',
    `CREATE TABLE t (
      amount DECIMAL(6,2), ratio DOUBLE, yr YEAR, day_value DATE,
      stamp DATETIME(3), duration TIME(3), fixed_data BINARY(3),
      payload LONGBLOB, notes MEDIUMTEXT, flag BIT(1) DEFAULT b'1');`,
    `INSERT INTO t(amount,ratio,yr,day_value,stamp,duration,fixed_data,payload,notes)
      VALUES (12.345,0.125,2026,'2026-11-27','2026-11-27 03:04:05.678','03:04:05.678',
      decode('00ff80','hex'),decode('ab','hex'),'note');`,
    `SELECT concat_ws('/',amount,ratio,yr,to_char(day_value,'YYYY-MM-DD'),
      to_char(stamp,'HH24:MI:SS.MS'),duration::text,encode(fixed_data,'hex'),
      encode(payload,'hex'),notes,flag::text) FROM t`,
    '12.35/0.125/2026/2026-11-27/03:04:05.678/03:04:05.678/00ff80/ab/note/true'],
  ['mysql', 'ON UPDATE requires a separate trigger',
    'CREATE TABLE t (id INT, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP);',
    "INSERT INTO t VALUES (1, TIMESTAMP '2000-01-01 00:00:00'); UPDATE t SET id=2;",
    "SELECT to_char(updated_at,'YYYY-MM-DD HH24:MI:SS') FROM t WHERE id=2", '2000-01-01 00:00:00'],
  ['oracle', 'RAW and large object mappings', 'CREATE TABLE t(a CLOB, b NCLOB, c BLOB, d RAW(3));',
    "INSERT INTO t VALUES ('hello', U&'\\4E2D', decode('00ff80','hex'), decode('ff0080','hex'));",
    "SELECT a || '/' || length(b)::text || '/' || encode(c,'hex') || '/' || encode(d,'hex') FROM t",
    'hello/1/00ff80/ff0080'],
  ['oracle', 'Oracle number, date and string storage boundaries',
    'CREATE TABLE t(n NUMBER(6,2), d DATE, v NVARCHAR2(1));',
    `INSERT INTO t VALUES (123.456, TIMESTAMP '2026-01-02 03:04:05', U&'\\4E2D'),
      (0, TIMESTAMP '2026-01-01 00:00:00', '');
    DO $verify$ BEGIN
      BEGIN INSERT INTO t(v) VALUES ('ab');
        RAISE EXCEPTION 'varchar length was not enforced';
      EXCEPTION WHEN string_data_right_truncation THEN NULL;
      END;
    END; $verify$;`,
    `SELECT concat_ws('/',n,to_char(d,'YYYY-MM-DD HH24:MI:SS'),length(v),
      (SELECT v IS NOT NULL AND length(v)=0 FROM t WHERE n=0)::text) FROM t WHERE n>0`,
    '123.46/2026-01-02 03:04:05/1/true'],
  ['oracle', 'row trigger updates inserted values',
    'CREATE TABLE t (n NUMBER);\nCREATE TRIGGER trg BEFORE INSERT ON t FOR EACH ROW BEGIN :NEW.n := :NEW.n + 1; END;',
    'INSERT INTO t VALUES (5);', 'SELECT n FROM t', '6'],
  ['oracle', 'disabled row trigger keeps inserted values',
    'CREATE TABLE t (n NUMBER);\nCREATE TRIGGER trg BEFORE INSERT ON t FOR EACH ROW BEGIN :NEW.n := :NEW.n + 1; END;\nALTER TRIGGER trg DISABLE;',
    'INSERT INTO t VALUES (5);', 'SELECT n FROM t', '5'],
  ['oracle', 'procedure OUT parameter',
    'CREATE PROCEDURE p(n OUT NOCOPY NUMBER) IS BEGIN n := 11; END;',
    '', 'CALL p(NULL)', '11'],
  ['mysql', 'MySQL function with an early return',
    'CREATE FUNCTION f(n INT) RETURNS INT RETURN n + 1;',
    '', 'SELECT f(5)', '6'],
  ['mysql', 'MySQL routine formats dates and pads numbers',
    `CREATE FUNCTION f(d DATETIME, n INT) RETURNS VARCHAR(40)
    RETURN CONCAT(DATE_FORMAT(d, '%Y-%m-%d %H:%i:%s'), '/', LPAD(n, 4, '0'), '/', RPAD(n, 4, 'x'));`,
    '', "SELECT f(timestamp '2026-01-02 03:04:05', 7)", '2026-01-02 03:04:05/0007/7xxx'],
  ['mysql', 'MySQL routine random value range',
    'CREATE FUNCTION f() RETURNS DOUBLE RETURN RAND();',
    '', 'SELECT count(*) FROM (SELECT f() AS n FROM generate_series(1, 16)) q WHERE n >= 0 AND n < 1', '16'],
  ['mysql', 'MySQL LAST_INSERT_ID after a single-row routine insert',
    `CREATE TABLE t(id INT AUTO_INCREMENT PRIMARY KEY, note VARCHAR(16));
    CREATE PROCEDURE p(IN message VARCHAR(16), OUT inserted_id INT)
    BEGIN
      INSERT INTO t(note) VALUES (message);
      SET inserted_id = LAST_INSERT_ID();
    END;`,
    "INSERT INTO t(note) VALUES ('seed');", "CALL p('second', NULL)", '2'],
  ['mysql', 'MySQL procedure OUT parameter',
    'CREATE PROCEDURE p(OUT n INT) BEGIN\nSET n = 11;\nEND;',
    '', 'CALL p(NULL)', '11'],
  ['mysql', 'MySQL DECLARE, WHILE and ELSEIF',
    `CREATE FUNCTION f(n INT) RETURNS INT
    BEGIN
      DECLARE total INT DEFAULT 0;
      WHILE n > 0 DO
        SET total = total + n;
        SET n = n - 1;
      END WHILE;
      IF total > 5 THEN RETURN total;
      ELSEIF total = 0 THEN RETURN -1;
      ELSE RETURN 0;
      END IF;
    END;`,
    '', "SELECT concat_ws('/',f(3),f(0),f(2))", '6/-1/0'],
  ['mysql', 'MySQL SIGNAL preserves SQLSTATE and literal percent',
    "CREATE PROCEDURE p() BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = '50% failed'; END;",
    `DO $verify$ BEGIN
      BEGIN CALL p();
        RAISE EXCEPTION 'expected SIGNAL';
      EXCEPTION WHEN SQLSTATE '45000' THEN
        IF SQLERRM <> '50% failed' THEN RAISE; END IF;
      END;
    END; $verify$;`,
    'SELECT 1', '1'],
  ['mysql', 'MySQL REPEAT evaluates the condition after the body',
    `CREATE FUNCTION f(n INT) RETURNS INT
    BEGIN
      DECLARE i INT DEFAULT 0;
      REPEAT
        SET i = i + 1;
      UNTIL i >= n END REPEAT;
      RETURN i;
    END;`,
    '', "SELECT concat_ws('/',f(0),f(3))", '1/3'],
  ['mysql', 'MySQL labeled loop LEAVE and ITERATE',
    `CREATE FUNCTION f() RETURNS INT
    BEGIN
      DECLARE i INT DEFAULT 0;
      DECLARE total INT DEFAULT 0;
      scan_loop: LOOP
        SET i = i + 1;
        IF i = 2 THEN ITERATE scan_loop; END IF;
        IF i > 3 THEN LEAVE scan_loop; END IF;
        SET total = total + i;
      END LOOP;
      RETURN total;
    END;`,
    '', 'SELECT f()', '4'],
  ['mysql', 'MySQL cursor exhaustion and empty result',
    `CREATE FUNCTION f(minimum INT) RETURNS INT
    BEGIN
      DECLARE done INT DEFAULT 0;
      DECLARE item INT;
      DECLARE total INT DEFAULT 0;
      DECLARE entries CURSOR FOR SELECT n FROM t WHERE n >= minimum ORDER BY n;
      DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = 1;
      OPEN entries;
      scan_loop: LOOP
        FETCH entries INTO item;
        IF done = 1 THEN LEAVE scan_loop; END IF;
        SET total = total + item;
      END LOOP;
      CLOSE entries;
      RETURN total;
    END;`,
    '', "SELECT concat_ws('/',f(0),f(3),f(99))", '6/3/0',
    'CREATE TABLE t(n integer); INSERT INTO t VALUES (1),(2),(3);'],
  ['mysql', 'MySQL BEFORE INSERT trigger',
    'CREATE TRIGGER trg BEFORE INSERT ON t FOR EACH ROW SET NEW.n = NEW.n + 1;',
    'INSERT INTO t VALUES (5);', 'SELECT n FROM t', '6', 'CREATE TABLE t (n INTEGER);'],
  ['oracle', 'ERP collection and cursor count',
    erpObject('FUNCTION', 'fn_erp_so_count'), '', 'SELECT fn_erp_so_count(1)', '2',
    "CREATE TABLE erp_sales_orders(customer_id numeric,status text); INSERT INTO erp_sales_orders VALUES (1,'NEW'),(1,'SHIPPED'),(2,'CANCELLED'),(2,'UNKNOWN');"],
  ['oracle', 'ERP pipeline limit boundaries',
    erpObject('TYPE', 't_erp_product_row') + '\n' + erpObject('FUNCTION', 'fn_erp_top_products'),
    '', `SELECT concat_ws('/',
      (SELECT string_agg(sku,'' ORDER BY qty DESC) FROM fn_erp_top_products(1.9)),
      (SELECT count(*) FROM fn_erp_top_products(-1)),
      (SELECT count(*) FROM fn_erp_top_products(NULL)),
      (SELECT count(*) FROM fn_erp_top_products(1e30)))`, 'A/0/2/2',
    "CREATE TABLE erp_products(product_id numeric,sku varchar(40)); CREATE TABLE erp_sales_order_lines(product_id numeric,quantity numeric); INSERT INTO erp_products VALUES (1,'A'),(2,'B'); INSERT INTO erp_sales_order_lines VALUES (1,5),(1,3),(2,4);"],
  ['oracle', 'procedure returns a readable refcursor',
    'CREATE PROCEDURE p(c OUT SYS_REFCURSOR) IS BEGIN OPEN c FOR SELECT 19 FROM dual; END;',
    'CREATE FUNCTION read_cursor() RETURNS integer LANGUAGE plpgsql AS $$ DECLARE c refcursor; n integer; BEGIN CALL p(c); FETCH c INTO n; CLOSE c; RETURN n; END; $$;',
    'SELECT read_cursor()', '19'],
]

/** @type {[string, string[]][]} */
const mysqlTypeGroups = [
  ['smallint', ['TINYINT', 'SMALLINT']],
  ['integer', ['MEDIUMINT', 'INT', 'INTEGER', 'YEAR']],
  ['bigint', ['BIGINT']],
  ['numeric(8,3)', ['DECIMAL(8,3)', 'NUMERIC(8,3)', 'DEC(8,3)', 'FIXED(8,3)']],
  ['real', ['FLOAT']],
  ['double precision', ['DOUBLE', 'REAL']],
  ['boolean', ['TINYINT(1)', 'BIT(1)', 'BOOL', 'BOOLEAN']],
  ['bit(8)', ['BIT(8)']],
  ['date', ['DATE']],
  ['timestamp(3) without time zone', ['DATETIME(3)', 'TIMESTAMP(3)']],
  ['time(3) without time zone', ['TIME(3)']],
  ['character(4)', ['CHAR(4)']],
  ['character varying(8)', ['VARCHAR(8)']],
  ['text', ['TINYTEXT', 'TEXT', 'MEDIUMTEXT', 'LONGTEXT', "ENUM('A','B')"]],
  ['text[]', ["SET('A','B')"]],
  ['bytea', ['BINARY(4)', 'VARBINARY(8)', 'TINYBLOB', 'BLOB', 'MEDIUMBLOB', 'LONGBLOB',
    'GEOMETRY', 'POINT', 'LINESTRING', 'POLYGON', 'MULTIPOINT', 'MULTILINESTRING', 'MULTIPOLYGON', 'GEOMETRYCOLLECTION']],
  ['jsonb', ['JSON']],
]
const mysqlTypes = mysqlTypeGroups.flatMap(([expected, inputs]) => inputs.map(input => [input, expected]))
const coveredMysqlTypes = new Set(mysqlTypes.map(([input]) => input.split('(')[0].toLowerCase()))
const missingMysqlTypes = Object.keys(mysqlTypeMap).filter(type => !coveredMysqlTypes.has(type))
if (missingMysqlTypes.length > 0) {
  throw new Error('Add object test cases for MySQL types: ' + missingMysqlTypes.join(', '))
}
const mysqlTypeSource = 'CREATE TABLE t (' + mysqlTypes.map(([input], index) => `col_${index} ${input}`).join(', ') + ');'
const mysqlTypeQuery = `SELECT string_agg(format_type(atttypid, atttypmod), '/' ORDER BY attnum)
  FROM pg_attribute WHERE attrelid='t'::regclass AND attnum > 0 AND NOT attisdropped`
cases.push(['mysql', 'MySQL type aliases and declared precision', mysqlTypeSource, '',
  mysqlTypeQuery, mysqlTypes.map(([, expected]) => expected).join('/')])

for (const [engine, name, source, setup, query, expected, prerequisite = ''] of cases) {
  const { text, warnings } = convert(source, { engine, compat: false, target: 'pg' })
  if (warnings.includes('needsAgent')) throw new Error('Unexpected rewrite required for ' + name)
  if (name === 'prefix index and unsupported index kinds' &&
    !['prefixIndex', 'fulltext'].every(warning => warnings.includes(warning))) {
    throw new Error('Expected warnings for reduced index semantics')
  }
  if (name === 'ON UPDATE requires a separate trigger' && !warnings.includes('onUpdate')) {
    throw new Error('Expected a warning when ON UPDATE is removed')
  }
  console.log([name, encode([prerequisite, text, setup].join('\n')), encode(query), expected].join('\t'))
}

const zeroDate = convert("CREATE TABLE t(d DATE DEFAULT '0000-00-00');", {
  engine: 'mysql', compat: false, target: 'pg',
})
if (!['zeroDate', 'needsAgent'].every(warning => zeroDate.warnings.includes(warning))) {
  throw new Error('Expected zero-date defaults to require review')
}
const zeroDateCheck = `DO $verify$
BEGIN
  BEGIN
    EXECUTE $ddl$${zeroDate.text}$ddl$;
    RAISE EXCEPTION 'Expected PG to reject a zero-date default';
  EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN NULL;
  END;
END;
$verify$;`
console.log(['zero-date default requires manual correction', encode(zeroDateCheck), encode('SELECT 1'), '1'].join('\t'))

const unresolvedView = convert('CREATE FORCE VIEW v AS SELECT n FROM no_such_source;', {
  engine: 'oracle', compat: false, target: 'pg',
})
const unresolvedViewCheck = `DO $verify$ BEGIN
  BEGIN
    EXECUTE $ddl$${unresolvedView.text}$ddl$;
    RAISE EXCEPTION 'Expected PG to reject an unresolved view dependency';
  EXCEPTION WHEN undefined_table THEN NULL;
  END;
END; $verify$;`
const viewCount = "SELECT count(*) FROM pg_catalog.pg_views WHERE schemaname=current_schema() AND viewname='v'"
console.log(['FORCE VIEW requires resolvable dependencies on PG',
  encode(unresolvedViewCheck), encode(viewCount), '0'].join('\t'))

const dynamicBind = convert(
  "CREATE FUNCTION f() RETURN NUMBER IS n NUMBER; BEGIN EXECUTE IMMEDIATE 'SELECT :1 + :2 FROM dual' INTO n USING 2,3; RETURN n; END;",
  { engine: 'oracle', compat: false, target: 'pg' },
)
if (!dynamicBind.warnings.includes('needsAgent')) throw new Error('Dynamic binds must require review')
const dynamicBindCheck = `DO $verify$ BEGIN
  BEGIN
    PERFORM f();
    RAISE EXCEPTION 'Expected an Oracle bind syntax error';
  EXCEPTION WHEN syntax_error THEN NULL;
  END;
END; $verify$;
CREATE FUNCTION f_pg() RETURNS numeric LANGUAGE plpgsql AS $verify$
DECLARE n numeric;
BEGIN
  EXECUTE 'SELECT $1::numeric + $2::numeric' INTO n USING 2,3;
  RETURN n;
END;
$verify$;`
console.log(['Oracle dynamic binds and the PG equivalent',
  encode(dynamicBind.text + '\n' + dynamicBindCheck), encode('SELECT f_pg()'), '5'].join('\t'))

const replacementTable = 'CREATE TABLE t(n NUMBER);'
const plainDrop = convert(replacementTable, { engine: 'oracle', compat: false, target: 'pg', drop: true }).text
const cascadeDrop = convert(replacementTable, {
  engine: 'oracle', compat: false, target: 'pg', drop: true, cascade: true,
}).text
const dependencyCheck = `DO $verify$ BEGIN
  BEGIN
    EXECUTE $ddl$${plainDrop.split(';', 1)[0]}$ddl$;
    RAISE EXCEPTION 'Non-cascading DROP removed a referenced table';
  EXCEPTION WHEN dependent_objects_still_exist THEN NULL;
  END;
END; $verify$;`
const rebuildDdl = `CREATE TABLE t(n numeric); CREATE VIEW t_view AS SELECT n FROM t;
${dependencyCheck}
${cascadeDrop}
INSERT INTO t VALUES(8);`
const rebuildQuery = "SELECT n::text || '/' || (to_regclass('t_view') IS NULL)::text FROM t"
console.log(['target DROP protects dependencies unless CASCADE is selected',
  encode(rebuildDdl), encode(rebuildQuery), '8/true'].join('\t'))

const replaceRoutine = convert('CREATE FUNCTION f(n IN NUMBER) RETURN NUMBER IS BEGIN RETURN n + 1; END;', {
  engine: 'oracle', compat: false, target: 'pg', drop: true,
})
const overloadDdl = `
CREATE FUNCTION f(n numeric) RETURNS numeric LANGUAGE sql AS $$ SELECT n + 99 $$;
CREATE FUNCTION f(n text) RETURNS text LANGUAGE sql AS $$ SELECT n || '-kept' $$;
${replaceRoutine.text}
`
console.log(['generated DROP replaces only the selected overload', encode(overloadDdl),
  encode("SELECT concat_ws('/',f(7::numeric), f('text'::text))"), '8/text-kept'].join('\t'))

const transactionObjects = [
  erpObject('PROCEDURE', 'sp_erp_write_log'),
  erpObject('PROCEDURE', 'sp_erp_so_sync'),
  erpObject('PACKAGE', 'pkg_erp_so'),
  erpObject('PACKAGE BODY', 'pkg_erp_so'),
]
const transactionDefinitions = convert(transactionObjects.join('\n/\n'), {
  engine: 'oracle', compat: false, target: 'pg', schema: 'hcs_rule_pkg',
})
if (transactionDefinitions.applied.find(rule => rule.id === 'sql.erpPgTransactions')?.count !== 4) {
  throw new Error('Expected the four ERP transaction objects to use their dedicated conversion')
}
const transactionDdl = 'CREATE SCHEMA hcs_rule_pkg;\n'
  + transactionDefinitions.text.replace(/\bpkg_erp_so\b/g, 'hcs_rule_pkg')
const transactionQuery = `SELECT (
  to_regprocedure('hcs_rule_pkg.sp_erp_write_log(numeric,text)') IS NOT NULL
  AND to_regprocedure('hcs_rule_pkg.sp_erp_so_sync(numeric)') IS NOT NULL
  AND to_regprocedure('hcs_rule_pkg.sync_totals(numeric)') IS NOT NULL
)::text`
console.log(['ERP transaction definitions', encode(transactionDdl), encode(transactionQuery), 'true'].join('\t'))

const transactionReadFixtures = `
CREATE TABLE hcs_rule_pkg.erp_sales_order_lines (order_id numeric, line_amount numeric);
CREATE TABLE hcs_rule_pkg.erp_customers (customer_id numeric, credit_limit numeric, customer_name text);
CREATE TABLE hcs_rule_pkg.erp_sales_orders (order_id numeric, customer_id numeric, total_amount numeric);
CREATE TABLE hcs_rule_pkg.erp_invoices (order_id numeric, amount numeric, status text);
INSERT INTO hcs_rule_pkg.erp_sales_order_lines VALUES (2, 30), (2, 12), (3, 50);
INSERT INTO hcs_rule_pkg.erp_sales_orders VALUES (2, 7, 42), (3, 8, 42);
INSERT INTO hcs_rule_pkg.erp_customers VALUES (7, 100, 'first'), (8, 80, 'second'), (9, 50, 'no orders');
INSERT INTO hcs_rule_pkg.erp_invoices VALUES (2, 20, 'OPEN'), (2, 8, 'PARTIAL'), (2, 79, 'CLOSED'), (3, 50, 'OPEN');
`
const transactionReadQuery = `SELECT concat_ws('/',
  hcs_rule_pkg.order_total(2)::integer,
  hcs_rule_pkg.order_total(999)::integer,
  hcs_rule_pkg.customer_credit(7)::integer)`
console.log(['ERP package totals and credit',
  encode(transactionDdl + transactionReadFixtures), encode(transactionReadQuery), '42/0/72'].join('\t'))

const rankingCheck = `
CREATE FUNCTION read_ranks() RETURNS text LANGUAGE plpgsql AS $verify$
DECLARE
  cursor_result refcursor;
  customer record;
  customer_ids numeric[] := ARRAY[]::numeric[];
BEGIN
  cursor_result := hcs_rule_pkg.top_customers(1);
  LOOP
    FETCH cursor_result INTO customer;
    EXIT WHEN NOT FOUND;
    IF customer.rnk <> 1 OR customer.total_amount <> 42 THEN
      RAISE EXCEPTION 'Unexpected ranking: %', customer;
    END IF;
    customer_ids := array_append(customer_ids, customer.customer_id);
  END LOOP;
  CLOSE cursor_result;
  RETURN (SELECT string_agg(id::text, ',' ORDER BY id) FROM unnest(customer_ids) AS u(id));
END;
$verify$;`
console.log(['ERP ranking preserves ties',
  encode(transactionDdl + transactionReadFixtures + rankingCheck), encode('SELECT read_ranks()'), '7,8'].join('\t'))

const missingServerCheck = `DO $verify$
BEGIN
  BEGIN
    CALL hcs_rule_pkg.open_erp_session('hcs_rule_pkg_missing');
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Unknown dblink foreign server: hcs_rule_pkg_missing' THEN
      RETURN;
    END IF;
    RAISE;
  END;
  RAISE EXCEPTION 'Expected open_erp_session to reject an unknown server';
END;
$verify$;`
console.log(['ERP diagnoses missing dblink server',
  encode(transactionDdl + '\n' + missingServerCheck), encode('SELECT 1'), '1'].join('\t'))
