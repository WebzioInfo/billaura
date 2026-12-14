import { Injectable, UnauthorizedException, ConflictException, BadRequestException, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../database/prisma.service';
import * as bcrypt from 'bcrypt';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { BusinessDetailsDto, TaxDetailsDto, BranchSetupDto, SubscriptionDto } from './dto/onboard.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { BusinessType } from '@prisma/client';
import { SessionService } from './session.service';
import { MailService } from '../mail/mail.service';
import * as crypto from 'crypto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly sessionService: SessionService,
    private readonly mailService: MailService,
  ) {}

  /**
   * Resolve permissions only when issuing a token, never on ordinary API
   * requests. This keeps route authorization fast while preserving custom-role
   * permissions in the signed access token.
   */
  private async resolvePermissions(
    companyId: string | null,
    roleId: string | null,
    globalRole: string,
    companyRole: string | null,
  ): Promise<string[]> {
    if (globalRole === 'SUPER_ADMIN' || companyRole === 'ADMIN') return ['*'];
    if (!companyId || !roleId) return [];

    const role = await this.prisma.role.findFirst({
      where: { id: roleId, companyId, deletedAt: null },
      include: { permissions: true },
    });
    return role?.permissions.map((permission) => `${permission.resource}:${permission.action}`) ?? [];
  }

  async validateUser(email: string, pass: string): Promise<any> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) return null;
    
    const isMatch = await bcrypt.compare(pass, user.passwordHash);
    if (isMatch) {
      const { passwordHash: _passwordHash, ...result } = user;
      return result;
    }
    return null;
  }

  async login(loginDto: LoginDto, userAgent?: string, ipAddress?: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: loginDto.email },
      select: {
        id: true,
        email: true,
        name: true,
        passwordHash: true,
        globalRole: true,
        isActive: true,
        lockoutUntil: true,
        failedLoginAttempts: true,
        emailVerified: true,
        companies: {
          select: {
            companyId: true,
            role: true,
            customRoleId: true,
            company: {
              select: { onboardingStep: true }
            }
          }
        }
      }
    });

    if (!user) {
      throw new UnauthorizedException('Invalid email address');
    }
    
    if (user.lockoutUntil && user.lockoutUntil > new Date()) {
      const remainingTime = Math.ceil((user.lockoutUntil.getTime() - Date.now()) / 60 / 1000);
      throw new UnauthorizedException(`Account is temporarily locked. Try again in ${remainingTime} minutes.`);
    }
    
    if (!user.isActive) {
      throw new UnauthorizedException('User account is disabled');
    }

    const isMatch = await bcrypt.compare(loginDto.password, user.passwordHash);

    if (!isMatch) {
      const attempts = user.failedLoginAttempts + 1;
      const data: any = { failedLoginAttempts: attempts };
      if (attempts >= 5) {
        data.lockoutUntil = new Date(Date.now() + 15 * 60 * 1000);
      }

      await this.prisma.user.update({ where: { id: user.id }, data, select: { id: true } });

      await this.prisma.loginHistory.create({
        data: { userId: user.id, ipAddress, userAgent, status: 'FAILED' },
      });

      throw new UnauthorizedException('Invalid password');
    }

    if (!user.emailVerified) {
      throw new UnauthorizedException('Email not verified. Please verify your OTP first.');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockoutUntil: null },
      select: { id: true },
    });

    await this.prisma.loginHistory.create({
      data: { userId: user.id, ipAddress, userAgent, status: 'SUCCESS' },
    });

    const firstCompanyUser = user.companies[0];
    const companyId = user.globalRole === 'SUPER_ADMIN' ? null : (firstCompanyUser?.companyId || null);
    const companyRole = user.globalRole === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : (firstCompanyUser?.role || null);
    const customRoleId = user.globalRole === 'SUPER_ADMIN' ? null : (firstCompanyUser?.customRoleId || null);
    const onboardingStep = user.globalRole === 'SUPER_ADMIN' ? 'COMPLETED' : (firstCompanyUser?.company?.onboardingStep || 'BUSINESS_DETAILS');
    const permissions = await this.resolvePermissions(companyId, customRoleId, user.globalRole, companyRole);

    const refreshToken = await this.sessionService.createSession(user.id, userAgent, ipAddress, companyId || undefined, loginDto.rememberMe);

    const payload = { 
      email: user.email, 
      sub: user.id, 
      companyId: companyId,
      tenantId: companyId, 
      role: companyRole,
      roleId: customRoleId,
      globalRole: user.globalRole,
      onboardingStep: onboardingStep,
      permissions,
    };

    const accessToken = this.jwtService.sign(payload);
    const accessTokenExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const refreshTokenExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    return {
      success: true,
      accessToken: accessToken,
      refreshToken: refreshToken,
      accessTokenExpiresAt,
      refreshTokenExpiresAt,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        companyId: companyId,
        tenantId: companyId,
        role: companyRole,
        globalRole: user.globalRole,
        onboardingStep: payload.onboardingStep,
      },
      tenant: companyId ? { id: companyId } : null,
      permissions,
    };
  }

  generateSecureOtp(): string {
    return crypto.randomInt(100000, 999999).toString();
  }

  async register(registerDto: RegisterDto) {
    const existingUser = await this.prisma.user.findUnique({ where: { email: registerDto.email } });
    if (existingUser) {
      throw new ConflictException('User already exists');
    }

    const salt = await bcrypt.genSalt();
    const passwordHash = await bcrypt.hash(registerDto.password, salt);

    const otp = this.generateSecureOtp();
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 mins expiry

    const otpHash = await bcrypt.hash(otp, salt);

    // Create the User first
    const user = await this.prisma.user.create({
      data: {
        email: registerDto.email,
        passwordHash,
        name: `${registerDto.firstName} ${registerDto.lastName}`,
        emailVerified: false,
        otpCode: otpHash,
        otpExpiresAt,
        globalRole: 'ADMIN',
      },
    });

    // Create the Company
    const company = await this.prisma.company.create({
      data: {
        companyName: `${registerDto.firstName}'s Enterprise`,
        onboardingStep: 'BUSINESS_DETAILS',
      }
    });

    // Link user to company in CompanyUser table
    await this.prisma.companyUser.create({
      data: {
        companyId: company.id,
        userId: user.id,
        role: 'ADMIN',
      }
    });

    // Send Verification Email
    await this.mailService.sendVerificationOtp(user.email, user.name, otp);

    return {
      message: 'Registration successful. Verification OTP sent.',
      email: user.email,
    };
  }

  async verifyEmail(verifyEmailDto: VerifyEmailDto) {
    const user = await this.prisma.user.findUnique({ 
      where: { email: verifyEmailDto.email },
      include: { companies: { include: { company: true } } }
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.emailVerified) {
      throw new BadRequestException('Email already verified');
    }

    if (!user.otpCode) {
      throw new BadRequestException('Invalid OTP code');
    }

    const isOtpValid = await bcrypt.compare(verifyEmailDto.otp, user.otpCode);
    if (!isOtpValid) {
      throw new BadRequestException('Invalid OTP code');
    }

    if (!user.otpExpiresAt || user.otpExpiresAt < new Date()) {
      throw new BadRequestException('OTP code has expired');
    }

    // Mark verified
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerified: true,
        otpCode: null,
        otpExpiresAt: null,
      }
    });

    // Get the first linked company
    const firstCompanyUser = user.companies[0];
    const companyId = user.globalRole === 'SUPER_ADMIN' ? null : (firstCompanyUser?.companyId || null);
    const companyRole = user.globalRole === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : (firstCompanyUser?.role || null);
    const customRoleId = user.globalRole === 'SUPER_ADMIN' ? null : (firstCompanyUser?.customRoleId || null);
    const onboardingStep = user.globalRole === 'SUPER_ADMIN' ? 'COMPLETED' : (firstCompanyUser?.company?.onboardingStep || 'BUSINESS_DETAILS');
    const permissions = await this.resolvePermissions(companyId, customRoleId, user.globalRole, companyRole);

    // Create session & refresh token with companyId
    const refreshToken = await this.sessionService.createSession(user.id, undefined, undefined, companyId || undefined);

    // Sign first token
    const payload = { 
      email: user.email, 
      sub: user.id, 
      companyId: companyId,
      tenantId: companyId, // legacy support
      role: companyRole,
      roleId: customRoleId,
      globalRole: user.globalRole,
      onboardingStep,
      permissions,
    };

    const accessToken = this.jwtService.sign(payload);
    const accessTokenExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const refreshTokenExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    return {
      success: true,
      accessToken: accessToken,
      refreshToken: refreshToken,
      accessTokenExpiresAt,
      refreshTokenExpiresAt,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        companyId,
        tenantId: companyId,
        role: companyRole,
        globalRole: user.globalRole,
        onboardingStep,
      },
      tenant: companyId ? { id: companyId } : null,
      permissions,
    };
  }

  async refreshTokens(refreshToken: string, userAgent?: string, ipAddress?: string) {
    const { newRefreshToken, userId, companyId } = await this.sessionService.rotateSession(refreshToken, userAgent, ipAddress);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { companies: { include: { company: true } } },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid session owner');
    }

    const activeCompanyUser = user.companies.find(c => c.companyId === companyId) || user.companies[0];
    const activeCompanyId = user.globalRole === 'SUPER_ADMIN' ? null : (activeCompanyUser?.companyId || null);
    const companyRole = user.globalRole === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : (activeCompanyUser?.role || null);
    const customRoleId = user.globalRole === 'SUPER_ADMIN' ? null : (activeCompanyUser?.customRoleId || null);
    const onboardingStep = user.globalRole === 'SUPER_ADMIN' ? 'COMPLETED' : (activeCompanyUser?.company?.onboardingStep || 'BUSINESS_DETAILS');
    const permissions = await this.resolvePermissions(activeCompanyId, customRoleId, user.globalRole, companyRole);

    const payload = { 
      email: user.email, 
      sub: user.id, 
      companyId: activeCompanyId,
      tenantId: activeCompanyId,
      role: companyRole,
      roleId: customRoleId,
      globalRole: user.globalRole,
      onboardingStep,
      permissions,
    };

    const accessToken = this.jwtService.sign(payload);
    const accessTokenExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const refreshTokenExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    return {
      success: true,
      accessToken: accessToken,
      refreshToken: newRefreshToken, // rotated
      accessTokenExpiresAt,
      refreshTokenExpiresAt,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        companyId: activeCompanyId,
        tenantId: activeCompanyId,
        role: companyRole,
        globalRole: user.globalRole,
        onboardingStep,
      },
      tenant: activeCompanyId ? { id: activeCompanyId } : null,
      permissions,
    };
  }

  async onboardBusinessDetails(companyId: string, dto: BusinessDetailsDto) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw new NotFoundException('Company not found');

    let mappedType: BusinessType = 'TRADING';
    const typeStr = dto.businessType.toLowerCase();

    if (typeStr.includes('saas') || typeStr.includes('software')) {
      mappedType = 'SERVICE';
    } else if (typeStr.includes('manufacturing') || typeStr.includes('production')) {
      mappedType = 'MANUFACTURING';
    } else if (typeStr.includes('retail') || typeStr.includes('e-commerce') || typeStr.includes('commerce')) {
      mappedType = 'RETAIL';
    } else if (typeStr.includes('service') || typeStr.includes('professional')) {
      mappedType = 'SERVICE';
    } else if (typeStr.includes('logistics') || typeStr.includes('warehouse') || typeStr.includes('warehousing')) {
      mappedType = 'TRADING';
    } else {
      const upper = dto.businessType.toUpperCase();
      if (['TRADING', 'RETAIL', 'WHOLESALE', 'MANUFACTURING', 'SERVICE', 'MIXED'].includes(upper)) {
        mappedType = upper as BusinessType;
      }
    }

    const updated = await this.prisma.company.update({
      where: { id: companyId },
      data: {
        companyName: dto.companyName,
        businessType: mappedType,
        onboardingStep: 'TAX_DETAILS',
      }
    });

    return { onboardingStep: updated.onboardingStep };
  }

  async onboardTaxDetails(companyId: string, dto: TaxDetailsDto) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw new NotFoundException('Company not found');

    let inferredPan = dto.pan;
    const primaryGstin = dto.gstin || dto.taxNumber;
    
    // Automatically infer PAN from GSTIN if not explicitly provided
    if (!inferredPan && primaryGstin && primaryGstin.length === 15) {
      inferredPan = primaryGstin.substring(2, 12);
    }

    const updated = await this.prisma.company.update({
      where: { id: companyId },
      data: {
        gstin: primaryGstin,
        pan: inferredPan,
        tan: dto.tan,
        msme: dto.msme,
        onboardingStep: 'BRANCH_SETUP',
      }
    });

    return { onboardingStep: updated.onboardingStep };
  }

  async onboardBranchSetup(companyId: string, dto: BranchSetupDto) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw new NotFoundException('Company not found');

    const updated = await this.prisma.company.update({
      where: { id: companyId },
      data: {
        currency: dto.currency,
        onboardingStep: 'SUBSCRIPTION',
      }
    });

    // Create a Branch
    await this.prisma.branch.upsert({
      where: {
        companyId_name: {
          companyId: companyId,
          name: dto.branchName,
        }
      },
      update: {},
      create: {
        companyId: companyId,
        name: dto.branchName,
        isDefault: true,
      }
    });

    // Create default financial year
    const startYear = new Date(dto.fiscalYearStart).getFullYear();
    const endYear = new Date(dto.fiscalYearEnd).getFullYear();
    const fyName = `FY-${startYear}-${endYear}`;

    await this.prisma.financialYear.upsert({
      where: {
        companyId_name: {
          companyId: companyId,
          name: fyName,
        }
      },
      update: {},
      create: {
        companyId: companyId,
        name: fyName,
        startDate: new Date(dto.fiscalYearStart),
        endDate: new Date(dto.fiscalYearEnd),
        isActive: true,
      }
    });

    // Create a default Warehouse
    await this.prisma.warehouse.upsert({
      where: {
        companyId_name: {
          companyId: companyId,
          name: 'Main Warehouse',
        }
      },
      update: {},
      create: {
        companyId: companyId,
        name: 'Main Warehouse',
        isDefault: true,
      }
    });

    return { onboardingStep: updated.onboardingStep };
  }

  async onboardSubscription(companyId: string, _dto: SubscriptionDto) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw new NotFoundException('Company not found');

    const updated = await this.prisma.company.update({
      where: { id: companyId },
      data: {
        status: 'ACTIVE',
        onboardingStep: 'COMPLETED',
      }
    });

    return { onboardingStep: updated.onboardingStep };
  }

  async getOnboardingStatus(companyId: string) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw new NotFoundException('Company not found');
    return { onboardingStep: company.onboardingStep };
  }

  async getProfileWithCompany(userId: string, tenantId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, globalRole: true, emailVerified: true },
    });
    // During rolling upgrades, an absent JSON key resolves to null on pre-profile schemas.
    const [profile] = await this.prisma.$queryRaw<Array<{ avatarUrl: string | null }>>`
      SELECT to_jsonb(u) ->> 'avatarUrl' AS "avatarUrl" FROM public.users u WHERE u.id = ${userId}
    `;
    const company = await this.prisma.company.findUnique({
      where: { id: tenantId },
      include: { settings: true },
    });
    return {
      ...user,
      avatarUrl: profile?.avatarUrl ?? null,
      companyId: tenantId,
      company,
    };
  }

  async updateCompany(companyId: string, data: UpdateCompanyDto, logoUrl?: string | null) {
    const effectiveLogo = logoUrl !== undefined ? logoUrl : (data.logo !== undefined ? data.logo : data.logoBase64);

    const settingsPayload: Record<string, any> = {};
    if (effectiveLogo !== undefined) settingsPayload.logoBase64 = effectiveLogo;
    if (data.invoiceConfig !== undefined) settingsPayload.invoiceSettings = data.invoiceConfig;

    const hasSettingsUpdate = Object.keys(settingsPayload).length > 0;

    return this.prisma.company.update({
      where: { id: companyId },
      data: {
        ...(effectiveLogo !== undefined && { logo: effectiveLogo }),
        ...(data.companyName !== undefined && { companyName: data.companyName }),
        ...(data.legalName !== undefined && { legalName: data.legalName }),
        ...(data.gstin !== undefined && { gstin: data.gstin }),
        ...(data.pan !== undefined && { pan: data.pan }),
        ...(data.email !== undefined && { email: data.email }),
        ...(data.phone !== undefined && { phone: data.phone }),
        ...(data.address !== undefined && { address: data.address }),
        ...(data.pinCode !== undefined && { pinCode: data.pinCode }),
        ...(data.state !== undefined && { state: data.state }),
        ...(data.country !== undefined && { country: data.country }),
        ...(data.currency !== undefined && { currency: data.currency }),
        ...(hasSettingsUpdate && {
          settings: {
            upsert: {
              create: settingsPayload,
              update: settingsPayload,
            },
          },
        }),
      },
      include: { settings: true },
    });
  }


  async resendVerificationOtp(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) throw new NotFoundException('User not found');
    if (user.emailVerified) throw new BadRequestException('Email already verified');

    if (user.otpExpiresAt) {
      const lastGenerated = user.otpExpiresAt.getTime() - 10 * 60 * 1000;
      const secondsElapsed = (Date.now() - lastGenerated) / 1000;
      if (secondsElapsed < 60) {
        throw new BadRequestException(`Resend cooldown active. Please wait ${Math.ceil(60 - secondsElapsed)} seconds.`);
      }
    }

    const newOtp = this.generateSecureOtp();
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const salt = await bcrypt.genSalt();
    const otpHash = await bcrypt.hash(newOtp, salt);

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        otpCode: otpHash,
        otpExpiresAt,
      },
    });

    await this.mailService.sendVerificationOtp(user.email, user.name, newOtp);

    return { success: true, message: 'New verification OTP sent.' };
  }

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.otpExpiresAt) {
      const lastGenerated = user.otpExpiresAt.getTime() - 10 * 60 * 1000;
      const secondsElapsed = (Date.now() - lastGenerated) / 1000;
      if (secondsElapsed < 60) {
        throw new BadRequestException(`Resend cooldown active. Please wait ${Math.ceil(60 - secondsElapsed)} seconds.`);
      }
    }

    const otp = this.generateSecureOtp();
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const salt = await bcrypt.genSalt();
    const otpHash = await bcrypt.hash(otp, salt);

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        otpCode: otpHash,
        otpExpiresAt,
      },
    });

    await this.mailService.sendResetPasswordOtp(user.email, user.name, otp);

    return { success: true, message: 'Password recovery OTP sent.' };
  }

  async verifyResetOtp(email: string, otp: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) throw new NotFoundException('User not found');
    
    if (!user.otpCode) {
      throw new BadRequestException('Invalid OTP code');
    }
    const isOtpValid = await bcrypt.compare(otp, user.otpCode);
    if (!isOtpValid) {
      throw new BadRequestException('Invalid OTP code');
    }
    if (!user.otpExpiresAt || user.otpExpiresAt < new Date()) {
      throw new BadRequestException('OTP code has expired');
    }

    return { success: true, message: 'OTP verified successfully' };
  }

  async resetPassword(passwordDto: ResetPasswordDto) {
    const { email, otp, password } = passwordDto;

    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) throw new NotFoundException('User not found');

    if (!user.otpCode || !(await bcrypt.compare(otp, user.otpCode))) {
      throw new BadRequestException('Invalid OTP code');
    }
    if (!user.otpExpiresAt || user.otpExpiresAt < new Date()) {
      throw new BadRequestException('OTP code has expired');
    }

    const salt = await bcrypt.genSalt();
    const passwordHash = await bcrypt.hash(password, salt);

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        otpCode: null,
        otpExpiresAt: null,
      },
    });

    await this.sessionService.revokeAllSessions(user.id);

    return { success: true, message: 'Password reset successfully' };
  }
}
