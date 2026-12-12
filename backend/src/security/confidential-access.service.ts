import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ConfidentialityLevelType } from './confidential-access.decorator';

const LEVEL_RANK: Record<ConfidentialityLevelType, number> = {
  NONE: 0,
  RESTRICTED: 1,
  CONFIDENTIAL: 2,
};

export const PROTECTED_FIELDS = [
  'costPrice',
  'negotiatedPrice',
  'margin',
  'compensation',
  'sensitivePartyDetails',
  'supplierAgreement',
  'confidentialAttachments',
  'internalNotes',
] as const;

@Injectable()
export class ConfidentialAccessService {
  // Per-request cache keyed by request object or companyId:userId within a single tick
  private readonly requestCache = new Map<string, { maxLevel: ConfidentialityLevelType; fieldGroups: string[]; expiresAt: number }>();

  constructor(private readonly prisma: PrismaService) {}

  async getUserAccess(companyId: string, userId: string, roleId?: string) {
    const cacheKey = `${companyId}:${userId}:${roleId ?? ''}`;
    const cached = this.requestCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached;
    }

    const grants = await (this.prisma as any).confidentialAccessGrant.findMany({
      where: {
        companyId,
        OR: [
          { userId },
          ...(roleId ? [{ roleId }] : []),
        ],
      },
    });

    let maxLevel: ConfidentialityLevelType = 'NONE';
    const fieldGroupSet = new Set<string>();

    for (const g of grants || []) {
      const lvl = (g.maxLevel || 'NONE') as ConfidentialityLevelType;
      if (LEVEL_RANK[lvl] > LEVEL_RANK[maxLevel]) {
        maxLevel = lvl;
      }
      if (Array.isArray(g.fieldGroups)) {
        for (const fg of g.fieldGroups) fieldGroupSet.add(String(fg));
      }
    }

    const result = { maxLevel, fieldGroups: Array.from(fieldGroupSet), expiresAt: Date.now() + 5000 };
    this.requestCache.set(cacheKey, result);
    return result;
  }

  canAccessLevel(userMaxLevel: ConfidentialityLevelType, requiredLevel: ConfidentialityLevelType): boolean {
    return LEVEL_RANK[userMaxLevel] >= LEVEL_RANK[requiredLevel];
  }

  async assertCanAccess(
    companyId: string,
    userId: string,
    roleId: string | undefined,
    requiredLevel: ConfidentialityLevelType,
    isAccountant = false,
  ): Promise<void> {
    if (isAccountant || requiredLevel === 'NONE') return;
    const access = await this.getUserAccess(companyId, userId, roleId);
    if (!this.canAccessLevel(access.maxLevel, requiredLevel)) {
      throw new ForbiddenException('Insufficient confidential access level');
    }
  }

  maskRecord<T extends Record<string, any>>(
    record: T,
    userMaxLevel: ConfidentialityLevelType,
    isAccountant = false,
  ): T {
    if (!record || typeof record !== 'object') return record;
    const recLevel = (record.confidentialityLevel || 'NONE') as ConfidentialityLevelType;
    if (isAccountant || this.canAccessLevel(userMaxLevel, recLevel)) {
      return record;
    }

    const masked: Record<string, any> = { ...record, _masked: true };
    for (const field of PROTECTED_FIELDS) {
      if (field in masked) {
        masked[field] = 'Restricted';
      }
    }
    return masked as T;
  }

  maskCollection<T extends Record<string, any>>(
    records: T[],
    userMaxLevel: ConfidentialityLevelType,
    isAccountant = false,
  ): T[] {
    return (records || []).map((r) => this.maskRecord(r, userMaxLevel, isAccountant));
  }
}
