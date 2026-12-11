-- TTW-322 data: the six payout and reconciliation permissions (codes mirror
-- src/auth/admin-permissions.ts) go to the Super admin system role only. Every other role, the
-- Admin manager included, gets nothing: the owner adds the rights to custom roles from the Roles
-- screen. No schema change.
-- Idempotent: re-running changes nothing.
-- Reversal plan: DELETE FROM "admin_role_permissions" WHERE "permission" LIKE 'payouts.%' OR
-- "permission" LIKE 'reconciliation.%' (custom roles included).
INSERT INTO "admin_role_permissions" ("roleId", "permission") VALUES
  ('admin_role_super_admin', 'payouts.view'),
  ('admin_role_super_admin', 'payouts.prepare'),
  ('admin_role_super_admin', 'payouts.approve'),
  ('admin_role_super_admin', 'reconciliation.view'),
  ('admin_role_super_admin', 'reconciliation.manage'),
  ('admin_role_super_admin', 'reconciliation.approve')
ON CONFLICT DO NOTHING;
