// ============================================================
//  Admin User Management API
//  GET/POST /api/admin/users
//  PATCH    /api/admin/users  (with ?userId=...)
// ============================================================
//
//  SECURITY:
//  - Every handler verifies the session role is 'Admin' before proceeding.
//  - Role is taken from the authenticated JWT session — NEVER from request body.
//  - Password hashes are NEVER returned in responses.
//  - Sensitive changes (role assignment, account activation/deactivation) are
//    written to the audit log with the acting administrator's user ID.
//  - IDOR is prevented: all DB operations use server-resolved IDs, not raw
//    user-supplied identifiers without validation.
// ============================================================

import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-guard';
import bcrypt from 'bcryptjs';
import prisma from '@/lib/prisma';
import { executeDB, readLocalDB, writeLocalDB } from '@/lib/db';
import { paginationSchema } from '@/lib/validations';
import type { UserRole } from '@/types';

// ── Valid roles the Admin can assign (all roles, including Admin) ─────────────
const ALL_ASSIGNABLE_ROLES: UserRole[] = [
  'Admin', 'ViceChancellor', 'Registrar', 'Dean', 'Chairman', 'HOD',
  'Director', 'Assistant', 'AdmissionOfficer', 'ExaminationOfficer',
  'Student', 'Teacher', 'Parent', 'Visitor', 'Alumni',
];

// ── Shared admin auth guard (re-validates role + active state in the DB) ─────

// Safe user select — never includes passwordHash
const SAFE_USER_SELECT = {
  id: true,
  fullName: true,
  email: true,
  universityId: true,
  cnic: true,
  mobileNumber: true,
  gender: true,
  role: true,
  isActive: true,
  isEmailVerified: true,
  profilePicture: true,
  createdAt: true,
  updatedAt: true,
  lastLoginAt: true,
  facultyId: true,
  departmentId: true,
  programId: true,
  semester: true,
};

// ── GET /api/admin/users ─────────────────────────────────────────────────────
export async function GET(req: NextRequest) {
  try {
    const guard = await requireAdmin();
    if (guard.error) return guard.error;

    const { searchParams } = req.nextUrl;
    const { page, limit, search, sortOrder } = paginationSchema.parse({
      page: searchParams.get('page') || undefined,
      limit: searchParams.get('limit') || undefined,
      search: searchParams.get('search') || undefined,
      sortOrder: searchParams.get('sortOrder') || undefined,
    });

    const roleFilter = searchParams.get('role') || undefined;
    const statusFilter = searchParams.get('status') || undefined; // 'active' | 'inactive'

    const result = await executeDB(
      async () => {
        const where: any = {};

        if (search) {
          where.OR = [
            { fullName: { contains: search } },
            { email: { contains: search } },
            { universityId: { contains: search } },
          ];
        }
        if (roleFilter && ALL_ASSIGNABLE_ROLES.includes(roleFilter as UserRole)) {
          where.role = roleFilter;
        }
        if (statusFilter === 'active') where.isActive = true;
        if (statusFilter === 'inactive') where.isActive = false;

        const [users, total] = await Promise.all([
          prisma.user.findMany({
            where,
            select: SAFE_USER_SELECT,
            orderBy: { createdAt: sortOrder as 'asc' | 'desc' },
            skip: (page - 1) * limit,
            take: limit,
          }),
          prisma.user.count({ where }),
        ]);
        return { users, total };
      },
      async () => {
        const db = await readLocalDB();
        let users = (db.users || []).map((u: Record<string, unknown>) => {
          // Strip sensitive fields from JSON DB response
          const safe = { ...u };
          delete safe.passwordHash;
          delete safe.resetToken;
          delete safe.verifyToken;
          delete safe.rememberToken;
          return safe;
        });

        // Apply filters
        if (search) {
          const s = search.toLowerCase();
          users = users.filter((u: Record<string, unknown>) =>
            (u.fullName as string)?.toLowerCase().includes(s) ||
            (u.email as string)?.toLowerCase().includes(s) ||
            (u.universityId as string)?.toLowerCase().includes(s)
          );
        }
        if (roleFilter) users = users.filter((u: Record<string, unknown>) => u.role === roleFilter);
        if (statusFilter === 'active') users = users.filter((u: Record<string, unknown>) => u.isActive === true);
        if (statusFilter === 'inactive') users = users.filter((u: Record<string, unknown>) => u.isActive !== true);

        // Sort
        users.sort((a: Record<string, unknown>, b: Record<string, unknown>) => {
          const tA = new Date((a.createdAt as string) || 0).getTime();
          const tB = new Date((b.createdAt as string) || 0).getTime();
          return sortOrder === 'asc' ? tA - tB : tB - tA;
        });

        const total = users.length;
        const paginated = users.slice((page - 1) * limit, page * limit);
        return { users: paginated, total };
      }
    );

    const totalPages = Math.ceil(result.total / limit);
    return NextResponse.json({
      success: true,
      data: result.users,
      meta: { page, limit, total: result.total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
    });
  } catch (error) {
    console.error('[ADMIN_GET_USERS]', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

// ── POST /api/admin/users — Create a user account (including Admin) ──────────
export async function POST(req: NextRequest) {
  try {
    const guard = await requireAdmin();
    if (guard.error) return guard.error;
    const { adminId } = guard;

    const body = await req.json();
    const { fullName, email, password, role, universityId, mobileNumber, gender, cnic, facultyId, departmentId, isActive } = body;

    // Validate required fields
    if (!fullName || !email || !password || !role) {
      return NextResponse.json(
        { success: false, error: 'fullName, email, password, and role are required' },
        { status: 400 }
      );
    }

    // Validate role is in allowed list
    if (!ALL_ASSIGNABLE_ROLES.includes(role as UserRole)) {
      return NextResponse.json(
        { success: false, error: `Invalid role: ${role}` },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { success: false, error: 'Password must be at least 8 characters' },
        { status: 400 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await executeDB(
      async () => {
        // Check uniqueness
        const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() }, select: { id: true } });
        if (existing) throw new Error('An account with this email already exists');

        const u = await prisma.user.create({
          data: {
            fullName,
            email: email.toLowerCase(),
            passwordHash,
            role,
            universityId: universityId || null,
            mobileNumber: mobileNumber || null,
            gender: gender || null,
            cnic: cnic || null,
            facultyId: facultyId || null,
            departmentId: departmentId || null,
            isActive: isActive !== false, // default active unless explicitly false
            isEmailVerified: true,
          },
          select: SAFE_USER_SELECT,
        });

        // Audit log
        await prisma.auditLog.create({
          data: {
            userId: adminId,
            action: 'AdminCreate',
            resource: 'users',
            resourceId: u.id,
            newValue: JSON.stringify({ email: u.email, role: u.role, isActive: u.isActive }),
            ipAddress: req.headers.get('x-forwarded-for') ?? 'unknown',
          },
        }).catch(() => {});

        return u;
      },
      async () => {
        const db = await readLocalDB();
        const existing = db.users?.find((u: any) => u.email?.toLowerCase() === email.toLowerCase());
        if (existing) throw new Error('An account with this email already exists');

        const newUser: any = {
          id: 'user-' + Math.random().toString(36).substring(2, 9),
          fullName,
          email: email.toLowerCase(),
          passwordHash,
          role,
          universityId: universityId || null,
          mobileNumber: mobileNumber || null,
          gender: gender || null,
          cnic: cnic || null,
          facultyId: facultyId || null,
          departmentId: departmentId || null,
          isActive: isActive !== false,
          isEmailVerified: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        db.users = db.users || [];
        db.users.push(newUser);

        db.auditLogs = db.auditLogs || [];
        db.auditLogs.push({
          id: 'audit-' + Math.random(),
          userId: adminId,
          action: 'AdminCreate',
          resource: 'users',
          resourceId: newUser.id,
          newValue: JSON.stringify({ email: newUser.email, role: newUser.role }),
          createdAt: new Date().toISOString(),
        });

        await writeLocalDB(db);

        const safe = { ...newUser } as Record<string, unknown>;
        delete safe.passwordHash;
        return safe;
      }
    );

    return NextResponse.json({ success: true, data: user, message: 'User account created successfully' }, { status: 201 });
  } catch (error: any) {
    console.error('[ADMIN_CREATE_USER]', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal server error' }, { status: error.message?.includes('already exists') ? 409 : 500 });
  }
}

// ── PATCH /api/admin/users?userId=... — Update role, status, or profile ──────
export async function PATCH(req: NextRequest) {
  try {
    const guard = await requireAdmin();
    if (guard.error) return guard.error;
    const { adminId } = guard;

    const targetUserId = req.nextUrl.searchParams.get('userId');
    if (!targetUserId) {
      return NextResponse.json({ success: false, error: 'userId query parameter is required' }, { status: 400 });
    }

    const body = await req.json();

    // Extract only the fields an admin is allowed to change.
    // Role, isActive, fullName, mobileNumber, gender, universityId.
    // Password is intentionally NOT changeable via this endpoint (no plaintext).
    const { role, isActive, fullName, mobileNumber, gender, universityId } = body;

    // Validate role if provided
    if (role !== undefined && !ALL_ASSIGNABLE_ROLES.includes(role as UserRole)) {
      return NextResponse.json({ success: false, error: `Invalid role: ${role}` }, { status: 400 });
    }

    // An admin must not lock themselves out (DELETE already enforces this).
    if (targetUserId === adminId && ((isActive !== undefined && !isActive) || (role !== undefined && role !== 'Admin'))) {
      return NextResponse.json({ success: false, error: 'You cannot deactivate or demote your own administrator account' }, { status: 400 });
    }

    const updatedUser = await executeDB(
      async () => {
        // Verify the target user exists
        const existing = await prisma.user.findUnique({
          where: { id: targetUserId },
          select: { id: true, role: true, isActive: true, email: true },
        });
        if (!existing) throw new Error('User not found');

        const updateData: any = {};
        if (role !== undefined) updateData.role = role;
        if (isActive !== undefined) updateData.isActive = Boolean(isActive);
        if (fullName !== undefined && fullName.trim()) updateData.fullName = fullName.trim();
        if (mobileNumber !== undefined) updateData.mobileNumber = mobileNumber || null;
        if (gender !== undefined) updateData.gender = gender || null;
        if (universityId !== undefined) updateData.universityId = universityId || null;

        const u = await prisma.user.update({
          where: { id: targetUserId },
          data: updateData,
          select: SAFE_USER_SELECT,
        });

        // Audit log — record what changed
        const changes: Record<string, any> = {};
        if (role !== undefined && role !== existing.role) changes.role = { from: existing.role, to: role };
        if (isActive !== undefined && isActive !== existing.isActive) changes.isActive = { from: existing.isActive, to: isActive };

        if (Object.keys(changes).length > 0) {
          await prisma.auditLog.create({
            data: {
              userId: adminId,
              action: 'AdminUpdate',
              resource: 'users',
              resourceId: targetUserId,
              oldValue: JSON.stringify({ email: existing.email, role: existing.role, isActive: existing.isActive }),
              newValue: JSON.stringify({ ...changes, updatedBy: adminId }),
              ipAddress: req.headers.get('x-forwarded-for') ?? 'unknown',
            },
          }).catch(() => {});
        }

        return u;
      },
      async () => {
        const db = await readLocalDB();
        const idx = db.users?.findIndex((u: any) => u.id === targetUserId);
        if (idx === undefined || idx === -1) throw new Error('User not found');

        const existing = db.users[idx];
        const changes: Record<string, any> = {};

        if (role !== undefined) { changes.role = { from: existing.role, to: role }; existing.role = role; }
        if (isActive !== undefined) { changes.isActive = { from: existing.isActive, to: Boolean(isActive) }; existing.isActive = Boolean(isActive); }
        if (fullName !== undefined && fullName.trim()) existing.fullName = fullName.trim();
        if (mobileNumber !== undefined) existing.mobileNumber = mobileNumber || null;
        if (gender !== undefined) existing.gender = gender || null;
        if (universityId !== undefined) existing.universityId = universityId || null;
        existing.updatedAt = new Date().toISOString();

        db.users[idx] = existing;

        if (Object.keys(changes).length > 0) {
          db.auditLogs = db.auditLogs || [];
          db.auditLogs.push({
            id: 'audit-' + Math.random(),
            userId: adminId,
            action: 'AdminUpdate',
            resource: 'users',
            resourceId: targetUserId,
            newValue: JSON.stringify(changes),
            createdAt: new Date().toISOString(),
          });
        }

        await writeLocalDB(db);

        const safe = { ...existing } as Record<string, unknown>;
        delete safe.passwordHash;
        delete safe.resetToken;
        delete safe.verifyToken;
        delete safe.rememberToken;
        return safe;
      }
    );

    return NextResponse.json({ success: true, data: updatedUser, message: 'User updated successfully' });
  } catch (error: any) {
    console.error('[ADMIN_PATCH_USER]', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal server error' }, { status: error.message === 'User not found' ? 404 : 500 });
  }
}

// ── DELETE /api/admin/users?userId=... — Deactivate (soft delete) ──────────
export async function DELETE(req: NextRequest) {
  try {
    const guard = await requireAdmin();
    if (guard.error) return guard.error;
    const { adminId } = guard;

    const targetUserId = req.nextUrl.searchParams.get('userId');
    if (!targetUserId) {
      return NextResponse.json({ success: false, error: 'userId query parameter is required' }, { status: 400 });
    }

    // Prevent admin from deactivating their own account
    if (targetUserId === adminId) {
      return NextResponse.json({ success: false, error: 'You cannot deactivate your own administrator account' }, { status: 400 });
    }

    await executeDB(
      async () => {
        const existing = await prisma.user.findUnique({ where: { id: targetUserId }, select: { id: true, email: true, role: true } });
        if (!existing) throw new Error('User not found');

        await prisma.user.update({
          where: { id: targetUserId },
          data: { isActive: false },
        });

        await prisma.auditLog.create({
          data: {
            userId: adminId,
            action: 'AdminDeactivate',
            resource: 'users',
            resourceId: targetUserId,
            oldValue: JSON.stringify({ email: existing.email, role: existing.role, isActive: true }),
            newValue: JSON.stringify({ isActive: false }),
            ipAddress: req.headers.get('x-forwarded-for') ?? 'unknown',
          },
        }).catch(() => {});
      },
      async () => {
        const db = await readLocalDB();
        const idx = db.users?.findIndex((u: any) => u.id === targetUserId);
        if (idx === undefined || idx === -1) throw new Error('User not found');

        const existing = db.users[idx];
        db.users[idx] = { ...existing, isActive: false, updatedAt: new Date().toISOString() };

        db.auditLogs = db.auditLogs || [];
        db.auditLogs.push({
          id: 'audit-' + Math.random(),
          userId: adminId,
          action: 'AdminDeactivate',
          resource: 'users',
          resourceId: targetUserId,
          newValue: JSON.stringify({ isActive: false }),
          createdAt: new Date().toISOString(),
        });

        await writeLocalDB(db);
      }
    );

    return NextResponse.json({ success: true, message: 'User account deactivated successfully' });
  } catch (error: any) {
    console.error('[ADMIN_DELETE_USER]', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal server error' }, { status: error.message === 'User not found' ? 404 : 500 });
  }
}
