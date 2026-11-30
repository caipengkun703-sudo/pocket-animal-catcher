REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO ac_api;
GRANT SELECT ON admins, schema_migrations TO ac_api;
GRANT SELECT, INSERT, DELETE ON admin_sessions TO ac_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON admin_login_limits TO ac_api;
GRANT SELECT, INSERT ON admin_audit_logs TO ac_api;
GRANT USAGE ON SEQUENCE admin_audit_logs_id_seq TO ac_api;

