import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { PrismaService } from '../database/prisma.service';

// Reserved tenant credential. Actual actors remain individually identified in attempts and audits.
const INTERNAL_SECRET = '@tenant:internal-data';
const BCRYPT_ROUNDS = 12;
const TRIVIAL_PASSCODES = new Set(['000000', '111111', '123456', '654321', 'password', 'admin123']);

@Injectable()
export class SecurityService {
  private readonly revokedJtis = new Set<string>();
  private readonly resetCodes = new Map<string, { codeHash: string; expiresAt: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  private withPepper(passcode: string): string {
    const pepper = process.env.STEP_UP_PEPPER || 'billaura-step-up-pepper';
    return crypto.createHmac('sha256', pepper).update(passcode).digest('hex');
  }

  validatePasscodeStrength(passcode: string): void {
    if (typeof passcode !== 'string' || !passcode || passcode.length < 6 || passcode.length > 128) {
      throw new BadRequestException('Passcode must be between 6 and 128 characters');
    }
    if (!/\d/.test(passcode)) {
      throw new BadRequestException('Passcode must contain at least one digit');
    }
    if (TRIVIAL_PASSCODES.has(passcode.toLowerCase())) {
      throw new BadRequestException('Passcode is too common');
    }
  }

  private async appendSecurityAudit(
    companyId: string,
    data: {
      userId?: string;
      action: string;
      entityType: string;
      entityId?: string;
      verificationStatus: string;
      reason?: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ) {
    const last = await (this.prisma as any).securityAuditLog.findFirst({
      where: { companyId },
      orderBy: { seq: 'desc' },
    });
    const seq = (last?.seq ?? 0) + 1;
    const prevHash = last?.rowHash ?? null;
    const rowHash = crypto
      .createHash('sha256')
      .update(`${companyId}:${seq}:${data.action}:${data.entityType}:${data.entityId ?? ''}:${prevHash ?? ''}`)
      .digest('hex');

    await (this.prisma as any).securityAuditLog.create({
      data: {
        companyId,
        seq,
        userId: data.userId ?? null,
        action: data.action,
        entityType: data.entityType,
        entityId: data.entityId ?? null,
        verificationStatus: data.verificationStatus,
        reason: data.reason ?? null,
        ipAddress: data.ipAddress ?? null,
        userAgent: data.userAgent ?? null,
        prevHash,
        rowHash,
      },
    });
  }

  async setPasscode(companyId: string, userId: string, passcode: string, internal = false) {
    const owner = internal ? INTERNAL_SECRET : userId;
    this.validatePasscodeStrength(passcode);
    const secretHash = await bcrypt.hash(this.withPepper(passcode), BCRYPT_ROUNDS);
    await (this.prisma as any).userVerificationSecret.upsert({
      where: { companyId_userId: { companyId, userId: owner } },
      update: { secretHash, algorithm: 'bcrypt', failedCount: 0, lockedUntil: null, rotatedAt: new Date() },
      create: { companyId, userId: owner, secretHash, algorithm: 'bcrypt' },
    });
    await this.appendSecurityAudit(companyId, {
      userId,
      action: internal ? 'INTERNAL_PASSCODE_SET' : 'PASSCODE_SET',
      entityType: 'UserVerificationSecret',
      entityId: userId,
      verificationStatus: 'PASSED',
    });
    return { configured: true };
  }

  async getPolicy(companyId: string) {
    const policy = await (this.prisma as any).securityPolicy.findFirst({ where: { companyId } });
    return (
      policy || {
        companyId,
        requiredActions: [],
        maxFailedAttempts: 5,
        lockoutMinutes: 15,
        stepUpTtlSeconds: 300,
      }
    );
  }

  async updatePolicy(
    companyId: string,
    adminUserId: string,
    dto: { requiredActions?: string[]; maxFailedAttempts?: number; lockoutMinutes?: number; stepUpTtlSeconds?: number },
  ) {
    const updated = await (this.prisma as any).securityPolicy.upsert({
      where: { companyId },
      update: dto,
      create: { companyId, ...dto },
    });
    await this.appendSecurityAudit(companyId, {
      userId: adminUserId,
      action: 'SECURITY_POLICY_UPDATED',
      entityType: 'SecurityPolicy',
      entityId: updated.id,
      verificationStatus: 'PASSED',
    });
    return updated;
  }

  async verifyPasscode(
    companyId: string,
    userId: string,
    passcode: string,
    actionScope: string,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const policy = await this.getPolicy(companyId);
    const secret = await (this.prisma as any).userVerificationSecret.findFirst({
      where: { companyId, userId: actionScope === 'internal-data' ? INTERNAL_SECRET : userId },
    });

    if (!secret) {
      await (this.prisma as any).verificationAttempt.create({
        data: { companyId, userId, actionScope, success: false, ipAddress, userAgent, reason: 'NOT_CONFIGURED' },
      });
      throw new UnauthorizedException('Verification failed');
    }

    if (secret.lockedUntil && new Date(secret.lockedUntil).getTime() > Date.now()) {
      await (this.prisma as any).verificationAttempt.create({
        data: { companyId, userId, actionScope, success: false, ipAddress, userAgent, reason: 'LOCKED_OUT' },
      });
      await this.appendSecurityAudit(companyId, {
        userId,
        action: 'STEP_UP_VERIFY_BLOCKED',
        entityType: 'UserVerificationSecret',
        entityId: userId,
        verificationStatus: 'FAILED',
        reason: 'LOCKED_OUT',
        ipAddress,
        userAgent,
      });
      throw new UnauthorizedException('Verification failed');
    }

    const isMatch = await bcrypt.compare(this.withPepper(passcode || ''), secret.secretHash);
    if (!isMatch) {
      const nextFailed = (secret.failedCount ?? 0) + 1;
      const maxAttempts = policy.maxFailedAttempts ?? 5;
      let lockedUntil: Date | null = null;
      if (nextFailed >= maxAttempts) {
        const exponent = Math.min(nextFailed - maxAttempts, 5);
        const lockMs = (policy.lockoutMinutes ?? 15) * Math.pow(2, exponent) * 60 * 1000;
        lockedUntil = new Date(Date.now() + lockMs);
      }

      await (this.prisma as any).userVerificationSecret.update({
        where: { id: secret.id },
        data: { failedCount: nextFailed, lockedUntil },
      });
      await (this.prisma as any).verificationAttempt.create({
        data: { companyId, userId, actionScope, success: false, ipAddress, userAgent, reason: 'INVALID_PASSCODE' },
      });
      await this.appendSecurityAudit(companyId, {
        userId,
        action: 'STEP_UP_VERIFY_FAILED',
        entityType: 'UserVerificationSecret',
        entityId: userId,
        verificationStatus: 'FAILED',
        ipAddress,
        userAgent,
      });
      throw new UnauthorizedException('Verification failed');
    }

    await (this.prisma as any).userVerificationSecret.update({
      where: { id: secret.id },
      data: { failedCount: 0, lockedUntil: null },
    });
    await (this.prisma as any).verificationAttempt.create({
      data: { companyId, userId, actionScope, success: true, ipAddress, userAgent },
    });
    await this.appendSecurityAudit(companyId, {
      userId,
      action: 'STEP_UP_VERIFY_PASSED',
      entityType: 'UserVerificationSecret',
      entityId: userId,
      verificationStatus: 'PASSED',
      ipAddress,
      userAgent,
    });

    const jti = crypto.randomUUID();
    const ttl = actionScope === 'internal-data' ? Math.min(300, policy.stepUpTtlSeconds || 300) : policy.stepUpTtlSeconds ?? 300;
    // Rotating the organization credential invalidates outstanding internal grants.
    const version = actionScope === 'internal-data'
      ? crypto.createHash('sha256').update(secret.secretHash).digest('hex') : undefined;
    const token = await this.jwtService.signAsync(
      { sub: userId, companyId, scope: actionScope, purpose: 'step-up', jti, version },
      { expiresIn: ttl },
    );

    return { token, expiresIn: ttl, scope: actionScope };
  }

  async validateStepUpToken(token: string, userId: string, companyId: string, requiredScope: string) {
    let payload: any;
    try {
      payload = await this.jwtService.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired step-up token');
    }

    if (
      payload?.purpose !== 'step-up' ||
      payload?.sub !== userId ||
      payload?.companyId !== companyId ||
      payload?.scope !== requiredScope ||
      (payload?.jti && this.revokedJtis.has(payload.jti))
    ) {
      throw new UnauthorizedException('Invalid step-up token scope or binding');
    }

    if (requiredScope === 'internal-data') {
      const current = await this.prisma.userVerificationSecret.findFirst({
        where: { companyId, userId: INTERNAL_SECRET }, select: { secretHash: true },
      });
      if (!current || payload.version !== crypto.createHash('sha256').update(current.secretHash).digest('hex')) {
        throw new UnauthorizedException('Internal access expired');
      }
    }
    return payload;
  }

  revokeToken(jti: string) {
    if (jti) this.revokedJtis.add(jti);
  }

  async initiateReset(companyId: string, targetUserId: string, adminUserId: string) {
    const code = crypto.randomBytes(16).toString('hex');
    const codeHash = await bcrypt.hash(this.withPepper(code), 10);
    this.resetCodes.set(`${companyId}:${targetUserId}`, {
      codeHash,
      expiresAt: Date.now() + 15 * 60 * 1000,
    });
    await this.appendSecurityAudit(companyId, {
      userId: adminUserId,
      action: 'PASSCODE_RESET_INITIATED',
      entityType: 'UserVerificationSecret',
      entityId: targetUserId,
      verificationStatus: 'PASSED',
    });
    return { initiated: true, expiresInSeconds: 900 };
  }

  async completeReset(companyId: string, userId: string, resetCode: string, newPasscode: string) {
    const entry = this.resetCodes.get(`${companyId}:${userId}`);
    if (!entry || entry.expiresAt < Date.now()) {
      throw new UnauthorizedException('Reset code invalid or expired');
    }
    const ok = await bcrypt.compare(this.withPepper(resetCode), entry.codeHash);
    if (!ok) {
      throw new UnauthorizedException('Reset code invalid or expired');
    }
    this.resetCodes.delete(`${companyId}:${userId}`);
    return this.setPasscode(companyId, userId, newPasscode);
  }

  async getAuditLogs(companyId: string, limit = 100) {
    return (this.prisma as any).securityAuditLog.findMany({
      where: { companyId },
      orderBy: { seq: 'desc' },
      take: Math.min(limit, 500),
    });
  }

  async verifyAuditChain(companyId: string) {
    const rows = await (this.prisma as any).securityAuditLog.findMany({
      where: { companyId },
      orderBy: { seq: 'asc' },
    });
    let expectedPrev: string | null = null;
    for (const row of rows) {
      if (row.prevHash !== expectedPrev) {
        return { valid: false, brokenAtSeq: row.seq, reason: 'PREV_HASH_MISMATCH' };
      }
      const recomputed = crypto
        .createHash('sha256')
        .update(`${companyId}:${row.seq}:${row.action}:${row.entityType}:${row.entityId ?? ''}:${row.prevHash ?? ''}`)
        .digest('hex');
      if (recomputed !== row.rowHash) {
        return { valid: false, brokenAtSeq: row.seq, reason: 'ROW_HASH_MISMATCH' };
      }
      expectedPrev = row.rowHash;
    }
    return { valid: true, checkedRows: rows.length };
  }

  async getUnclassifiedDocuments(companyId: string) {
    const [invoices, purchases, expenses] = await Promise.all([
      (this.prisma as any).invoice.findMany({ where: { companyId, taxClassification: 'UNCLASSIFIED' }, take: 50 }),
      (this.prisma as any).purchase.findMany({ where: { companyId, taxClassification: 'UNCLASSIFIED' }, take: 50 }),
      (this.prisma as any).expense.findMany({ where: { companyId, taxClassification: 'UNCLASSIFIED' }, take: 50 }),
    ]);
    return { invoices, purchases, expenses };
  }

  async getReportDenials(companyId: string) {
    return (this.prisma as any).securityReportDenial.findMany({
      where: { companyId },
      orderBy: { lastSeen: 'desc' },
      take: 200,
    });
  }
}
