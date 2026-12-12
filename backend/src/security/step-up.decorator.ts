import { SetMetadata } from '@nestjs/common';

export const STEP_UP_SCOPE_KEY = 'step_up_scope';

export const RequireStepUp = (scope: string) => SetMetadata(STEP_UP_SCOPE_KEY, scope);
