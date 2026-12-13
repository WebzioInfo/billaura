import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  Get,
  Delete,
  UseGuards,
  Request,
  Headers,
  Ip,
  Param,
  Patch,
  UnauthorizedException,
  BadRequestException,
  Res,
  Req,
  UseInterceptors,
  UploadedFile,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Response, Request as ExpressRequest } from "express";
import { Throttle } from "@nestjs/throttler";
import { AuthService } from "./auth.service";
import { SessionService } from "./session.service";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";
import { VerifyEmailDto } from "./dto/verify-email.dto";
import {
  BusinessDetailsDto,
  TaxDetailsDto,
  BranchSetupDto,
  SubscriptionDto,
} from "./dto/onboard.dto";
import { UpdateCompanyDto } from "./dto/update-company.dto";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { TenantGuard } from "../common/guards/tenant.guard";
import { ResetPasswordDto } from "./dto/reset-password.dto";
import { RefreshTokenDto } from "./dto/refresh.dto";
import { ConfigService } from "@nestjs/config";
import { CloudinaryStorageService } from "../storage/cloudinary-storage.service";
import { validateImageFile, UploadedMulterFile } from "../common/utils/file-validation.util";

@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sessionService: SessionService,
    private readonly configService: ConfigService,
    private readonly cloudinaryStorageService: CloudinaryStorageService,
  ) {}

  private getCookie(request: ExpressRequest, name: string): string | undefined {
    const prefix = `${name}=`;
    const cookie = request.headers.cookie?.split(";").map((value) => value.trim()).find((value) => value.startsWith(prefix));
    return cookie ? decodeURIComponent(cookie.slice(prefix.length)) : undefined;
  }

  private setSessionCookies(response: Response, refreshToken: string): string {
    const isProduction = this.configService.get<string>("NODE_ENV") === "production";
    const domain = this.configService.get<string>("COOKIE_DOMAIN") || undefined;
    const authPath = `/${this.configService.getOrThrow<string>("API_PREFIX")}/auth`;
    
    // Refresh token is locked to auth endpoint path for security
    response.cookie("ba_refresh", refreshToken, {
      secure: isProduction,
      sameSite: "lax" as const,
      path: authPath,
      domain,
      maxAge: 30 * 24 * 60 * 60 * 1000,
      httpOnly: true
    });
    
    // CSRF token is set on root path so frontend JavaScript can read it
    const csrfToken = require("crypto").randomBytes(32).toString("hex");
    response.cookie("ba_csrf", csrfToken, {
      secure: isProduction,
      sameSite: "lax" as const,
      path: "/",
      domain,
      maxAge: 30 * 24 * 60 * 60 * 1000,
      httpOnly: false
    });
    return csrfToken;
  }

  private clearSessionCookies(response: Response): void {
    const domain = this.configService.get<string>("COOKIE_DOMAIN") || undefined;
    const authPath = `/${this.configService.getOrThrow<string>("API_PREFIX")}/auth`;
    response.clearCookie("ba_refresh", { path: authPath, domain });
    response.clearCookie("ba_csrf", { path: "/", domain });
  }

  private assertCsrf(request: ExpressRequest): void {
    const cookieToken = this.getCookie(request, "ba_csrf");
    const headerToken = request.headers["x-csrf-token"];
    if (!cookieToken || typeof headerToken !== "string" || cookieToken !== headerToken) {
      throw new BadRequestException("Invalid session request");
    }
  }

  @Post("login")
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() loginDto: LoginDto,
    @Headers("user-agent") userAgent: string,
    @Ip() ip: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const safeUserAgent = userAgent ? userAgent.substring(0, 190) : undefined;
    const safeIp = ip ? ip.substring(0, 45) : undefined;
    const result = await this.authService.login(loginDto, safeUserAgent, safeIp);
    const csrfToken = this.setSessionCookies(response, result.refreshToken);
    return { ...result, csrfToken };
  }

  @Post("register")
  async register(@Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto);
  }

  @Post("verify-email")
  @HttpCode(HttpStatus.OK)
  async verifyEmail(@Body() verifyEmailDto: VerifyEmailDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.authService.verifyEmail(verifyEmailDto);
    const csrfToken = this.setSessionCookies(response, result.refreshToken);
    return { ...result, csrfToken };
  }

  @Post("refresh")
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() request: ExpressRequest,
    @Body() body: RefreshTokenDto,
    @Headers("user-agent") userAgent: string,
    @Ip() ip: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    // If refresh token is not passed explicitly in body (i.e. relying on ambient cookie), enforce CSRF validation
    if (!body.refreshToken) {
      this.assertCsrf(request);
    }
    
    // Accept refresh token from body OR cookie
    const refreshToken = body.refreshToken || this.getCookie(request, "ba_refresh");
    if (!refreshToken) {
      throw new UnauthorizedException("No refresh token provided");
    }
    const safeUserAgent = userAgent ? userAgent.substring(0, 190) : undefined;
    const safeIp = ip ? ip.substring(0, 45) : undefined;
    const result = await this.authService.refreshTokens(refreshToken, safeUserAgent, safeIp);
    const csrfToken = this.setSessionCookies(response, result.refreshToken);
    return { ...result, csrfToken };
  }

  @UseGuards(JwtAuthGuard)
  @Post("logout")
  @HttpCode(HttpStatus.OK)
  async logout(@Req() request: ExpressRequest, @Res({ passthrough: true }) response: Response) {
    try {
      this.assertCsrf(request);
    } catch {
      // Allow logout to proceed even if CSRF token is absent or mismatched
    }
    const refreshToken = this.getCookie(request, "ba_refresh");
    if (refreshToken) {
      await this.sessionService.revokeSessionByToken(refreshToken);
    }
    this.clearSessionCookies(response);
    return { success: true, message: "Session ended" };
  }

  @UseGuards(JwtAuthGuard)
  @Post("logout-all")
  @HttpCode(HttpStatus.OK)
  async logoutAll(@Request() req: any) {
    await this.sessionService.revokeAllSessions(req.user.userId);
    return {
      success: true,
      message: "Logged out from all devices successfully",
    };
  }

  @UseGuards(JwtAuthGuard)
  @Get("sessions")
  async listSessions(@Request() req: any) {
    return this.sessionService.listActiveSessions(req.user.userId);
  }

  @UseGuards(JwtAuthGuard)
  @Delete("sessions/revoke/:id")
  async revokeSession(@Request() req: any, @Param("id") sessionId: string) {
    await this.sessionService.revokeSessionById(req.user.userId, sessionId);
    return { success: true, message: "Device session revoked" };
  }

  @UseGuards(JwtAuthGuard, TenantGuard)
  @Post("onboard/business")
  @HttpCode(HttpStatus.OK)
  async onboardBusiness(@Request() req: any, @Body() dto: BusinessDetailsDto) {
    return this.authService.onboardBusinessDetails(req.user.companyId || req.user.tenantId, dto);
  }

  @UseGuards(JwtAuthGuard, TenantGuard)
  @Post("onboard/tax")
  @HttpCode(HttpStatus.OK)
  async onboardTax(@Request() req: any, @Body() dto: TaxDetailsDto) {
    return this.authService.onboardTaxDetails(req.user.companyId || req.user.tenantId, dto);
  }

  @UseGuards(JwtAuthGuard, TenantGuard)
  @Post("onboard/branch")
  @HttpCode(HttpStatus.OK)
  async onboardBranch(@Request() req: any, @Body() dto: BranchSetupDto) {
    return this.authService.onboardBranchSetup(req.user.companyId || req.user.tenantId, dto);
  }

  @UseGuards(JwtAuthGuard, TenantGuard)
  @Post("onboard/subscription")
  @HttpCode(HttpStatus.OK)
  async onboardSubscription(@Request() req: any, @Body() dto: SubscriptionDto) {
    return this.authService.onboardSubscription(req.user.companyId || req.user.tenantId, dto);
  }

  @UseGuards(JwtAuthGuard, TenantGuard)
  @Get("onboard/status")
  async getOnboardStatus(@Request() req: any) {
    return this.authService.getOnboardingStatus(req.user.companyId || req.user.tenantId);
  }

  @UseGuards(JwtAuthGuard, TenantGuard)
  @Get("me")
  async getProfile(@Request() req: any) {
    return this.authService.getProfileWithCompany(
      req.user.userId,
      req.user.companyId || req.user.tenantId,
    );
  }

  @UseGuards(JwtAuthGuard, TenantGuard)
  @Patch("company")
  @UseInterceptors(FileInterceptor("logo", { limits: { fileSize: 5 * 1024 * 1024 } }))
  async updateCompany(
    @Request() req: any,
    @Body() dto: UpdateCompanyDto,
    @UploadedFile() file?: UploadedMulterFile,
  ) {
    const companyId = req.user.companyId || req.user.tenantId;
    if (!companyId) {
      throw new BadRequestException("Authenticated company context is required");
    }

    let logoUrl: string | null | undefined = undefined;

    if (file) {
      validateImageFile(file);
      logoUrl = await this.cloudinaryStorageService.uploadCompanyLogo(
        companyId,
        file.buffer,
        file.mimetype,
      );
    } else if (dto.removeLogo === true || dto.removeLogo === "true") {
      logoUrl = null;
    }

    return this.authService.updateCompany(companyId, dto, logoUrl);
  }

  @Post("resend-otp")
  @HttpCode(HttpStatus.OK)
  async resendOtp(@Body("email") email: string) {
    return this.authService.resendVerificationOtp(email);
  }

  @Post("forgot-password")
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body("email") email: string) {
    return this.authService.forgotPassword(email);
  }

  @Post("verify-reset-otp")
  @HttpCode(HttpStatus.OK)
  async verifyResetOtp(@Body("email") email: string, @Body("otp") otp: string) {
    return this.authService.verifyResetOtp(email, otp);
  }

  @Post("reset-password")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }
}
