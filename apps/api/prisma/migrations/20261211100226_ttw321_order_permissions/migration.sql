-- TTW-321 data: the three order permissions (codes mirror src/auth/admin-permissions.ts) go to
-- the Super admin system role only. Every other role, the Admin manager included, gets nothing:
-- the owner adds the rights to custom roles from the Roles screen. No schema change.
-- Idempotent: re-running changes nothing.
-- Reversal plan: DELETE FROM "admin_role_permissions" WHERE "permission" LIKE 'orders.%'
-- (custom roles included).
INSERT INTO "admin_role_permissions" ("roleId", "permission") VALUES
  ('admin_role_super_admin', 'orders.view'),
  ('admin_role_super_admin', 'orders.manage'),
  ('admin_role_super_admin', 'orders.refund')
ON CONFLICT DO NOTHING;
