-- TTW-323 data: the three catalog, pricing and stock permissions (codes mirror
-- src/auth/admin-permissions.ts) go to the Super admin system role only. Every other role, the
-- Admin manager included, gets nothing: the owner adds the rights to custom roles from the Roles
-- screen. No schema change.
-- Idempotent: re-running changes nothing.
-- Reversal plan: DELETE FROM "admin_role_permissions" WHERE "permission" IN ('catalog.manage',
-- 'pricing.manage', 'inventory.manage') (custom roles included).
INSERT INTO "admin_role_permissions" ("roleId", "permission") VALUES
  ('admin_role_super_admin', 'catalog.manage'),
  ('admin_role_super_admin', 'pricing.manage'),
  ('admin_role_super_admin', 'inventory.manage')
ON CONFLICT DO NOTHING;
