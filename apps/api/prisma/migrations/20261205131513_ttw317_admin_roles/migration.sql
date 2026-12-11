-- AlterTable
ALTER TABLE "admin_invitations" ADD COLUMN     "adminRoleId" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "adminRoleId" TEXT;

-- CreateTable
CREATE TABLE "admin_roles" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_role_permissions" (
    "roleId" TEXT NOT NULL,
    "permission" TEXT NOT NULL,

    CONSTRAINT "admin_role_permissions_pkey" PRIMARY KEY ("roleId","permission")
);

-- CreateIndex
CREATE UNIQUE INDEX "admin_roles_name_key" ON "admin_roles"("name");

-- CreateIndex
CREATE INDEX "admin_invitations_adminRoleId_idx" ON "admin_invitations"("adminRoleId");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_adminRoleId_fkey" FOREIGN KEY ("adminRoleId") REFERENCES "admin_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_invitations" ADD CONSTRAINT "admin_invitations_adminRoleId_fkey" FOREIGN KEY ("adminRoleId") REFERENCES "admin_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_role_permissions" ADD CONSTRAINT "admin_role_permissions_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "admin_roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- TTW-317 data: the two system roles (ids and codes mirror src/auth/admin-permissions.ts),
-- then every existing ADMIN becomes Super admin so nothing changes on day one.
-- Idempotent: re-running changes nothing. Reversal plan: set users."adminRoleId" to NULL, then
-- delete the two admin_roles rows (their permissions cascade); the schema part is a plain drop.
INSERT INTO "admin_roles" ("id", "name", "description", "isSystem", "createdAt", "updatedAt") VALUES
  ('admin_role_super_admin', 'Super admin', 'Every permission. Existing admins were given this role.', true, now(), now()),
  ('admin_role_admin_manager', 'Admin manager', 'Invites admins, assigns roles and resets two-factor authentication. Cannot edit roles.', true, now(), now())
ON CONFLICT DO NOTHING;

INSERT INTO "admin_role_permissions" ("roleId", "permission") VALUES
  ('admin_role_super_admin', 'admins.invite'),
  ('admin_role_super_admin', 'admins.manage'),
  ('admin_role_super_admin', 'admins.reset_mfa'),
  ('admin_role_super_admin', 'users.manage'),
  ('admin_role_super_admin', 'roles.manage'),
  ('admin_role_admin_manager', 'admins.invite'),
  ('admin_role_admin_manager', 'admins.manage'),
  ('admin_role_admin_manager', 'admins.reset_mfa')
ON CONFLICT DO NOTHING;

UPDATE "users" SET "adminRoleId" = 'admin_role_super_admin'
WHERE "role" = 'ADMIN' AND "adminRoleId" IS NULL;
