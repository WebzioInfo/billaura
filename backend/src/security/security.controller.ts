import { ForbiddenException, Body, Controller, Get, Post, Put, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SecurityService } from './security.service';

@Controller('security')
@UseGuards(JwtAuthGuard)
export class SecurityController {
  constructor(private readonly securityService: SecurityService) {}

  @Post('passcode')
  async setPasscode(@Req() req: any, @Body() body: { passcode: string; internal?: boolean }) {
    const companyId = req.user?.companyId;
    const userId = req.user?.userId || req.user?.id;
    if (!companyId || !userId || (body.internal && req.user.role !== 'ADMIN' && req.user.globalRole !== 'SUPER_ADMIN')) {
      throw new ForbiddenException('Tenant administrator required');
    }
    return this.securityService.setPasscode(companyId, userId, body.passcode, body.internal === true);
  }

  @Post('verify')
  async verify(
    @Req() req: any,
    @Body() body: { passcode: string; actionScope: string },
  ) {
    const companyId = req.user?.companyId;
    const userId = req.user?.userId || req.user?.id;
    if (!companyId || !userId || typeof body.passcode !== 'string' || typeof body.actionScope !== 'string') {
      throw new ForbiddenException('Tenant and credentials required');
    }
    return this.securityService.verifyPasscode(
      companyId,
      userId,
      body.passcode,
      body.actionScope,
      req.ip,
      req.headers?.['user-agent'],
    );
  }

  @Get('policy')
  async getPolicy(@Req() req: any) {
    return this.securityService.getPolicy(req.user?.companyId);
  }

  @Put('policy')
  async updatePolicy(@Req() req: any, @Body() body: any) {
    return this.securityService.updatePolicy(
      req.user?.companyId,
      req.user?.userId || req.user?.id,
      body,
    );
  }

  @Post('reset/initiate')
  async initiateReset(@Req() req: any, @Body() body: { targetUserId: string }) {
    return this.securityService.initiateReset(
      req.user?.companyId,
      body.targetUserId,
      req.user?.userId || req.user?.id,
    );
  }

  @Post('reset/complete')
  async completeReset(
    @Req() req: any,
    @Body() body: { resetCode: string; newPasscode: string },
  ) {
    return this.securityService.completeReset(
      req.user?.companyId,
      req.user?.userId || req.user?.id,
      body.resetCode,
      body.newPasscode,
    );
  }

  @Get('audit-logs')
  async getAuditLogs(@Req() req: any) {
    return this.securityService.getAuditLogs(req.user?.companyId);
  }

  @Get('audit-logs/verify')
  async verifyAuditChain(@Req() req: any) {
    return this.securityService.verifyAuditChain(req.user?.companyId);
  }

  @Get('unclassified')
  async getUnclassified(@Req() req: any) {
    return this.securityService.getUnclassifiedDocuments(req.user?.companyId);
  }

  @Get('report-denials')
  async getReportDenials(@Req() req: any) {
    return this.securityService.getReportDenials(req.user?.companyId);
  }
}
