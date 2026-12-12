import { Global, Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { SecurityController } from './security.controller';
import { SecurityService } from './security.service';
import { StepUpGuard } from './step-up.guard';
import { ConfidentialAccessService } from './confidential-access.service';
import { ConfidentialAccessGuard } from './confidential-access.guard';
import { ConfidentialMaskingInterceptor } from './confidential-masking.interceptor';

@Global()
@Module({
  imports: [
    JwtModule.register({
      secret: process.env.STEP_UP_JWT_SECRET || process.env.JWT_SECRET || 'dev-step-up-secret',
    }),
  ],
  controllers: [SecurityController],
  providers: [
    SecurityService,
    StepUpGuard,
    ConfidentialAccessService,
    ConfidentialAccessGuard,
    ConfidentialMaskingInterceptor,
    { provide: APP_GUARD, useExisting: StepUpGuard },
    { provide: APP_GUARD, useExisting: ConfidentialAccessGuard },
    { provide: APP_INTERCEPTOR, useExisting: ConfidentialMaskingInterceptor },
  ],
  exports: [SecurityService, StepUpGuard, ConfidentialAccessService, ConfidentialAccessGuard, ConfidentialMaskingInterceptor, JwtModule],
})
export class SecurityModule {}
