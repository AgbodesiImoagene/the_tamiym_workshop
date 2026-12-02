/*
  Warnings:

  - A unique constraint covering the columns `[activePlaceKey]` on the table `shipping_zone_rules` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[nameKey]` on the table `shipping_zones` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "shipping_zone_rules" ADD COLUMN     "activePlaceKey" TEXT;

-- AlterTable
ALTER TABLE "shipping_zones" ADD COLUMN     "nameKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "shipping_zone_rules_activePlaceKey_key" ON "shipping_zone_rules"("activePlaceKey");

-- CreateIndex
CREATE UNIQUE INDEX "shipping_zones_nameKey_key" ON "shipping_zones"("nameKey");
