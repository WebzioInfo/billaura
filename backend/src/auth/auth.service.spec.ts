import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { AuthService } from './auth.service';

describe('login without optional profile fields', () => {
  it('limits both failed and successful updates to the user id and signs tenant permissions', async () => {
    const password = randomUUID();
    const email = 'fixture@example.test';
    const user = {
      id: 'user', email, isActive: true, emailVerified: true, failedLoginAttempts: 0,
      passwordHash: await bcrypt.hash(password, 4), globalRole: 'ACCOUNTANT',
      companies: [{ companyId: 'tenant', role: 'ADMIN', company: { onboardingStep: 'COMPLETED' } }],
    };
    const db = {
      user: { findUnique: jest.fn().mockResolvedValue(user), update: jest.fn() },
      loginHistory: { create: jest.fn() },
    };
    const jwt = new JwtService({ secret: randomUUID() });
    const sessions = { createSession: jest.fn().mockResolvedValue(randomUUID()) };
    const service = new AuthService(db as any, jwt, sessions as any, {} as any);
    await expect(service.login({ email, password: randomUUID() })).rejects.toThrow('Invalid password');
    expect(sessions.createSession).not.toHaveBeenCalled();
    const login = await service.login({ email, password });
    expect(jwt.verify(login.accessToken)).toMatchObject({ sub: user.id, companyId: 'tenant', permissions: ['*'] });
    expect(db.user.update).toHaveBeenCalledTimes(2);
    for (const [query] of db.user.update.mock.calls) expect(query.select).toEqual({ id: true });
    expect(db.user.findUnique.mock.calls[0][0].select).not.toHaveProperty('avatarUrl');
  });
});
