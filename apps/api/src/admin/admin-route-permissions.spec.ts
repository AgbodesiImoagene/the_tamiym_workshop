import 'reflect-metadata';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { RequestMethod } from '@nestjs/common';
import { UserRole } from '../generated/prisma/enums';
import { REQUIRED_PERMISSION_KEY } from '../auth/decorators/require-permission.decorator';
import {
  ADMIN_PERMISSIONS,
  isAdminPermission,
} from '../auth/admin-permissions';
import { ADMIN_ROUTE_PERMISSIONS } from './admin-route-permissions';

/**
 * TTW-317: every route behind `@Roles(ADMIN)` must have a permission decision in
 * `admin-route-permissions.ts` (a permission code, or 'ANY_ADMIN'). Adding an admin route without
 * a decision, or declaring a decision the code does not honour, fails this test.
 */

const SRC = path.resolve(__dirname, '..');

function controllerFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'generated' ? [] : controllerFiles(full);
    }
    return entry.name.endsWith('.controller.ts') ? [full] : [];
  });
}

function join(...parts: string[]): string {
  return (
    '/' +
    parts
      .flatMap((p) => p.split('/'))
      .filter(Boolean)
      .join('/')
  );
}

function rolesOf(target: object): UserRole[] {
  return (Reflect.getMetadata('roles', target) as UserRole[] | undefined) ?? [];
}

function discoverAdminRoutes(): Map<string, string | undefined> {
  const found = new Map<string, string | undefined>();
  for (const file of controllerFiles(SRC)) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(file) as Record<string, unknown>;
    for (const exported of Object.values(mod)) {
      if (typeof exported !== 'function') continue;
      const base = Reflect.getMetadata('path', exported) as
        | string
        | string[]
        | undefined;
      if (base === undefined) continue;
      const basePath = Array.isArray(base) ? base[0] : base;
      const proto = (exported as { prototype: object }).prototype;
      for (const name of Object.getOwnPropertyNames(proto)) {
        const handler = (proto as Record<string, unknown>)[name];
        if (name === 'constructor' || typeof handler !== 'function') continue;
        const method = Reflect.getMetadata('method', handler) as
          | RequestMethod
          | undefined;
        if (method === undefined) continue;
        const routePath = Reflect.getMetadata('path', handler) as
          | string
          | string[];
        const sub = Array.isArray(routePath) ? routePath[0] : routePath;
        const adminOnly =
          rolesOf(handler).includes(UserRole.ADMIN) ||
          rolesOf(exported).includes(UserRole.ADMIN);
        if (!adminOnly) continue;
        const permission =
          (Reflect.getMetadata(REQUIRED_PERMISSION_KEY, handler) as
            | string
            | undefined) ??
          (Reflect.getMetadata(REQUIRED_PERMISSION_KEY, exported) as
            | string
            | undefined);
        found.set(
          `${RequestMethod[method]} ${join(basePath, sub)}`,
          permission,
        );
      }
    }
  }
  return found;
}

describe('admin route permissions (TTW-317)', () => {
  const discovered = discoverAdminRoutes();

  if (process.env['DUMP_ADMIN_ROUTES']) {
    it('dumps the inventory', () => {
      fs.writeFileSync(
        process.env['DUMP_ADMIN_ROUTES'] as string,
        JSON.stringify(
          Object.fromEntries(
            [...discovered].map(([key, value]) => [key, value ?? null]),
          ),
          null,
          1,
        ),
      );
    });
  }

  it('finds the admin routes', () => {
    expect(discovered.size).toBeGreaterThan(50);
  });

  it('has a decision for every admin route (add new routes to admin-route-permissions.ts)', () => {
    const undecided = [...discovered.keys()].filter(
      (key) => !(key in ADMIN_ROUTE_PERMISSIONS),
    );
    expect(undecided).toEqual([]);
  });

  it('declares no route that does not exist', () => {
    const stale = Object.keys(ADMIN_ROUTE_PERMISSIONS).filter(
      (key) => !discovered.has(key),
    );
    expect(stale).toEqual([]);
  });

  it('matches the decorator on every route', () => {
    const mismatched = [...discovered.entries()]
      .filter(([key, actual]) => {
        const declared = ADMIN_ROUTE_PERMISSIONS[key];
        return declared !== (actual ?? 'ANY_ADMIN');
      })
      .map(([key, actual]) => ({
        key,
        declared: ADMIN_ROUTE_PERMISSIONS[key],
        actual: actual ?? 'ANY_ADMIN',
      }));
    expect(mismatched).toEqual([]);
  });

  it('only uses known permission codes', () => {
    for (const value of Object.values(ADMIN_ROUTE_PERMISSIONS)) {
      expect(value === 'ANY_ADMIN' || isAdminPermission(value)).toBe(true);
    }
  });

  it('guards the order, refund, shipment and invoice routes (TTW-321)', () => {
    const expected: Record<string, string> = {
      'GET /admin/orders': 'orders.view',
      'GET /admin/orders/:id': 'orders.view',
      'GET /admin/orders/:id/invoice': 'orders.view',
      'GET /admin/orders/:orderId/shipments': 'orders.view',
      'GET /admin/shipments/:id': 'orders.view',
      'PATCH /admin/orders/:id': 'orders.manage',
      'POST /admin/orders/:orderId/shipments': 'orders.manage',
      'PATCH /admin/shipments/:id': 'orders.manage',
      'POST /admin/orders/:id/refund': 'orders.refund',
    };
    for (const [route, code] of Object.entries(expected)) {
      expect({ route, code: ADMIN_ROUTE_PERMISSIONS[route] }).toEqual({
        route,
        code,
      });
      expect({ route, code: discovered.get(route) }).toEqual({ route, code });
    }
  });

  it('guards the payout and reconciliation routes (TTW-322)', () => {
    const expected: Record<string, string> = {
      'GET /admin/payout-runs': 'payouts.view',
      'GET /admin/payout-runs/preview': 'payouts.view',
      'POST /admin/payout-runs': 'payouts.prepare',
      'POST /admin/payout-runs/:id/approve': 'payouts.approve',
      'POST /admin/payout-runs/:id/execute': 'payouts.approve',
      'POST /admin/payout-runs/payouts/:payoutId/retry': 'payouts.approve',
      'POST /admin/payouts/:id/approve-manual': 'payouts.approve',
      'PATCH /admin/payout-profiles/:id/status': 'payouts.approve',
      'POST /admin/campaigns/:campaignId/payouts': 'payouts.approve',
      'POST /admin/campaigns/:campaignId/payouts/manual-adjustment':
        'payouts.prepare',
      'PATCH /admin/campaigns/:id/payout-policy': 'payouts.approve',
      'GET /admin/reconciliation/runs': 'reconciliation.view',
      'GET /admin/reconciliation/runs/:id': 'reconciliation.view',
      'GET /admin/reconciliation/findings': 'reconciliation.view',
      'GET /admin/reconciliation/findings/:id': 'reconciliation.view',
      'GET /admin/reconciliation/findings/export': 'reconciliation.view',
      'POST /admin/reconciliation/runs/internal': 'reconciliation.manage',
      'POST /admin/reconciliation/runs/provider': 'reconciliation.manage',
      'POST /admin/reconciliation/findings/:id/acknowledge':
        'reconciliation.manage',
      'POST /admin/reconciliation/findings/:id/repair-request':
        'reconciliation.manage',
      'POST /admin/reconciliation/repairs/:id/approve':
        'reconciliation.approve',
    };
    for (const [route, code] of Object.entries(expected)) {
      expect({ route, code: ADMIN_ROUTE_PERMISSIONS[route] }).toEqual({
        route,
        code,
      });
      expect({ route, code: discovered.get(route) }).toEqual({ route, code });
    }
  });

  it('keeps the organiser self-service payout routes open to any admin (TTW-322)', () => {
    for (const route of [
      'GET /banks',
      'GET /banks/resolve',
      'GET /payout-profiles',
      'POST /payout-profiles',
      'GET /payout-profiles/:id',
      'PATCH /payout-profiles/:id',
      'DELETE /payout-profiles/:id',
    ]) {
      expect({ route, code: ADMIN_ROUTE_PERMISSIONS[route] }).toEqual({
        route,
        code: 'ANY_ADMIN',
      });
    }
  });

  it('guards the catalog, pricing and inventory routes (TTW-323)', () => {
    const expected: Record<string, string> = {
      'POST /admin/categories': 'catalog.manage',
      'PATCH /admin/categories/:id': 'catalog.manage',
      'DELETE /admin/categories/:id': 'catalog.manage',
      'POST /admin/products': 'catalog.manage',
      'PATCH /admin/products/:id': 'catalog.manage',
      'DELETE /admin/products/:id': 'catalog.manage',
      'POST /admin/products/:productId/options': 'catalog.manage',
      'PATCH /admin/products/:productId/options/:optionId': 'catalog.manage',
      'DELETE /admin/products/:productId/options/:optionId': 'catalog.manage',
      'POST /admin/products/:productId/options/:optionId/values':
        'catalog.manage',
      'PATCH /admin/products/:productId/options/:optionId/values/:valueId':
        'catalog.manage',
      'DELETE /admin/products/:productId/options/:optionId/values/:valueId':
        'catalog.manage',
      'PATCH /admin/products/:productId/variants/:variantId': 'catalog.manage',
      'DELETE /admin/products/:productId/variants/:variantId': 'catalog.manage',
      'POST /admin/products/:productId/images': 'catalog.manage',
      'POST /admin/products/:productId/images/upload': 'catalog.manage',
      'PATCH /admin/products/:productId/images/:imageId': 'catalog.manage',
      'DELETE /admin/products/:productId/images/:imageId': 'catalog.manage',
      'POST /admin/products/:productId/images/:imageId/roles': 'catalog.manage',
      'PATCH /admin/products/:productId/image-roles/:roleId': 'catalog.manage',
      'DELETE /admin/products/:productId/image-roles/:roleId': 'catalog.manage',
      'POST /admin/products/:productId/views': 'catalog.manage',
      'PATCH /admin/products/:productId/views/:viewId': 'catalog.manage',
      'DELETE /admin/products/:productId/views/:viewId': 'catalog.manage',
      'POST /admin/products/:productId/views/:viewId/print-area':
        'catalog.manage',
      'PATCH /admin/products/:productId/views/:viewId/print-area':
        'catalog.manage',
      'POST /admin/products/:productId/views/:viewId/layers': 'catalog.manage',
      'PATCH /admin/products/:productId/views/:viewId/layers/:layerId':
        'catalog.manage',
      'DELETE /admin/products/:productId/views/:viewId/layers/:layerId':
        'catalog.manage',
      'POST /admin/products/:productId/views/:viewId/effects': 'catalog.manage',
      'PATCH /admin/products/:productId/views/:viewId/effects/:effectId':
        'catalog.manage',
      'DELETE /admin/products/:productId/views/:viewId/effects/:effectId':
        'catalog.manage',
      'POST /admin/products/:productId/prices': 'pricing.manage',
      'PATCH /admin/products/:productId/prices/:priceId': 'pricing.manage',
      'DELETE /admin/products/:productId/prices/:priceId': 'pricing.manage',
      'POST /admin/products/:productId/variants/:variantId/prices':
        'pricing.manage',
      'PATCH /admin/products/:productId/variants/:variantId/prices/:priceId':
        'pricing.manage',
      'DELETE /admin/products/:productId/variants/:variantId/prices/:priceId':
        'pricing.manage',
      'PUT /admin/products/:productId/options/:optionId/values/:valueId/upcharges/:currency':
        'pricing.manage',
      'DELETE /admin/products/:productId/options/:optionId/values/:valueId/upcharges/:currency':
        'pricing.manage',
      'PUT /admin/products/:productId/views/:viewId/surcharges/:currency':
        'pricing.manage',
      'DELETE /admin/products/:productId/views/:viewId/surcharges/:currency':
        'pricing.manage',
      'POST /admin/bulk-pricing': 'pricing.manage',
      'PATCH /admin/bulk-pricing/:id': 'pricing.manage',
      'DELETE /admin/bulk-pricing/:id': 'pricing.manage',
      'POST /admin/discounts': 'pricing.manage',
      'PATCH /admin/discounts/:id': 'pricing.manage',
      'PATCH /admin/inventory/variant/:variantId': 'inventory.manage',
    };
    expect(Object.keys(expected)).toHaveLength(48);
    for (const [route, code] of Object.entries(expected)) {
      expect({ route, code: ADMIN_ROUTE_PERMISSIONS[route] }).toEqual({
        route,
        code,
      });
      expect({ route, code: discovered.get(route) }).toEqual({ route, code });
    }
  });

  it('keeps the nine catalog, pricing and stock reads open to any admin (TTW-323)', () => {
    for (const route of [
      'GET /admin/categories',
      'GET /admin/products',
      'GET /admin/products/:id',
      'GET /admin/products/:productId/options',
      'GET /admin/products/:productId/variants',
      'GET /admin/products/:productId/surcharges',
      'GET /admin/bulk-pricing',
      'GET /admin/discounts',
      'GET /admin/discounts/:id',
    ]) {
      expect({ route, code: ADMIN_ROUTE_PERMISSIONS[route] }).toEqual({
        route,
        code: 'ANY_ADMIN',
      });
      expect({ route, code: discovered.get(route) ?? 'ANY_ADMIN' }).toEqual({
        route,
        code: 'ANY_ADMIN',
      });
    }
  });

  it('uses every permission on at least one route', () => {
    const used = new Set(Object.values(ADMIN_ROUTE_PERMISSIONS));
    for (const code of Object.keys(ADMIN_PERMISSIONS)) {
      expect(used.has(code as never)).toBe(true);
    }
  });
});
