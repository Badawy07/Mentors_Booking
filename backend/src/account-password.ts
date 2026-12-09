import { db } from './core.js';
import { accountEmail, accountPassword, hashPassword } from './modules/auth.js';

export async function updateAccountPassword(email: string, password: string) {
  const normalizedEmail = accountEmail.parse(email);
  accountPassword.parse(password);
  const user = await db.user.findUnique({ where: { email: normalizedEmail }, select: { id: true } });
  if (!user) return null;

  const hash = await hashPassword(password);
  return db.$transaction(async tx => {
    const updated = await tx.user.updateMany({
      where: { id: user.id, email: normalizedEmail },
      data: { password: hash },
    });
    if (updated.count === 0) return null;
    const revoked = await tx.session.deleteMany({ where: { userId: user.id } });
    return revoked.count;
  });
}
