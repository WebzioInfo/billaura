import { SetMetadata } from '@nestjs/common';

export type ConfidentialityLevelType = 'NONE' | 'RESTRICTED' | 'CONFIDENTIAL';

export const CONFIDENTIAL_LEVEL_KEY = 'confidential_access_level';

export const RequireConfidentialAccess = (level: ConfidentialityLevelType) =>
  SetMetadata(CONFIDENTIAL_LEVEL_KEY, level);
