import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AdminPermission } from '../../admin-permissions';
import { hasPermission } from '../../admin-permissions';
import { AdminPermissionsService } from '../../admin-permissions.service';
import { REQUIRED_PERMISSION_KEY } from '../../decorators/require-permission.decorator';
import type { RequestUser } from '../../strategies/jwt.strategy';

/**
 * TTW-317: global guard (registered after JwtAuthGuard and CsrfGuard). Routes without
 * `@RequirePermission` pass untouched. With it, the caller must hold the permission through their
 * admin role, read from the database now. Logs the code only (no PII) on a refusal.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  private readonly logger = new Logger(PermissionsGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly permissions: AdminPermissionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const needed = this.reflector.getAllAndOverride<
      AdminPermission | undefined
    >(REQUIRED_PERMISSION_KEY, [context.getHandler(), context.getClass()]);
    if (!needed) return true;

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: RequestUser }>();
    const user = request.user;
    const held = user
      ? await this.permissions.forUser(user.id)
      : new Set<string>();
    if (hasPermission(held, needed)) return true;

    this.logger.warn(`permission_denied permission=${needed}`);
    throw new ForbiddenException('You do not have permission to do this');
  }
}
