import { prisma } from './prisma';
import fs from 'fs';
import path from 'path';

// Local file-based mock database for fallback when SQL Server is unreachable
const DB_FILE = path.join(process.cwd(), 'db.json');

const DEFAULT_PASSWORD_HASH = '$2b$12$wLVDfMkNHtZQpEdQ1sas7OVrOYOUELMIHBQuTRtNJui5mtMleYtUq'; // bcrypt hash for 'Password123!'

export const initialData = {
  users: [
    {
      id: 'admin-id',
      fullName: 'System Administrator',
      email: 'admin@hu.edu.pk',
      passwordHash: DEFAULT_PASSWORD_HASH,
      role: 'Admin',
      isEmailVerified: true,
      isActive: true,
    },
    {
      id: 'student-id',
      fullName: 'Ali Ahmed',
      email: 'student@hu.edu.pk',
      passwordHash: DEFAULT_PASSWORD_HASH,
      role: 'Student',
      universityId: '2023-CS-1234',
      mobileNumber: '+923001234567',
      gender: 'Male',
      semester: 4,
      isEmailVerified: true,
      isActive: true,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'vc-id',
      fullName: 'Prof. Dr. Mohsin Khan',
      email: 'vc@hu.edu.pk',
      passwordHash: DEFAULT_PASSWORD_HASH,
      role: 'ViceChancellor',
      isEmailVerified: true,
      isActive: true,
    },
    {
      id: 'registrar-id',
      fullName: 'Dr. Shahzad Rahman',
      email: 'registrar@hu.edu.pk',
      passwordHash: DEFAULT_PASSWORD_HASH,
      role: 'Registrar',
      isEmailVerified: true,
      isActive: true,
    },
    {
      id: 'assistant-id',
      fullName: 'Secretariat Assistant',
      email: 'assistant@hu.edu.pk',
      passwordHash: DEFAULT_PASSWORD_HASH,
      role: 'Assistant',
      isEmailVerified: true,
      isActive: true,
    }
  ],
  officials: [
    {
      id: 'vc-official',
      userId: 'vc-id',
      title: 'Vice Chancellor',
      officeLocation: 'VC Block, Main Campus',
      officeHours: 'Monday – Wednesday, 10:00 AM – 12:00 PM',
      bio: 'The Vice Chancellor is the principal academic and administrative officer of Hazara University.',
      appointmentDurationMins: 30,
      isAvailable: true,
      maxDailyAppointments: 5,
      role: 'ViceChancellor',
      user: { fullName: 'Prof. Dr. Mohsin Khan', email: 'vc@hu.edu.pk', role: 'ViceChancellor', profilePicture: null },
      category: 'administration',
      facultyId: 'ncs',
      faculty: { id: 'ncs', name: 'University Administration' },
      departmentId: 'admin',
      department: { id: 'admin', name: 'Administration' },
      slots: ['10:00', '10:30', '11:00', '11:30']
    },
    {
      id: 'registrar-official',
      userId: 'registrar-id',
      title: 'Registrar',
      officeLocation: 'Admin Block, Ground Floor',
      officeHours: 'Monday – Friday, 9:00 AM – 2:00 PM',
      bio: 'The Registrar oversees academic records, admissions, and student services.',
      appointmentDurationMins: 20,
      isAvailable: true,
      maxDailyAppointments: 15,
      role: 'Registrar',
      user: { fullName: 'Dr. Shahzad Rahman', email: 'registrar@hu.edu.pk', role: 'Registrar', profilePicture: null },
      category: 'administration',
      facultyId: 'ncs',
      faculty: { id: 'ncs', name: 'University Administration' },
      departmentId: 'admin',
      department: { id: 'admin', name: 'Administration' },
      slots: ['09:00', '09:30', '10:00', '10:30', '11:00', '12:00', '13:00']
    },
    {
      id: 'admissions-official',
      userId: 'admissions-id',
      title: 'Admission Officer',
      officeLocation: 'Admin Block, Admission Cell',
      officeHours: 'Monday – Friday, 9:00 AM – 3:00 PM',
      bio: 'In charge of undergraduate and graduate enrollment admissions.',
      appointmentDurationMins: 20,
      isAvailable: true,
      maxDailyAppointments: 20,
      role: 'AdmissionOfficer',
      user: { fullName: 'Director of Admissions', email: 'admissions@hu.edu.pk', role: 'AdmissionOfficer', profilePicture: null },
      category: 'administration',
      facultyId: 'ncs',
      faculty: { id: 'ncs', name: 'University Administration' },
      departmentId: 'admin',
      department: { id: 'admin', name: 'Admission Office' },
      slots: ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '14:00', '14:30']
    },
    {
      id: 'exam-official',
      userId: 'exam-id',
      title: 'Controller of Examinations',
      officeLocation: 'Examination Block, Ground Floor',
      officeHours: 'Monday – Thursday, 9:00 AM – 1:00 PM',
      bio: 'Oversees degree certifications, transcripts, and exam scheduling.',
      appointmentDurationMins: 20,
      isAvailable: true,
      maxDailyAppointments: 15,
      role: 'ExaminationOfficer',
      user: { fullName: 'Prof. Dr. Exam Controller', email: 'coe@hu.edu.pk', role: 'ExaminationOfficer', profilePicture: null },
      category: 'administration',
      facultyId: 'ncs',
      faculty: { id: 'ncs', name: 'University Administration' },
      departmentId: 'admin',
      department: { id: 'admin', name: 'Examinations' },
      slots: ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00']
    },
    {
      id: 'student_affairs-official',
      userId: 'student_affairs-id',
      title: 'Student Affairs Officer',
      officeLocation: 'Student Center, 1st Floor',
      officeHours: 'Monday – Friday, 10:00 AM – 2:00 PM',
      bio: 'Handles student welfare, grievances, and campus organizations.',
      appointmentDurationMins: 20,
      isAvailable: true,
      maxDailyAppointments: 15,
      role: 'Director',
      user: { fullName: 'Director Student Affairs', email: 'dsa@hu.edu.pk', role: 'Director', profilePicture: null },
      category: 'administration',
      facultyId: 'ncs',
      faculty: { id: 'ncs', name: 'University Administration' },
      departmentId: 'admin',
      department: { id: 'admin', name: 'Student Affairs' },
      slots: ['10:00', '10:30', '11:00', '11:30', '12:00', '12:30']
    },
    {
      id: 'finance-official',
      userId: 'finance-id',
      title: 'Treasurer / Finance Office',
      officeLocation: 'Finance Block, Ground Floor',
      officeHours: 'Monday – Friday, 9:30 AM – 1:30 PM',
      bio: 'Manages university fee vouchers, dues, and scholarship concessions.',
      appointmentDurationMins: 20,
      isAvailable: true,
      maxDailyAppointments: 15,
      role: 'Director',
      user: { fullName: 'Treasurer HU', email: 'treasurer@hu.edu.pk', role: 'Director', profilePicture: null },
      category: 'administration',
      facultyId: 'ncs',
      faculty: { id: 'ncs', name: 'University Administration' },
      departmentId: 'admin',
      department: { id: 'admin', name: 'Finance' },
      slots: ['09:30', '10:00', '10:30', '11:00', '11:30', '12:00']
    },
    {
      id: 'dean-ncs-official',
      userId: 'dean-ncs-id',
      title: 'Dean of Natural & Computational Sciences',
      officeLocation: 'NCS Block, 2nd Floor',
      officeHours: 'Monday – Thursday, 11:00 AM – 2:00 PM',
      bio: 'Dean overseeing the Faculty of Natural & Computational Sciences.',
      appointmentDurationMins: 30,
      isAvailable: true,
      maxDailyAppointments: 8,
      role: 'Dean',
      user: { fullName: 'Prof. Dr. Dean NCS', email: 'dean.ncs@hu.edu.pk', role: 'Dean', profilePicture: null },
      category: 'faculty',
      facultyId: 'ncs',
      faculty: { id: 'ncs', name: 'Faculty of Natural & Computational Sciences', shortName: 'NCS' },
      departmentId: 'cs',
      department: { id: 'cs', name: 'Computer Science' },
      slots: ['11:00', '11:30', '12:00', '12:30', '13:00']
    },
    {
      id: 'hod-cs-official',
      userId: 'hod-cs-id',
      title: 'Chairman, Department of Computer Science',
      officeLocation: 'CS Department, Room 12',
      officeHours: 'Monday – Friday, 10:00 AM – 1:00 PM',
      bio: 'Head of Computer Science & Information Technology Department.',
      appointmentDurationMins: 20,
      isAvailable: true,
      maxDailyAppointments: 10,
      role: 'Chairman',
      user: { fullName: 'Dr. Chairman CS', email: 'chairman.cs@hu.edu.pk', role: 'Chairman', profilePicture: null },
      category: 'faculty',
      facultyId: 'ncs',
      faculty: { id: 'ncs', name: 'Faculty of Natural & Computational Sciences', shortName: 'NCS' },
      departmentId: 'cs',
      department: { id: 'cs', name: 'Computer Science' },
      slots: ['10:00', '10:30', '11:00', '11:30', '12:00']
    },
    {
      id: 'dean-bhs-official',
      userId: 'dean-bhs-id',
      title: 'Dean of Biological & Health Sciences',
      officeLocation: 'BHS Block, 1st Floor',
      officeHours: 'Tuesday – Thursday, 10:00 AM – 1:00 PM',
      bio: 'Dean overseeing Biological & Health Sciences faculties.',
      appointmentDurationMins: 30,
      isAvailable: true,
      maxDailyAppointments: 8,
      role: 'Dean',
      user: { fullName: 'Prof. Dr. Dean BHS', email: 'dean.bhs@hu.edu.pk', role: 'Dean', profilePicture: null },
      category: 'faculty',
      facultyId: 'bhs',
      faculty: { id: 'bhs', name: 'Faculty of Biological & Health Sciences', shortName: 'BHS' },
      departmentId: 'bot',
      department: { id: 'bot', name: 'Botany' },
      slots: ['10:00', '10:30', '11:00', '11:30', '12:00']
    },
    {
      id: 'dean-lss-official',
      userId: 'dean-lss-id',
      title: 'Dean of Law & Social Sciences',
      officeLocation: 'LSS Block, Ground Floor',
      officeHours: 'Monday – Wednesday, 10:00 AM – 12:00 PM',
      bio: 'Dean of Law & Social Sciences disciplines.',
      appointmentDurationMins: 30,
      isAvailable: true,
      maxDailyAppointments: 8,
      role: 'Dean',
      user: { fullName: 'Prof. Dr. Dean LSS', email: 'dean.lss@hu.edu.pk', role: 'Dean', profilePicture: null },
      category: 'faculty',
      facultyId: 'lss',
      faculty: { id: 'lss', name: 'Faculty of Law & Social Sciences', shortName: 'LSS' },
      departmentId: 'law',
      department: { id: 'law', name: 'Law' },
      slots: ['10:00', '10:30', '11:00', '11:30']
    },
    {
      id: 'dean-ah-official',
      userId: 'dean-ah-id',
      title: 'Dean of Arts & Humanities',
      officeLocation: 'AH Block, 2nd Floor',
      officeHours: 'Monday – Thursday, 11:00 AM – 1:00 PM',
      bio: 'Dean overseeing the Faculty of Arts & Humanities.',
      appointmentDurationMins: 30,
      isAvailable: true,
      maxDailyAppointments: 8,
      role: 'Dean',
      user: { fullName: 'Prof. Dr. Dean AH', email: 'dean.ah@hu.edu.pk', role: 'Dean', profilePicture: null },
      category: 'faculty',
      facultyId: 'ah',
      faculty: { id: 'ah', name: 'Faculty of Arts & Humanities', shortName: 'AH' },
      departmentId: 'eng',
      department: { id: 'eng', name: 'English' },
      slots: ['11:00', '11:30', '12:00', '12:30']
    }
  ],
  timeSlots: [
    { id: 'ts-1', officialId: 'vc-official', dayOfWeek: 1, startTime: '10:00', endTime: '10:30', isActive: true },
    { id: 'ts-2', officialId: 'vc-official', dayOfWeek: 1, startTime: '10:30', endTime: '11:00', isActive: true },
    { id: 'ts-3', officialId: 'vc-official', dayOfWeek: 2, startTime: '10:00', endTime: '10:30', isActive: true },
    { id: 'ts-4', officialId: 'vc-official', dayOfWeek: 2, startTime: '10:30', endTime: '11:00', isActive: true },
    { id: 'ts-5', officialId: 'registrar-official', dayOfWeek: 1, startTime: '09:00', endTime: '09:30', isActive: true },
    { id: 'ts-6', officialId: 'registrar-official', dayOfWeek: 1, startTime: '09:30', endTime: '10:00', isActive: true },
    { id: 'ts-7', officialId: 'registrar-official', dayOfWeek: 2, startTime: '09:00', endTime: '09:30', isActive: true },
  ],
  appointments: [],
  notifications: [
    {
      id: 'notif-1',
      userId: 'student-id',
      title: 'Welcome to SUAMS',
      message: 'Your student account is active. You can now book appointments.',
      isRead: false,
      createdAt: new Date().toISOString()
    }
  ],
  auditLogs: []
};

// Ensure default data exists without destroying existing user records
function ensureDBDefaults(data: any) {
  let changed = false;
  if (!data || typeof data !== 'object') {
    return { data: JSON.parse(JSON.stringify(initialData)), changed: true };
  }

  if (!Array.isArray(data.users)) {
    data.users = [];
    changed = true;
  }
  if (!Array.isArray(data.officials) || data.officials.length === 0) {
    data.officials = [...initialData.officials];
    changed = true;
  }
  if (!Array.isArray(data.appointments)) {
    data.appointments = [];
    changed = true;
  }
  if (!Array.isArray(data.notifications)) {
    data.notifications = [...initialData.notifications];
    changed = true;
  }
  if (!Array.isArray(data.auditLogs)) {
    data.auditLogs = [];
    changed = true;
  }
  if (!Array.isArray(data.timeSlots) || data.timeSlots.length === 0) {
    data.timeSlots = [...initialData.timeSlots];
    changed = true;
  }

  // Preserve existing users 100%, and ensure standard system accounts exist
  for (const defUser of initialData.users) {
    const exists = data.users.some(
      (u: any) => u.email?.toLowerCase() === defUser.email.toLowerCase()
    );
    if (!exists) {
      data.users.push(defUser);
      changed = true;
    }
  }

  // Ensure all standard officials exist
  for (const defOff of initialData.officials) {
    const exists = data.officials.some((o: any) => o.id === defOff.id);
    if (!exists) {
      data.officials.push(defOff);
      changed = true;
    }
  }

  return { data, changed };
}

// Initialize local DB with template if it doesn't exist
if (!fs.existsSync(DB_FILE)) {
  fs.writeFileSync(DB_FILE, JSON.stringify(initialData, null, 2));
}

// Read helper
export async function readLocalDB() {
  if (process.env.VERCEL) {
    try {
      const res = await fetch(`https://kvdb.io/9YyoA8ZJWpeXrNBrU7KaRC/db_data`, { cache: 'no-store' });
      if (res.ok) {
        const kvData = await res.json();
        const { data, changed } = ensureDBDefaults(kvData);
        if (changed) {
          await writeLocalDB(data);
        }
        return data;
      } else if (res.status === 404) {
        console.log('⚡ [SUAMS KV Fallback] KVdb.io is empty, seeding with committed local db.json...');
        const localData = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
        const { data } = ensureDBDefaults(localData);
        await writeLocalDB(data);
        return data;
      }
    } catch (e) {
      console.error('⚡ [SUAMS KV Fallback] Failed to read from KVdb.io:', e);
    }
  }

  let rawData: any = {};
  try {
    rawData = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch (e) {
    rawData = {};
  }

  const { data, changed } = ensureDBDefaults(rawData);
  if (changed) {
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
    } catch {}
  }
  return data;
}

// Write helper
export async function writeLocalDB(data: any) {
  if (process.env.VERCEL) {
    try {
      const res = await fetch(`https://kvdb.io/9YyoA8ZJWpeXrNBrU7KaRC/db_data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        return true;
      }
    } catch (e) {
      console.error('⚡ [SUAMS KV Fallback] Failed to write to KVdb.io:', e);
    }
  }

  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
    return true;
  } catch (e) {
    return false;
  }
}

let prismaCooldownUntil = 0;
const PRISMA_COOLDOWN_MS = 60000; // 60s cooldown

// Wrapper for DB operations with transparent fallback
export async function executeDB<T>(dbOp: () => Promise<T>, fallbackOp: () => T | Promise<T>): Promise<T> {
  // If Prisma recently failed to connect, use fallback immediately to keep response instant
  if (Date.now() < prismaCooldownUntil) {
    return await fallbackOp();
  }

  try {
    // Try querying Prisma DB
    return await dbOp();
  } catch (error: any) {
    // If connection fails, set cooldown so subsequent requests don't hang for 20+ seconds
    prismaCooldownUntil = Date.now() + PRISMA_COOLDOWN_MS;
    console.warn('⚡ [SUAMS Database Fallback] Falling back to local file DB:', error.message || error);
    return await fallbackOp();
  }
}
