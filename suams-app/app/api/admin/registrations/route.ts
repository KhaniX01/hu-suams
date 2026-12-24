// ============================================================
//  Admin Registration Approval API
//  GET  /api/admin/registrations?status=pending|rejected|all
//  POST /api/admin/registrations   { userId, action: 'approve'|'reject', reason? }
// ============================================================
//
//  Registration requests are the `users` rows created by
//  POST /api/auth/register with isActive=false (Teacher / official roles).
//  No schema change: the decision history lives in the existing audit log
//  (Create -> AdminApprove | AdminReject), from which status is derived:
//    isActive=true                                  -> approved
//    inactive, latest event is a non-public Create  -> pending
//    inactive, latest event is AdminReject          -> rejected
//    anything else inactive                         -> suspended (not a request)
//
//  SECURITY:
//  - Admin-only (re-verified against the data store, see admin-guard).
//  - Only PENDING requests can be decided; repeat/late decisions get 409.
//  - Approve grants exactly the role the user registered with; role is never
//    taken from the request body.
//  - Rejected accounts stay inactive, so authorize() refuses their login.
// ============================================================

import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { executeDB, readLocalDB, writeLocalDB } from '@/lib/db';
import { requireAdmin } from '@/lib/admin-guard';

type RegStatus = 'pending' | 'rejected' | 'approved' | 'suspended';
interface AuditEvt { action: string; newValue?: string | null; createdAt: Date | string }

const DECISION_ACTIONS = new Set(['Create', 'AdminApprove', 'AdminReject', 'AdminUpdate', 'AdminDeactivate']);

function deriveStatus(isActive: boolean, events: AuditEvt[]): RegStatus {
  if (isActive) return 'approved';
  const relevant = events
    .filter((e) => DECISION_ACTIONS.has(e.action))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const last = relevant[relevant.length - 1];
  if (!last) return 'suspended';
  if (last.action === 'AdminReject') return 'rejected';
  if (last.action === 'Create') {
    try {
      const cls = JSON.parse(last.newValue || '{}').registrationClass;
      if (cls === 'official' || cls === 'teacher') return 'pending';
    } catch { /* fall through */ }
  }
  return 'suspended';
}

const SAFE_SELECT = {
  id: true, fullName: true, email: true, universityId: true, cnic: true,
  mobileNumber: true, gender: true, role: true, isActive: true,
  createdAt: true, facultyId: true, departmentId: true,
};

// Loads all inactive users with their derived registration status.
async function loadInactive() {
  return executeDB(
    async () => {
      const users = await prisma.user.findMany({ where: { isActive: false }, select: SAFE_SELECT, orderBy: { createdAt: 'desc' } });
      const logs = users.length
        ? await prisma.auditLog.findMany({
            where: { resource: 'users', resourceId: { in: users.map((u) => u.id) } },
            select: { resourceId: true, action: true, newValue: true, createdAt: true },
          })
        : [];
      return users.map((u) => ({
        ...u,
        registrationStatus: deriveStatus(false, logs.filter((l) => l.resourceId === u.id)),
      }));
    },
    async () => {
      const db = await readLocalDB();
      const logs: any[] = db.auditLogs || [];
      return (db.users || [])
        .filter((u: any) => u.isActive !== true)
        .map((u: any) => {
          const safe: Record<string, unknown> = {};
          for (const k of Object.keys(SAFE_SELECT)) safe[k] = u[k] ?? null;
          return {
            ...safe,
            registrationStatus: deriveStatus(false, logs.filter((l) => l.resource === 'users' && l.resourceId === u.id)),
          };
        })
        .sort((a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    }
  );
}

// ── GET ──────────────────────────────────────────────────────────────────────
export async function GET(req: NextRequest) {
  try {
    const guard = await requireAdmin();
    if (guard.error) return guard.error;

    const status = req.nextUrl.searchParams.get('status') || 'pending';
    const all = await loadInactive();
    const data = all.filter((u: any) =>
      status === 'all' ? u.registrationStatus === 'pending' || u.registrationStatus === 'rejected'
        : u.registrationStatus === status
    );
    return NextResponse.json({ success: true, data, meta: { total: data.length } });
  } catch (error) {
    console.error('[ADMIN_REGISTRATIONS_GET]', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

// executeDB treats any throw as a DB outage and falls back to the local store.
// Business-rule errors must therefore be returned as values, not thrown through it.
async function guarded<T>(fn: () => Promise<T>): Promise<T | { httpError: HttpError }> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof HttpError) return { httpError: e };
    throw e;
  }
}

// ── POST ─────────────────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    const guard = await requireAdmin();
    if (guard.error) return guard.error;
    const adminId = guard.adminId;

    const body = await req.json().catch(() => null);
    const userId = typeof body?.userId === 'string' ? body.userId : '';
    const action = body?.action;
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
    if (!userId || (action !== 'approve' && action !== 'reject')) {
      return NextResponse.json({ success: false, error: 'userId and action (approve|reject) are required' }, { status: 400 });
    }
    const approve = action === 'approve';
    const ip = req.headers.get('x-forwarded-for') ?? 'unknown';
    const auditAction = approve ? 'AdminApprove' : 'AdminReject';
    const note = {
      title: approve ? 'Registration Approved' : 'Registration Rejected',
      message: approve
        ? 'Your registration has been approved by the administrator. You can now sign in.'
        : `Your registration request was rejected by the administrator.${reason ? ' Reason: ' + reason : ''}`,
    };

    const outcome = await executeDB(
      () => guarded(async () => {
        const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, role: true, isActive: true } });
        if (!user) throw new HttpError(404, 'User not found');
        const logs = await prisma.auditLog.findMany({
          where: { resource: 'users', resourceId: userId },
          select: { action: true, newValue: true, createdAt: true },
        });
        if (deriveStatus(user.isActive, logs) !== 'pending') {
          throw new HttpError(409, 'This registration is not pending (already decided or not a registration request)');
        }
        if (approve) {
          // Guarded write: only flips a still-inactive row, so a concurrent duplicate approve is a no-op.
          const upd = await prisma.user.updateMany({ where: { id: userId, isActive: false }, data: { isActive: true, isEmailVerified: true } });
          if (upd.count === 0) throw new HttpError(409, 'This registration was already processed');
        }
        await prisma.auditLog.create({
          data: {
            userId: adminId, action: auditAction, resource: 'users', resourceId: userId,
            oldValue: JSON.stringify({ email: user.email, role: user.role, isActive: false }),
            newValue: JSON.stringify({ isActive: approve, role: user.role, reason: reason || undefined, decidedBy: adminId }),
            ipAddress: ip,
          },
        });
        await prisma.notification.create({ data: { userId, type: 'SystemAlert', ...note } }).catch(() => {});
        return { id: user.id, email: user.email, role: user.role, isActive: approve };
      }),
      () => guarded(async () => {
        const db = await readLocalDB();
        const idx = (db.users || []).findIndex((u: any) => u.id === userId);
        if (idx === -1) throw new HttpError(404, 'User not found');
        const user = db.users[idx];
        const logs = (db.auditLogs || []).filter((l: any) => l.resource === 'users' && l.resourceId === userId);
        if (deriveStatus(user.isActive === true, logs) !== 'pending') {
          throw new HttpError(409, 'This registration is not pending (already decided or not a registration request)');
        }
        const now = new Date().toISOString();
        if (approve) {
          user.isActive = true;
          user.isEmailVerified = true;
          user.updatedAt = now;
        }
        db.auditLogs = db.auditLogs || [];
        db.auditLogs.push({
          id: 'audit-' + Math.random().toString(36).slice(2, 11),
          userId: adminId, action: auditAction, resource: 'users', resourceId: userId,
          oldValue: JSON.stringify({ email: user.email, role: user.role, isActive: false }),
          newValue: JSON.stringify({ isActive: approve, role: user.role, reason: reason || undefined, decidedBy: adminId }),
          createdAt: now,
        });
        db.notifications = db.notifications || [];
        db.notifications.push({ id: 'notif-' + Math.random().toString(36).slice(2, 11), userId, type: 'SystemAlert', ...note, isRead: false, createdAt: now });
        const ok = await writeLocalDB(db);
        if (!ok) throw new HttpError(500, 'Failed to persist decision');
        return { id: user.id, email: user.email, role: user.role, isActive: approve };
      })
    );
    if ('httpError' in outcome) throw outcome.httpError;
    const result = outcome;

    return NextResponse.json({
      success: true,
      data: { ...result, registrationStatus: approve ? 'approved' : 'rejected' },
      message: approve ? 'Registration approved. The account is now active.' : 'Registration rejected.',
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    console.error('[ADMIN_REGISTRATIONS_POST]', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
