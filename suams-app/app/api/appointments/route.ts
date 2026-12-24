// ============================================================
//  Appointments API — GET / POST /api/appointments
// ============================================================

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { executeDB, readLocalDB, writeLocalDB } from '@/lib/db';
import { createAppointmentSchema, paginationSchema } from '@/lib/validations';
import { generateAppointmentNo } from '@/lib/utils';
import type { UserRole } from '@/types';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';

// executeDB treats any throw as a DB outage and silently falls back to the local
// store, which skips these checks. Business-rule errors are therefore returned
// as values and re-thrown after executeDB returns.
class BookingError extends Error {}
async function guarded<T>(fn: () => Promise<T>): Promise<T | { bookingError: BookingError }> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof BookingError) return { bookingError: e };
    throw e;
  }
}

// ── GET /api/appointments ────────────────────────────────────
export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = req.nextUrl;
    const { page, limit, search, sortOrder } = paginationSchema.parse({
      page: searchParams.get('page') || undefined,
      limit: searchParams.get('limit') || undefined,
      search: searchParams.get('search') || undefined,
      sortOrder: searchParams.get('sortOrder') || undefined,
    });

    const userId = (session.user as any).id as string;
    const role = (session.user as any).role as UserRole;

    const where: any = {};
    if (role === 'Admin' || (role as string) === 'Assistant') {
      if (search) {
        where.OR = [
          { appointmentNo: { contains: search } },
          { purpose: { contains: search } },
        ];
      }
    } else if (
      ['ViceChancellor', 'Registrar', 'Dean', 'Chairman', 'HOD',
       'Director', 'AdmissionOfficer', 'ExaminationOfficer'].includes(role)
    ) {
      // Find official record safely
      const official = await executeDB(
        async () => {
          return await prisma.official.findUnique({
            where: { userId },
            select: { id: true },
          });
        },
        async () => {
          const db = await readLocalDB();
          return db.officials?.find((o: any) => o.userId === userId || o.id === userId);
        }
      );
      if (official) {
        where.officialId = official.id;
      } else {
        where.officialId = 'none';
      }
    } else {
      where.bookedById = userId;
    }

    const result = await executeDB(
      async () => {
        const [appointments, total] = await Promise.all([
          prisma.appointment.findMany({
            where,
            include: {
              official: {
                include: {
                  user: { select: { fullName: true, profilePicture: true } },
                  faculty: { select: { name: true, shortName: true } },
                  department: { select: { name: true } },
                },
              },
              bookedBy: {
                select: { id: true, fullName: true, email: true, universityId: true },
              },
            },
            orderBy: [{ appointmentDate: sortOrder as 'asc' | 'desc' }],
            skip: (page - 1) * limit,
            take: limit,
          }),
          prisma.appointment.count({ where }),
        ]);
        return { appointments, total };
      },
      async () => {
        const db = await readLocalDB();
        let appts = db.appointments || [];

        // Apply filters based on role
        if (role !== 'Admin' && (role as string) !== 'Assistant') {
          if (['ViceChancellor', 'Registrar', 'Dean', 'Chairman', 'HOD', 'Director', 'AdmissionOfficer', 'ExaminationOfficer'].includes(role)) {
            const official = db.officials?.find((o: any) => o.userId === userId);
            appts = appts.filter((a: any) => a.officialId === official?.id);
          } else {
            appts = appts.filter((a: any) => a.bookedById === userId);
          }
        }

        // Apply search
        if (search) {
          appts = appts.filter((a: any) =>
            a.appointmentNo.toLowerCase().includes(search.toLowerCase()) ||
            a.purpose.toLowerCase().includes(search.toLowerCase())
          );
        }

        // Apply sort
        appts.sort((a: any, b: any) => {
          const tA = new Date(a.appointmentDate).getTime();
          const tB = new Date(b.appointmentDate).getTime();
          return sortOrder === 'asc' ? tA - tB : tB - tA;
        });

        const total = appts.length;
        const start = (page - 1) * limit;
        const paginated = appts.slice(start, start + limit).map((a: any) => {
          const official = db.officials?.find((o: any) => o.id === a.officialId);
          const student = db.users?.find((u: any) => u.id === a.bookedById);
          return {
            ...a,
            official: {
              id: official?.id,
              title: official?.title,
              user: { fullName: official?.user?.fullName || 'Official' },
            },
            bookedBy: {
              fullName: a.applicantName || student?.fullName || 'Applicant',
              email: a.applicantEmail || student?.email || '',
              universityId: a.applicantUniversityId || student?.universityId || '',
            }
          };
        });

        return { appointments: paginated, total };
      }
    );

    const totalPages = Math.ceil(result.total / limit);

    return NextResponse.json({
      success: true,
      data: result.appointments,
      meta: {
        page,
        limit,
        total: result.total,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
    });
  } catch (error) {
    console.error('[GET_APPOINTMENTS]', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

// ── POST /api/appointments ───────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    const body = await req.json();

    const parsed = createAppointmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Validation failed', details: parsed.error.flatten().fieldErrors },
        { status: 422 }
      );
    }

    const {
      officialId: rawOfficialId,
      appointmentDate,
      startTime,
      purpose,
      notes,
      isUrgent,
      applicantName: rawApplicantName,
      applicantEmail: rawApplicantEmail,
      applicantPhone,
      applicantUniversityId,
      category,
    } = parsed.data;

    const sessionUser = session?.user as any;
    const applicantName = (rawApplicantName || sessionUser?.name || sessionUser?.fullName || '').trim();
    const applicantEmail = (rawApplicantEmail || sessionUser?.email || '').trim().toLowerCase();

    // Check if we have user identification either via session or guest contact info
    if (!session?.user && (!applicantName || !applicantEmail)) {
      return NextResponse.json(
        { success: false, error: 'Please enter your name and email address or sign in to confirm your appointment.' },
        { status: 400 }
      );
    }

    // Guest accounts are created with a random, unknowable password hash so the
    // auto-created account can never be signed into with a shared/default password.
    const DEFAULT_HASH = session?.user
      ? ''
      : await bcrypt.hash(randomBytes(32).toString('hex'), 10);

    // Check duplicate bookings, limit and insert in db
    const outcome = await executeDB(
      () => guarded(async () => {
        // Resolve or create user if not signed in
        let userId = sessionUser?.id as string;
        if (!userId && applicantEmail) {
          let user = await prisma.user.findUnique({
            where: { email: applicantEmail },
          });
          if (!user) {
            user = await prisma.user.create({
              data: {
                fullName: applicantName || 'Guest Applicant',
                email: applicantEmail,
                mobileNumber: applicantPhone || null,
                universityId: applicantUniversityId || null,
                role: (['Student', 'Teacher', 'Parent', 'Visitor', 'Alumni'].includes(category || '') ? category! : 'Student') as any,
                passwordHash: DEFAULT_HASH,
                isEmailVerified: true,
                isActive: true,
              },
            });
          }
          userId = user.id;
        }

        const cleanId = rawOfficialId.trim();
        const official = await prisma.official.findFirst({
          where: {
            OR: [
              { id: cleanId },
              { id: `${cleanId}-official` },
              { id: cleanId.replace(/-official$/, '') },
              { userId: cleanId },
              { title: { contains: cleanId } },
            ],
          },
          include: { user: { select: { fullName: true } } },
        });
        if (!official || !official.isAvailable) {
          throw new BookingError('Official not found or not available');
        }

        // Idempotent re-submit: same booker + official + date + time that is still active
        const existing = await prisma.appointment.findFirst({
          where: {
            bookedById: userId,
            officialId: official.id,
            appointmentDate: new Date(appointmentDate),
            startTime,
            status: { notIn: ['Cancelled', 'Rejected'] },
          },
        });
        if (existing) {
          return {
            ...existing,
            officialName: official.user?.fullName || official.title,
            applicantName: applicantName || 'Applicant',
          };
        }

        // Daily limit check
        const dayStart = new Date(appointmentDate);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(appointmentDate);
        dayEnd.setHours(23, 59, 59, 999);

        const dailyCount = await prisma.appointment.count({
          where: {
            officialId: official.id,
            appointmentDate: { gte: dayStart, lte: dayEnd },
            status: { notIn: ['Cancelled', 'Rejected'] },
          },
        });
        if (dailyCount >= official.maxDailyAppointments) {
          throw new BookingError('This official has reached their daily appointment limit.');
        }

        // End time calculation
        const [h, m] = startTime.split(':').map(Number);
        const endMinutes = h * 60 + m + official.appointmentDurationMins;
        const endTime = `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}`;

        const apt = await prisma.appointment.create({
          data: {
            appointmentNo: generateAppointmentNo(),
            officialId: official.id,
            bookedById: userId,
            appointmentDate: new Date(appointmentDate),
            startTime,
            endTime,
            purpose,
            notes: notes || null,
            isUrgent: isUrgent ?? false,
            status: 'Pending',
          },
        });

        // Create notification
        await prisma.notification.create({
          data: {
            userId,
            appointmentId: apt.id,
            type: 'AppointmentBooked',
            title: 'Appointment Submitted',
            message: `Your appointment request with ${official.user.fullName} has been submitted successfully.`,
          },
        }).catch(() => {});

        return {
          ...apt,
          officialName: official.user?.fullName || official.title,
          applicantName: applicantName || 'Applicant',
        };
      }),
      () => guarded(async () => {
        const db = await readLocalDB();

        // Resolve or create user if not signed in
        let userId = sessionUser?.id as string;
        if (!userId && applicantEmail) {
          let user = db.users?.find((u: any) => u.email?.toLowerCase() === applicantEmail.toLowerCase());
          if (!user) {
            user = {
              id: 'user-' + Math.random().toString(36).substring(2, 9),
              fullName: applicantName || 'Guest Applicant',
              email: applicantEmail,
              mobileNumber: applicantPhone || null,
              universityId: applicantUniversityId || null,
              role: (['Student', 'Teacher', 'Parent', 'Visitor', 'Alumni'].includes(category || '') ? category! : 'Student'),
              passwordHash: DEFAULT_HASH,
              isEmailVerified: true,
              isActive: true,
              createdAt: new Date().toISOString(),
            };
            db.users = db.users || [];
            db.users.push(user);
          }
          userId = user.id;
        }

        const cleanId = rawOfficialId.trim().toLowerCase();
        const official = db.officials?.find((o: any) => {
          const oId = (o.id || '').toLowerCase();
          const oUserId = (o.userId || '').toLowerCase();
          return (
            oId === cleanId ||
            oId === `${cleanId}-official` ||
            cleanId === `${oId}-official` ||
            oUserId === cleanId ||
            (cleanId.includes('vc') && oId.includes('vc')) ||
            (cleanId.includes('registrar') && oId.includes('registrar')) ||
            (cleanId.includes('admission') && oId.includes('admission')) ||
            (cleanId.includes('exam') && oId.includes('exam'))
          );
        }) || db.officials?.[0];

        if (!official || !official.isAvailable) {
          throw new BookingError('Official not found or not available');
        }

        // Idempotent re-submit: same booker + official + date + time that is still active
        const dupe = (db.appointments || []).find((a: any) =>
          a.bookedById === userId &&
          a.officialId === official.id &&
          String(a.appointmentDate).slice(0, 10) === new Date(appointmentDate).toISOString().slice(0, 10) &&
          a.startTime === startTime &&
          !['Cancelled', 'Rejected'].includes(a.status)
        );
        if (dupe) {
          return {
            ...dupe,
            officialName: official.user?.fullName || official.title || 'Official',
            applicantName: dupe.applicantName || applicantName || 'Applicant',
          };
        }

        // Appointment numbers are random; make sure the one issued is unique
        let apptNo = generateAppointmentNo();
        while ((db.appointments || []).some((a: any) => a.appointmentNo === apptNo)) {
          apptNo = generateAppointmentNo();
        }
        const [h, m] = startTime.split(':').map(Number);
        const endMinutes = h * 60 + m + (official.appointmentDurationMins || 20);
        const endTime = `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}`;

        const newApt = {
          id: 'apt-' + Math.random().toString(36).substring(2, 9),
          appointmentNo: apptNo,
          officialId: official.id,
          bookedById: userId,
          timeSlotId: null as string | null,
          appointmentDate: new Date(appointmentDate),
          startTime,
          endTime,
          purpose,
          notes: notes || null,
          status: 'Pending',
          rejectionReason: null as string | null,
          rescheduleReason: null as string | null,
          isUrgent: isUrgent ?? false,
          reminderSent: false,
          qrCode: null as string | null,
          pdfPath: null as string | null,
          applicantName: applicantName || 'Applicant',
          applicantEmail: applicantEmail || '',
          applicantPhone: applicantPhone || '',
          applicantUniversityId: applicantUniversityId || '',
          isGuest: !sessionUser?.id,
          createdAt: new Date(),
          updatedAt: new Date(),
        };

        db.appointments = db.appointments || [];
        db.appointments.push({
          ...newApt,
          appointmentDate: newApt.appointmentDate.toISOString(),
          createdAt: newApt.createdAt.toISOString(),
          updatedAt: newApt.updatedAt.toISOString(),
        });

        // Add notification
        db.notifications = db.notifications || [];
        db.notifications.push({
          id: 'notif-' + Math.random(),
          userId,
          appointmentId: newApt.id,
          type: 'AppointmentBooked',
          title: 'Appointment Submitted',
          message: `Your appointment request with ${official.user?.fullName || official.title || 'Official'} has been submitted successfully.`,
          isRead: false,
          createdAt: new Date().toISOString(),
        });

        // Never report success unless the record was actually written.
        const persisted = await writeLocalDB(db);
        if (!persisted) {
          throw new Error('Your appointment could not be saved. Please try again later.');
        }
        return {
          ...newApt,
          officialName: official.user?.fullName || official.title || 'Official',
          applicantName: applicantName || 'Applicant',
        };
      })
    );
    if (outcome && typeof outcome === 'object' && 'bookingError' in outcome) {
      return NextResponse.json({ success: false, error: (outcome as { bookingError: Error }).bookingError.message }, { status: 400 });
    }
    const createdAppointment = outcome;

    return NextResponse.json(
      { success: true, data: createdAppointment, message: 'Appointment booked successfully' },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('[CREATE_APPOINTMENT]', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal server error' }, { status: 500 });
  }
}
