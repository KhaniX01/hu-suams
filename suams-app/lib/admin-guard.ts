// ============================================================
//  Shared Administrator guard — SUAMS
// ============================================================
//  Verifies the caller is signed in AND that the account is still an
//  active Administrator in the data store. The JWT alone is not trusted,
//  so a demoted or suspended admin loses access immediately instead of
//  keeping it until the token expires.
// ============================================================

import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { executeDB, readLocalDB } from '@/lib/db';

export async function requireAdmin(): Promise<
  { error: NextResponse; adminId?: undefined } | { error?: undefined; adminId: string }
> {
  const session = await auth();
  if (!session?.user) {
    return { error: NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 }) };
  }
  const { id, role } = session.user as { id?: string; role?: string };
  if (!id || role !== 'Admin') {
    return { error: NextResponse.json({ success: false, error: 'Forbidden: Administrator access required' }, { status: 403 }) };
  }

  const current = await executeDB(
    async () => prisma.user.findUnique({ where: { id }, select: { role: true, isActive: true } }),
    async () => {
      const db = await readLocalDB();
      const u = db.users?.find((x: { id: string }) => x.id === id);
      return u ? { role: u.role as string, isActive: u.isActive === true } : null;
    }
  );

  if (!current || current.role !== 'Admin' || !current.isActive) {
    return { error: NextResponse.json({ success: false, error: 'Forbidden: Administrator access required' }, { status: 403 }) };
  }
  return { adminId: id };
}
