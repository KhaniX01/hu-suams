// ============================================================
//  Registration API Route — POST /api/auth/register
// ============================================================
//
//  SECURITY:
//  - Admin role is categorically forbidden for self-registration (HTTP 403).
//  - Privileged official roles are created with isActive=false, pending
//    administrator authorization via /api/admin/users.
//  - Teacher/Faculty roles are created with isActive=false, pending
//    university authorization via /api/admin/users.
//  - Public roles (Student, Parent, Visitor, Alumni) are auto-approved.
//  - Role is NEVER taken from user input without server-side classification.
// ============================================================

import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import prisma from '@/lib/prisma';
import { executeDB, readLocalDB, writeLocalDB } from '@/lib/db';
import { registerSchema } from '@/lib/validations';
import type { UserRole } from '@/types';

// ── Role Classification (server-side authoritative source of truth) ──────────


// TEACHER_ROLES: Self-registration allowed but account is INACTIVE until
// university authorization is confirmed by an administrator.
const TEACHER_ROLES: UserRole[] = ['Teacher'];

// OFFICIAL_ROLES: Account is created but remains INACTIVE until an
// Administrator explicitly approves and activates the account.
const OFFICIAL_ROLES: UserRole[] = [
  'ViceChancellor', 'Registrar', 'Dean', 'Chairman', 'HOD',
  'Director', 'Assistant', 'AdmissionOfficer', 'ExaminationOfficer',
];

// FORBIDDEN_ROLES: Must never be self-registered. Rejected at the API layer.
// Admin accounts are provisioned exclusively through /api/admin/users.
const FORBIDDEN_ROLES: UserRole[] = ['Admin'];

function classifyRole(role: UserRole): 'public' | 'teacher' | 'official' | 'forbidden' {
  if (FORBIDDEN_ROLES.includes(role)) return 'forbidden';
  if (OFFICIAL_ROLES.includes(role)) return 'official';
  if (TEACHER_ROLES.includes(role)) return 'teacher';
  return 'public';
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // Validate input shape and field constraints
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Validation failed',
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 422 }
      );
    }

    const {
      fullName,
      email,
      password,
      role,
      universityId,
      cnic,
      mobileNumber,
      gender,
      facultyId,
      departmentId,
      programId,
      semester,
    } = parsed.data;

    // ── Security: Enforce server-side role classification ──────────────────
    // This is the definitive backend check. Even if the Zod schema or the
    // frontend is somehow bypassed, this block is the final authority.
    const roleClass = classifyRole(role as UserRole);

    if (roleClass === 'forbidden') {
      // Administrator accounts may only be created by an existing authenticated
      // Administrator through the /api/admin/users endpoint.
      return NextResponse.json(
        {
          success: false,
          error: 'Administrator accounts cannot be self-registered. Contact your system administrator.',
        },
        { status: 403 }
      );
    }

    // Determine account activation status based on role classification:
    // - public  → active immediately (isActive: true)
    // - teacher → inactive, pending university authorization
    // - official → inactive, pending administrator authorization
    const isActiveOnCreate = roleClass === 'public';
    const approvalNote =
      roleClass === 'teacher'
        ? 'Teacher/Faculty accounts require university authorization. Your account will be activated after verification by an administrator.'
        : roleClass === 'official'
        ? 'University official role requests require administrator authorization. Your account will be activated after approval.'
        : null;

    // ── Check email uniqueness and universityId uniqueness ─────────────────
    const uniquenessCheck = await executeDB(
      async () => {
        const existingEmail = await prisma.user.findUnique({
          where: { email: email.toLowerCase() },
          select: { id: true },
        });
        if (existingEmail) return 'email';

        if (universityId) {
          const existingId = await prisma.user.findUnique({
            where: { universityId },
            select: { id: true },
          });
          if (existingId) return 'universityId';
        }
        return null;
      },
      async () => {
        const db = await readLocalDB();
        const existingEmail = db.users?.some(
          (u: { email: string }) => u.email.toLowerCase() === email.toLowerCase()
        );
        if (existingEmail) return 'email';

        if (universityId) {
          const existingId = db.users?.some((u: { universityId?: string }) => u.universityId === universityId);
          if (existingId) return 'universityId';
        }
        return null;
      }
    );

    if (uniquenessCheck === 'email') {
      return NextResponse.json(
        { success: false, error: 'An account with this email already exists' },
        { status: 409 }
      );
    }
    if (uniquenessCheck === 'universityId') {
      return NextResponse.json(
        { success: false, error: 'This University ID is already registered' },
        { status: 409 }
      );
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 12);

    // Create User.
    // role comes from validated + server-classified input ONLY.
    // isActive is false for any privileged role until admin authorizes.
    const user = await executeDB(
      async () => {
        const u = await prisma.user.create({
          data: {
            fullName,
            email: email.toLowerCase(),
            passwordHash,
            role,                       // safe: Admin excluded from schema; privileged → isActive=false
            universityId: universityId || null,
            cnic: cnic || null,
            mobileNumber: mobileNumber || null,
            gender: gender || null,
            facultyId: facultyId || null,
            departmentId: departmentId || null,
            programId: programId || null,
            semester: semester || null,
            isActive: isActiveOnCreate, // privileged roles start INACTIVE
          },
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
            isActive: true,
            createdAt: true,
          },
        });

        // Audit Log
        await prisma.auditLog.create({
          data: {
            userId: u.id,
            action: 'Create',
            resource: 'users',
            resourceId: u.id,
            newValue: JSON.stringify({
              email: u.email,
              role: u.role,
              isActive: u.isActive,
              registrationClass: roleClass,
            }),
            ipAddress: req.headers.get('x-forwarded-for') ?? 'unknown',
          },
        }).catch(() => {});

        // Welcome / Pending Notification
        await prisma.notification.create({
          data: {
            userId: u.id,
            type: 'SystemAlert',
            title: isActiveOnCreate
              ? 'Welcome to SUAMS!'
              : 'Registration Received — Pending Authorization',
            message: isActiveOnCreate
              ? `Welcome to Hazara University Smart Appointment Management System, ${fullName}! Your account has been created successfully.`
              : `Hello ${fullName}, your registration request has been received. ${approvalNote}`,
          },
        }).catch(() => {});

        return u;
      },
      async () => {
        const db = await readLocalDB();
        const newUser = {
          id: 'user-' + Math.random().toString(36).substring(2, 9),
          fullName,
          email: email.toLowerCase(),
          passwordHash,
          role,
          universityId: universityId || null,
          cnic: cnic || null,
          mobileNumber: mobileNumber || null,
          gender: gender || null,
          facultyId: facultyId || null,
          departmentId: departmentId || null,
          programId: programId || null,
          semester: semester || null,
          createdAt: new Date().toISOString(),
          isActive: isActiveOnCreate,
          isEmailVerified: isActiveOnCreate,
        };
        db.users = db.users || [];
        db.users.push(newUser);

        // Audit log
        db.auditLogs = db.auditLogs || [];
        db.auditLogs.push({
          id: 'audit-' + Math.random(),
          userId: newUser.id,
          action: 'Create',
          resource: 'users',
          resourceId: newUser.id,
          newValue: JSON.stringify({
            email: newUser.email,
            role: newUser.role,
            isActive: newUser.isActive,
            registrationClass: roleClass,
          }),
          createdAt: new Date().toISOString(),
        });

        // Notification
        db.notifications = db.notifications || [];
        db.notifications.push({
          id: 'notif-' + Math.random(),
          userId: newUser.id,
          type: 'SystemAlert',
          title: isActiveOnCreate
            ? 'Welcome to SUAMS!'
            : 'Registration Received — Pending Authorization',
          message: isActiveOnCreate
            ? `Welcome to Hazara University Smart Appointment Management System, ${fullName}! Your account has been created successfully.`
            : `Hello ${fullName}, your registration request has been received. ${approvalNote}`,
          isRead: false,
          createdAt: new Date().toISOString(),
        });

        await writeLocalDB(db);

        return {
          id: newUser.id,
          fullName: newUser.fullName,
          email: newUser.email,
          role: newUser.role,
          isActive: newUser.isActive,
          createdAt: new Date(newUser.createdAt),
        };
      }
    );

    // Return 201 for all cases. For privileged roles the account is created
    // but inactive — requiresApproval=true signals this to the frontend.
    return NextResponse.json(
      {
        success: true,
        data: { id: user.id, email: user.email, role: user.role },
        message: isActiveOnCreate
          ? 'Account created successfully'
          : `Registration received. ${approvalNote}`,
        requiresApproval: !isActiveOnCreate,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('[REGISTER]', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error. Please try again.' },
      { status: 500 }
    );
  }
}
