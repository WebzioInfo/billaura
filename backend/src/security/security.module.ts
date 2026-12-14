import { InternalDataInterceptor } from './internal-data.interceptor';
import { Global, Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { SecurityController } from './security.controller';
import { SecurityService } from './security.service';
import { StepUpGuard } from './step-up.guard';
import { ConfidentialAccessService } from './confidential-access.service';
import { ConfidentialAccessGuard } from './confidential-access.guard';
import { ConfidentialMaskingInterceptor } from './confidential-masking.interceptor';
import { StripMaskedPlaceholderPipe } from './strip-masked-placeholder.pipe';
import { RoutePolicyGuard } from './route-policy.guard';
import { ConfidentialRecordService } from './confidential-record.service';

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
    ConfidentialRecordService,
    ConfidentialAccessGuard,
    RoutePolicyGuard,
    ConfidentialMaskingInterceptor,
    { provide: APP_GUARD, useExisting: StepUpGuard },
    { provide: APP_GUARD, useExisting: ConfidentialAccessGuard },
    { provide: APP_GUARD, useExisting: RoutePolicyGuard },
    { provide: APP_INTERCEPTOR, useClass: InternalDataInterceptor },
    { provide: APP_INTERCEPTOR, useExisting: ConfidentialMaskingInterceptor },
    { provide: APP_PIPE, useClass: StripMaskedPlaceholderPipe },
  ],
  exports: [SecurityService, StepUpGuard, ConfidentialAccessService, ConfidentialRecordService, ConfidentialAccessGuard, ConfidentialMaskingInterceptor, JwtModule],
})
export class SecurityModule {}
