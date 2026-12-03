-- `npm run test:db:clean`: empty every table of the app's schemas on db-test, and keep the tables and migrations.
DO $$
DECLARE
  app_tables text;
BEGIN
  IF current_database() <> 'food_test' THEN
    RAISE EXCEPTION 'Refusing to clean %: test:db:clean runs only on food_test', current_database();
  END IF;

  SELECT string_agg(format('%I.%I', schemaname, tablename), ', ')
    INTO app_tables
    FROM pg_tables
   WHERE schemaname IN ('identity', 'public');

  EXECUTE 'TRUNCATE TABLE ' || app_tables;
END $$;
