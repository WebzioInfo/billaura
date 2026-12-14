import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CompanyContext } from '../common/context/company-context';
import { UserRole } from '@prisma/client';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) { }

  async findAll() {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) throw new ConflictException('Company context is required');

    return this.prisma.companyUser.findMany({
      where: { companyId },
      include: {
        user: {
          select: { id: true, name: true, email: true, isActive: true, emailVerified: true }
        },
        customRole: true,
      },
      orderBy: { user: { name: 'asc' } }
    });
  }

  async inviteUser(dto: { email: string, name: string, role: UserRole, customRoleId?: string }) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) throw new ConflictException('Company context is required');

    if (dto.role === 'SUPER_ADMIN') {
      throw new BadRequestException('Cannot invite a SUPER_ADMIN to a company');
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Check if user already exists globally
      let user = await tx.user.findUnique({ where: { email: dto.email }, select: { id: true } });

      if (!user) {
        // Generate a random temporary password
        const tempPassword = crypto.randomBytes(8).toString('hex');
        const salt = await bcrypt.genSalt();
        const passwordHash = await bcrypt.hash(tempPassword, salt);

        user = await tx.user.create({
          select: { id: true },
          data: {
            email: dto.email,
            name: dto.name,
            passwordHash,
            globalRole: 'ACCOUNTANT',
            emailVerified: true,
          }
        });
      }

      // 2. Check if they are already in this company
      const existingCompanyUser = await tx.companyUser.findUnique({
        where: {
          companyId_userId: {
            companyId,
            userId: user.id
          }
        }
      });

      if (existingCompanyUser) {
        throw new ConflictException('User is already part of this company');
      }

      // 3. Add to company
      const companyUser = await tx.companyUser.create({
        data: {
          companyId,
          userId: user.id,
          role: dto.role,
          customRoleId: dto.customRoleId || null
        },
        include: {
          user: { select: { id: true, name: true, email: true } },
          customRole: true
        }
      });

      return companyUser;
    });
  }

  async enterpriseCreateUser(dto: {
    email: string;
    fullName?: string;
    name?: string;
    role?: string;
    customRoleId?: string;
    password?: string;
  }) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) throw new ConflictException('Company context is required');

    const mappedRole: UserRole =
      dto.role === 'ADMIN' ? 'ADMIN' : 'ACCOUNTANT';

    const displayName = (dto.fullName || dto.name || dto.email).trim();

    return this.prisma.$transaction(async (tx) => {
      let user = await tx.user.findUnique({ where: { email: dto.email }, select: { id: true } });

      if (!user) {
        const rawPassword = dto.password && dto.password.length >= 8
          ? dto.password
          : crypto.randomBytes(8).toString('hex');
        const salt = await bcrypt.genSalt();
        const passwordHash = await bcrypt.hash(rawPassword, salt);

        user = await tx.user.create({
          select: { id: true },
          data: {
            email: dto.email,
            name: displayName,
            passwordHash,
            globalRole: mappedRole,
            emailVerified: true,
          },
        });
      }

      const existingCompanyUser = await tx.companyUser.findUnique({
        where: {
          companyId_userId: {
            companyId,
            userId: user.id,
          },
        },
      });

      if (existingCompanyUser) {
        throw new ConflictException('User is already part of this company');
      }

      return tx.companyUser.create({
        data: {
          companyId,
          userId: user.id,
          role: mappedRole,
          customRoleId: dto.customRoleId || null,
        },
        include: {
          user: { select: { id: true, name: true, email: true } },
          customRole: true,
        },
      });
    });
  }

  async updateUserRole(userId: string, dto: { role: UserRole, customRoleId?: string }) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) throw new ConflictException('Company context is required');

    const companyUser = await this.prisma.companyUser.findUnique({
      where: {
        companyId_userId: { companyId, userId }
      }
    });

    if (!companyUser) {
      throw new NotFoundException('User not found in this company');
    }

    if (dto.role === 'SUPER_ADMIN') {
      throw new BadRequestException('Cannot assign SUPER_ADMIN role');
    }

    return this.prisma.companyUser.update({
      where: {
        companyId_userId: { companyId, userId }
      },
      data: {
        role: dto.role,
        customRoleId: dto.customRoleId || null
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
        customRole: true
      }
    });
  }

  async removeUser(userId: string) {
    const companyId = CompanyContext.getCompanyId();
    if (!companyId) throw new ConflictException('Company context is required');

    const companyUser = await this.prisma.companyUser.findUnique({
      where: {
        companyId_userId: { companyId, userId }
      }
    });

    if (!companyUser) {
      throw new NotFoundException('User not found in this company');
    }

    // In a real app we'd verify the requesting user isn't removing themselves if they are the only admin

    await this.prisma.companyUser.delete({
      where: {
        companyId_userId: { companyId, userId }
      }
    });

    return { success: true };
  }

  async updateAvatar(userId: string, file: Express.Multer.File) {
    if (!userId) throw new BadRequestException('User ID is required');
    if (!file || !file.buffer) throw new BadRequestException('Avatar image file is required');
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.mimetype)) {
      throw new BadRequestException('Only JPEG, PNG, WebP, and GIF images are supported');
    }
    const avatarUrl = `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { avatarUrl },
      select: { id: true, avatarUrl: true },
    });
    return { success: true, data: updated };
  }

  async getNotificationPreferences(userId: string) {
    if (!userId) throw new BadRequestException('User ID is required');
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        platformAdminEmails: true,
        promotionalEmails: true,
        supportUpdateEmails: true,
      } as any,
    });
    if (!user) throw new NotFoundException('User not found');
    return { success: true, data: user };
  }

  async updateNotificationPreferences(
    userId: string,
    dto: { platformAdminEmails?: boolean; promotionalEmails?: boolean; supportUpdateEmails?: boolean },
  ) {
    if (!userId) throw new BadRequestException('User ID is required');
    const data: Record<string, boolean> = {};
    if (typeof dto.platformAdminEmails === 'boolean') data.platformAdminEmails = dto.platformAdminEmails;
    if (typeof dto.promotionalEmails === 'boolean') data.promotionalEmails = dto.promotionalEmails;
    if (typeof dto.supportUpdateEmails === 'boolean') data.supportUpdateEmails = dto.supportUpdateEmails;

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: data as any,
      select: {
        platformAdminEmails: true,
        promotionalEmails: true,
        supportUpdateEmails: true,
      } as any,
    });
    return { success: true, data: updated };
  }
}
