import { Controller, Get, Post, Body, Param, Delete, Put, UseGuards, UseInterceptors, UploadedFile, Req } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { UserRole } from '@prisma/client';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permissions } from '../auth/permissions.decorator';

@UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post('me/avatar')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }))
  async uploadMyAvatar(@Req() req: any, @UploadedFile() file: Express.Multer.File) {
    return this.usersService.updateAvatar(req.user.userId, file);
  }

  @Get('me/notifications')
  async getMyNotifications(@Req() req: any) {
    return this.usersService.getNotificationPreferences(req.user.userId);
  }

  @Put('me/notifications')
  async updateMyNotifications(
    @Req() req: any,
    @Body() dto: { platformAdminEmails?: boolean; promotionalEmails?: boolean; supportUpdateEmails?: boolean },
  ) {
    return this.usersService.updateNotificationPreferences(req.user.userId, dto);
  }

  @Permissions('users:read')
  @Get()
  async findAll() {
    return this.usersService.findAll();
  }

  @Permissions('users:create')
  @Post('invite')
  async inviteUser(@Body() dto: { email: string, name: string, role: UserRole, customRoleId?: string }) {
    return this.usersService.inviteUser(dto);
  }

  @Permissions('users:create')
  @Post('enterprise-create')
  async enterpriseCreateUser(@Body() dto: any) {
    return this.usersService.enterpriseCreateUser(dto);
  }

  @Permissions('users:update')
  @Put(':id/role')
  async updateUserRole(
    @Param('id') userId: string, 
    @Body() dto: { role: UserRole, customRoleId?: string }
  ) {
    return this.usersService.updateUserRole(userId, dto);
  }

  @Permissions('users:delete')
  @Delete(':id')
  async removeUser(@Param('id') userId: string) {
    return this.usersService.removeUser(userId);
  }
}
