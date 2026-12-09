import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, expect, it } from 'vitest';
import { updateAccountPassword } from '../src/account-password.js';
import { app } from '../src/app.js';
import { db } from '../src/core.js';
import { hashPassword } from '../src/modules/auth.js';

afterAll(() => db.$disconnect());

it('changes only the selected password and revokes only that account’s sessions', async () => {
  const email = `password-${randomUUID()}@mentors.test`;
  const otherEmail = `other-${email}`;
  const oldPassword = randomUUID();
  const newPassword = randomUUID().slice(0, 8);
  const oldHash = await hashPassword(oldPassword);
  const accounts = [email, otherEmail].map(email => ({ email, name: 'Password test', password: oldHash }));
  const login = (email: string, password: string) => request(app).post('/api/auth/login').send({ email, password });
  await db.user.createMany({ data: accounts });
  try {
    const target = request.agent(app);
    const other = request.agent(app);
    await target.post('/api/auth/login').send({ email, password: oldPassword }).expect(200);
    await other.post('/api/auth/login').send({ email: otherEmail, password: oldPassword }).expect(200);

    await expect(updateAccountPassword(email, newPassword.slice(0, 7))).rejects.toThrow();
    await expect(updateAccountPassword(`missing-${email}`, newPassword)).resolves.toBeNull();
    expect(await db.user.findUniqueOrThrow({ where: { email } })).toMatchObject({ password: oldHash });
    expect((await target.get('/api/auth/me').expect(200)).body).toMatchObject({ email });

    const original = await db.user.findUniqueOrThrow({ where: { email } });
    await expect(updateAccountPassword(email.toUpperCase(), newPassword)).resolves.toBe(1);
    const updated = await db.user.findUniqueOrThrow({ where: { email } });
    expect(updated).toEqual({ ...original, password: await hashPassword(newPassword, updated.password.split(':')[0]) });
    expect((await target.get('/api/auth/me').expect(200)).body).toBeNull();
    expect((await other.get('/api/auth/me').expect(200)).body).toMatchObject({ email: otherEmail });
    expect(await db.user.findUniqueOrThrow({ where: { email: otherEmail } })).toMatchObject({ password: oldHash });
    await login(email, oldPassword).expect(401);
    await login(email, newPassword).expect(200);
  } finally {
    await db.user.deleteMany({ where: { email: { in: [email, otherEmail] } } });
  }
});
