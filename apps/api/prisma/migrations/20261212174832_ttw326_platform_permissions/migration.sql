-- TTW-326 data: seven permissions (codes mirror src/auth/admin-permissions.ts).
-- Super admin gets all seven; the Admin manager gets `admins.view` only (it needs the admin team
-- list to do its job) and nothing else. Custom roles and admins without a role get nothing: the
-- owner adds the rights from the Roles screen. No schema change. Idempotent.
-- Reversal plan: DELETE FROM "admin_role_permissions" WHERE "permission" IN
--   ('analytics.view', 'analytics.export', 'notifications.manage', 'notifications.broadcast',
--    'settings.manage', 'users.view', 'admins.view')  (custom roles included).
INSERT INTO "admin_role_permissions" ("roleId", "permission") VALUES
  ('admin_role_super_admin', 'analytics.view'),
  ('admin_role_super_admin', 'analytics.export'),
  ('admin_role_super_admin', 'notifications.manage'),
  ('admin_role_super_admin', 'notifications.broadcast'),
  ('admin_role_super_admin', 'settings.manage'),
  ('admin_role_super_admin', 'users.view'),
  ('admin_role_super_admin', 'admins.view'),
  ('admin_role_admin_manager', 'admins.view')
ON CONFLICT DO NOTHING;
