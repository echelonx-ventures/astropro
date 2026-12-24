import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConsentsService } from '../../modules/platform-settings/consents.service';

const NEEDS_CONSENT = 'needs-consent';

/**
 * For whatever starts something new. Reading, cancelling, downloading one's data
 * and leaving stay possible for people who do not accept a new text.
 */
export const NeedsConsent = () => SetMetadata(NEEDS_CONSENT, true);

@Injectable()
export class ConsentGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly consents: ConsentsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.reflector.getAllAndOverride<boolean>(NEEDS_CONSENT, [context.getHandler(), context.getClass()])) return true;
    const { user } = context.switchToHttp().getRequest();
    if (user && (await this.consents.pending(user)).length) throw new ForbiddenException('Please accept the new terms first');
    return true;
  }
}
