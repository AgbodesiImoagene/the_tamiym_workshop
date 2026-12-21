import { CanActivate, Injectable, NotFoundException } from '@nestjs/common';
import { isFundraisingEnabled } from '../config/fundraising-switch';

/**
 * TTW-360: put on every campaign, fundraiser, organiser-application and payout controller. With
 * `FUNDRAISING_ENABLED=false` the route answers 404, as if it did not exist. It runs after the
 * global auth guards, so an anonymous caller still gets 401 first.
 */
@Injectable()
export class FundraisingEnabledGuard implements CanActivate {
  canActivate(): boolean {
    if (!isFundraisingEnabled()) {
      throw new NotFoundException();
    }
    return true;
  }
}
