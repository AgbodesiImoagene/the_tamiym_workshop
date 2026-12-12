-- TTW-324 data: the `shipping.manage` permission (code mirrors src/auth/admin-permissions.ts) goes
-- to the Super admin system role only. Every other role, the Admin manager included, gets nothing:
-- the owner adds the right to custom roles from the Roles screen. No schema change.
-- Idempotent: re-running changes nothing.
-- Reversal plan: DELETE FROM "admin_role_permissions" WHERE "permission" = 'shipping.manage'
-- (custom roles included).
INSERT INTO "admin_role_permissions" ("roleId", "permission") VALUES
  ('admin_role_super_admin', 'shipping.manage')
ON CONFLICT DO NOTHING;
