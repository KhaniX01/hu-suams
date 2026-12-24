import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { executeDB, readLocalDB } from '@/lib/db';

const DEFAULT_DEPARTMENTS = [
  { id: 'cs', name: 'Computer Science', shortName: 'CS', facultyId: 'ncs' },
  { id: 'ai', name: 'Artificial Intelligence', shortName: 'AI', facultyId: 'ncs' },
  { id: 'math', name: 'Mathematics', shortName: 'Math', facultyId: 'ncs' },
  { id: 'phys', name: 'Physics', shortName: 'Physics', facultyId: 'ncs' },
  { id: 'chem', name: 'Chemistry', shortName: 'Chemistry', facultyId: 'ncs' },
  { id: 'bot', name: 'Botany', shortName: 'Botany', facultyId: 'bhs' },
  { id: 'zoo', name: 'Zoology', shortName: 'Zoology', facultyId: 'bhs' },
  { id: 'biotech', name: 'Biotechnology', shortName: 'Biotech', facultyId: 'bhs' },
  { id: 'pharm', name: 'Pharmacy', shortName: 'Pharmacy', facultyId: 'bhs' },
  { id: 'econ', name: 'Economics', shortName: 'Economics', facultyId: 'lss' },
  { id: 'mgmt', name: 'Management Sciences', shortName: 'Management', facultyId: 'lss' },
  { id: 'law', name: 'Law', shortName: 'Law', facultyId: 'lss' },
  { id: 'eng', name: 'English', shortName: 'English', facultyId: 'ah' },
  { id: 'urdu', name: 'Urdu', shortName: 'Urdu', facultyId: 'ah' },
  { id: 'arch', name: 'Archaeology', shortName: 'Archaeology', facultyId: 'ah' },
];

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const facultyId = searchParams.get('facultyId');

    const departments = await executeDB(
      async () => {
        return await prisma.department.findMany({
          where: {
            isActive: true,
            ...(facultyId ? { facultyId } : {}),
          },
          orderBy: { name: 'asc' },
        });
      },
      async () => {
        const db = await readLocalDB();
        let list = (db.departments && db.departments.length > 0) ? db.departments : DEFAULT_DEPARTMENTS;
        if (facultyId) {
          list = list.filter((d: any) => d.facultyId === facultyId);
        }
        return list;
      }
    );

    return NextResponse.json({ success: true, data: departments });
  } catch (error) {
    console.error('[GET_DEPARTMENTS]', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
