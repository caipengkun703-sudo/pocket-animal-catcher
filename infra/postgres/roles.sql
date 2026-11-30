-- Fresh, dedicated cluster. Make partial role provisioning impossible.
BEGIN;
SET LOCAL log_statement = 'none';
SET LOCAL log_min_error_statement = 'panic';
DO $init$
BEGIN
    IF current_database() <> 'animal_catcher' THEN
        RAISE EXCEPTION 'Connect to the new animal_catcher database to initialize its roles';
    END IF;
    IF EXISTS (SELECT FROM pg_roles WHERE rolname IN ('ac_api','ac_owner')) THEN
        RAISE EXCEPTION 'A project role already exists; use the existing credentials or a fresh cluster';
    END IF;
END
$init$;
\getenv owner_pw MIGRATION_DB_PASSWORD
\getenv app_pw APP_DB_PASSWORD
CREATE ROLE ac_owner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'owner_pw';
CREATE ROLE ac_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'app_pw';
ALTER DATABASE animal_catcher OWNER TO ac_owner;
REVOKE ALL ON DATABASE animal_catcher FROM PUBLIC;
GRANT CONNECT ON DATABASE animal_catcher TO ac_api;
ALTER SCHEMA public OWNER TO ac_owner;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO ac_api;
COMMIT;
