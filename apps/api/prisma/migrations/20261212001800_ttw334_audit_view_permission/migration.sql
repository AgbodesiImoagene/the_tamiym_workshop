-- TTW-334 data: the `audit.view` permission (code mirrors src/auth/admin-permissions.ts) goes to
-- the Super admin system role only. Every other role, the Admin manager included, gets nothing:
-- the owner adds the right to custom roles from the Roles screen. No schema change.
-- Idempotent: re-running changes nothing.
-- Reversal plan: DELETE FROM "admin_role_permissions" WHERE "permission" = 'audit.view'
-- (custom roles included).
INSERT INTO "admin_role_permissions" ("roleId", "permission") VALUES
  ('admin_role_super_admin', 'audit.view')
ON CONFLICT DO NOTHING;
