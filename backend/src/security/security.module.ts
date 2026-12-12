import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { SecurityController } from './security.controller';
import { SecurityService } from './security.service';
import { StepUpGuard } from './step-up.guard';
import { ConfidentialAccessService } from './confidential-access.service';
import { ConfidentialAccessGuard } from './confidential-access.guard';

@Global()
@Module({
  imports: [
    JwtModule.register({
      secret: process.env.STEP_UP_JWT_SECRET || process.env.JWT_SECRET || 'dev-step-up-secret',
    }),
  ],
  controllers: [SecurityController],
  providers: [SecurityService, StepUpGuard, ConfidentialAccessService, ConfidentialAccessGuard],
  exports: [SecurityService, StepUpGuard, ConfidentialAccessService, ConfidentialAccessGuard, JwtModule],
})
export class SecurityModule {}
