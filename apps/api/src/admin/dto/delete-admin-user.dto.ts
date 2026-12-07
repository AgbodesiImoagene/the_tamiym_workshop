import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * TTW-320: why an admin account is being deleted. Optional because the approved design confirms
 * the removal with a plain dialog; the audit entry always holds who did it, and to whom.
 * A query parameter, not a body: proxies and clients may drop the body of a DELETE.
 */
export class DeleteAdminUserQueryDto {
  @ApiPropertyOptional({
    description:
      'Why this admin account is deleted (kept in the audit log). Optional; 10 to 500 characters when given.',
    minLength: 10,
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason?: string;
}
