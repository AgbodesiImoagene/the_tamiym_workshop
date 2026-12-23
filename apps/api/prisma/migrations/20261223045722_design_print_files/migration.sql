-- CreateTable
CREATE TABLE "design_print_files" (
    "id" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "viewKey" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "bytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "design_print_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "design_print_files_designId_viewKey_key" ON "design_print_files"("designId", "viewKey");

-- AddForeignKey
ALTER TABLE "design_print_files" ADD CONSTRAINT "design_print_files_designId_fkey" FOREIGN KEY ("designId") REFERENCES "designs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
