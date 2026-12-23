import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ModerationModule } from '../moderation/moderation.module';
import { AdminNotificationsModule } from '../admin-notifications/admin-notifications.module';
import { DesignAssetsModule } from '../design-assets/design-assets.module';
import { S3Service } from '../storage/s3.service';
import { DesignsController } from './designs.controller';
import { PublicDesignsController } from './public-designs.controller';
import { PrintFileCleanupService } from './print-file-cleanup.service';
import { DesignsService } from './designs.service';

@Module({
  imports: [
    PrismaModule,
    ModerationModule,
    AdminNotificationsModule,
    DesignAssetsModule,
  ],
  controllers: [DesignsController, PublicDesignsController],
  providers: [DesignsService, PrintFileCleanupService, S3Service],
  exports: [DesignsService],
})
export class DesignsModule {}
