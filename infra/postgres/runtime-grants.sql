REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO ac_api;
GRANT SELECT ON admins, schema_migrations TO ac_api;
GRANT SELECT, INSERT, DELETE ON admin_sessions TO ac_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON admin_login_limits TO ac_api;
GRANT SELECT, INSERT ON admin_audit_logs TO ac_api;
GRANT USAGE ON SEQUENCE admin_audit_logs_id_seq TO ac_api;

GRANT SELECT, INSERT ON official_levels TO ac_api;
GRANT UPDATE (draft_version,name,animal_id,sort_order,enabled) ON official_levels TO ac_api;
GRANT SELECT ON animals, release_head TO ac_api;
GRANT UPDATE (name,description,enabled,image_ref,silhouette_ref) ON animals TO ac_api;
GRANT UPDATE (draft_revision,active_id) ON release_head TO ac_api;
GRANT SELECT ON animal_categories TO ac_api;
GRANT SELECT, INSERT ON animal_versions, asset_blobs, level_versions, release_snapshots, release_levels, release_assets, publication_records TO ac_api;
GRANT USAGE ON SEQUENCE release_snapshots_id_seq TO ac_api;
