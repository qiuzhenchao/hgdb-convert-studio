-- Install after the ERP tables in schema test and the dblink extension in public.
-- Configure a dblink foreign server and user mapping for this database.
-- Call test.open_erp_session(foreign_server) once per application session.
CREATE SCHEMA IF NOT EXISTS pkg_erp_so;

CREATE OR REPLACE PROCEDURE test.open_erp_session(foreign_server text)
LANGUAGE plpgsql AS $$
BEGIN
  IF 'erp_autonomous' = ANY(COALESCE(public.dblink_get_connections(), ARRAY[]::text[])) THEN
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_foreign_server WHERE srvname = foreign_server) THEN
    RAISE EXCEPTION 'Unknown dblink foreign server: %', foreign_server;
  END IF;
  PERFORM public.dblink_connect('erp_autonomous', foreign_server);
  BEGIN
    PERFORM public.dblink_exec('erp_autonomous',
      'CREATE TEMP TABLE erp_package_state (counter bigint NOT NULL) ON COMMIT PRESERVE ROWS');
    PERFORM public.dblink_exec('erp_autonomous',
      'INSERT INTO pg_temp.erp_package_state VALUES (0)');
  EXCEPTION WHEN OTHERS THEN
    PERFORM public.dblink_disconnect('erp_autonomous');
    RAISE;
  END;
END;
$$;

CREATE OR REPLACE PROCEDURE test.sp_erp_write_log(p_sync_id numeric, p_note text)
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.dblink_exec('erp_autonomous', format(
    'INSERT INTO test.erp_sync_log (sync_id, run_at, note)
     VALUES (%L, CURRENT_TIMESTAMP, %L)
     ON CONFLICT (sync_id) DO UPDATE SET run_at = EXCLUDED.run_at, note = EXCLUDED.note',
    p_sync_id, p_note));
EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION 'log failed: %', SQLERRM USING ERRCODE = 'P0020';
END;
$$;

CREATE OR REPLACE PROCEDURE test.sp_erp_so_sync(p_limit numeric DEFAULT 100)
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.dblink_exec('erp_autonomous', format($query$
    WITH selected AS (
      SELECT order_id FROM test.erp_sales_orders
      WHERE status IN ('NEW', 'CONFIRMED', 'SHIPPED')
      ORDER BY order_id
      LIMIT CASE WHEN %1$L::numeric IS NULL THEN NULL
                 ELSE greatest(0, ceil(%1$L::numeric))::bigint END
    ), updated AS (
      UPDATE test.erp_sales_orders AS o
      SET total_amount = COALESCE((
        SELECT SUM(l.line_amount) FROM test.erp_sales_order_lines AS l
        WHERE l.order_id = o.order_id
      ), 0)
      FROM selected AS s WHERE o.order_id = s.order_id
      RETURNING o.order_id
    )
    INSERT INTO test.erp_sync_log (sync_id, run_at, order_count, note)
    SELECT 1, CURRENT_TIMESTAMP, COUNT(*), 'sync ok' FROM updated
    ON CONFLICT (sync_id) DO UPDATE SET run_at = EXCLUDED.run_at,
      order_count = EXCLUDED.order_count, note = EXCLUDED.note
  $query$, p_limit));
EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION 'sync failed: %', SQLERRM USING ERRCODE = 'P0022';
END;
$$;

CREATE OR REPLACE FUNCTION pkg_erp_so.order_total(p_order_id numeric)
RETURNS numeric LANGUAGE plpgsql AS $$
DECLARE
  v_total numeric(14,2);
BEGIN
  SELECT COALESCE(SUM(line_amount), 0) INTO v_total
  FROM test.erp_sales_order_lines WHERE order_id = p_order_id;
  RETURN v_total;
END;
$$;

CREATE OR REPLACE FUNCTION pkg_erp_so.customer_credit(p_customer_id numeric)
RETURNS numeric LANGUAGE plpgsql AS $$
DECLARE
  v_credit numeric(14,2);
  v_used numeric(14,2);
BEGIN
  SELECT COALESCE(credit_limit, 0) INTO STRICT v_credit
  FROM test.erp_customers WHERE customer_id = p_customer_id;
  SELECT COALESCE(SUM(i.amount), 0) INTO v_used
  FROM test.erp_invoices i JOIN test.erp_sales_orders o ON o.order_id = i.order_id
  WHERE o.customer_id = p_customer_id AND i.status IN ('OPEN', 'PARTIAL');
  RETURN v_credit - v_used;
END;
$$;

CREATE OR REPLACE FUNCTION pkg_erp_so.top_customers(p_limit numeric DEFAULT 5)
RETURNS refcursor LANGUAGE plpgsql AS $$
DECLARE
  v_rc refcursor;
BEGIN
  OPEN v_rc FOR
    SELECT * FROM (
      SELECT c.customer_id, c.customer_name, COUNT(o.order_id) AS order_count,
        COALESCE(SUM(o.total_amount), 0) AS total_amount,
        RANK() OVER (ORDER BY COALESCE(SUM(o.total_amount), 0) DESC) AS rnk
      FROM test.erp_customers c LEFT JOIN test.erp_sales_orders o ON o.customer_id = c.customer_id
      GROUP BY c.customer_id, c.customer_name
    ) ranked WHERE rnk <= p_limit ORDER BY rnk;
  RETURN v_rc;
END;
$$;

CREATE OR REPLACE PROCEDURE pkg_erp_so.close_order(p_order_id numeric)
LANGUAGE plpgsql AS $$
DECLARE
  v_status varchar(10);
BEGIN
  BEGIN
    SELECT status INTO STRICT v_status FROM test.erp_sales_orders WHERE order_id = p_order_id;
    IF v_status NOT IN ('SHIPPED', 'CONFIRMED') THEN
      RAISE EXCEPTION 'order status not closable: %', v_status USING ERRCODE = 'P0023';
    END IF;
    UPDATE test.erp_sales_orders SET status = 'CLOSED' WHERE order_id = p_order_id;
    CALL test.sp_erp_write_log(p_order_id, 'order closed');
  EXCEPTION WHEN NO_DATA_FOUND THEN
    RAISE EXCEPTION 'order not found: %', p_order_id USING ERRCODE = 'P0024';
  END;
  COMMIT;
END;
$$;

CREATE OR REPLACE PROCEDURE pkg_erp_so.add_line(
  p_order_id numeric, p_product_id numeric, p_qty numeric, p_price numeric)
LANGUAGE plpgsql AS $$
DECLARE
  v_line_id numeric;
BEGIN
  SELECT COALESCE(MAX(line_id), 0) + 1 INTO v_line_id FROM test.erp_sales_order_lines;
  INSERT INTO test.erp_sales_order_lines (line_id, order_id, product_id, quantity, unit_price)
  VALUES (v_line_id, p_order_id, p_product_id, p_qty, p_price);
  UPDATE test.erp_sales_orders SET total_amount = pkg_erp_so.order_total(p_order_id)
  WHERE order_id = p_order_id;
  PERFORM public.dblink_exec('erp_autonomous', 'UPDATE pg_temp.erp_package_state SET counter = counter + 1');
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'duplicate line for order %', p_order_id USING ERRCODE = 'P0025';
END;
$$;

CREATE OR REPLACE PROCEDURE pkg_erp_so.sync_totals(p_limit numeric DEFAULT 100)
LANGUAGE plpgsql AS $$
DECLARE
  v_count bigint;
  r record;
BEGIN
  SELECT counter INTO STRICT v_count FROM public.dblink('erp_autonomous',
    'SELECT counter FROM pg_temp.erp_package_state') AS state(counter bigint);
  FOR r IN SELECT order_id FROM test.erp_sales_orders
    WHERE status IN ('NEW', 'CONFIRMED', 'SHIPPED') ORDER BY order_id
  LOOP
    EXIT WHEN v_count >= p_limit;
    UPDATE test.erp_sales_orders SET total_amount = pkg_erp_so.order_total(r.order_id)
    WHERE order_id = r.order_id;
    PERFORM public.dblink_exec('erp_autonomous', 'UPDATE pg_temp.erp_package_state SET counter = counter + 1');
    v_count := v_count + 1;
  END LOOP;
  COMMIT;
END;
$$;
