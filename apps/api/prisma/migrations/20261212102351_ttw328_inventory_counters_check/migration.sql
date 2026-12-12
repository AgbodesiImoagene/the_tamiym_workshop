-- TTW-328: the database refuses stock counters that break the inventory invariant.
-- Reservations are made by the order lifecycle (reserve only when stock - reserved >= quantity,
-- release only when reserved >= quantity, consume lowers both), so a correct row never violates this.
-- Prisma does not model CHECK constraints: this object exists only here (docs/database-only-objects.md).
-- Before applying to a database that holds rows, list the rows that would fail:
--   SELECT "variantId", "stockOnHand", reserved FROM inventory_items
--   WHERE "stockOnHand" < 0 OR reserved < 0 OR reserved > "stockOnHand";
ALTER TABLE "inventory_items"
  ADD CONSTRAINT "inventory_items_counters_valid"
  CHECK ("stockOnHand" >= 0 AND reserved >= 0 AND reserved <= "stockOnHand");
