import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { MediaModule } from '../media/media.module';
import { PrivacyModule } from '../privacy/privacy.module';
import { AccountDeletionService } from './account-deletion.service';
import { AccountFilesService } from './account-files.service';
import { AccountPurgeService } from './account-purge.service';

@Module({
  imports: [PrismaModule, AuditModule, MediaModule, PrivacyModule],
  providers: [AccountDeletionService, AccountFilesService, AccountPurgeService],
  exports: [AccountDeletionService],
})
export class AccountDeletionModule {}
