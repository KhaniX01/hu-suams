import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { executeDB, readLocalDB } from '@/lib/db';

const DEFAULT_PROGRAMS = [
  { id: 'bs-cs', name: 'BS Computer Science', degree: 'BS', departmentId: 'cs' },
  { id: 'bs-it', name: 'BS Information Technology', degree: 'BS', departmentId: 'cs' },
  { id: 'bs-se', name: 'BS Software Engineering', degree: 'BS', departmentId: 'cs' },
  { id: 'bs-ds', name: 'BS Data Science', degree: 'BS', departmentId: 'cs' },
  { id: 'bs-cy', name: 'BS Cyber Security', degree: 'BS', departmentId: 'cs' },
  { id: 'bs-ai', name: 'BS Artificial Intelligence', degree: 'BS', departmentId: 'ai' },
  { id: 'bs-math', name: 'BS Mathematics', degree: 'BS', departmentId: 'math' },
  { id: 'bs-phys', name: 'BS Physics', degree: 'BS', departmentId: 'phys' },
  { id: 'bs-chem', name: 'BS Chemistry', degree: 'BS', departmentId: 'chem' },
  { id: 'bs-bot', name: 'BS Botany', degree: 'BS', departmentId: 'bot' },
  { id: 'bs-zoo', name: 'BS Zoology', degree: 'BS', departmentId: 'zoo' },
  { id: 'bs-biotech', name: 'BS Biotechnology', degree: 'BS', departmentId: 'biotech' },
  { id: 'pharm-d', name: 'Doctor of Pharmacy (Pharm-D)', degree: 'Pharm-D', departmentId: 'pharm' },
  { id: 'econ-bs', name: 'BS Economics', degree: 'BS', departmentId: 'econ' },
  { id: 'bba', name: 'BBA Business Administration', degree: 'BBA', departmentId: 'mgmt' },
  { id: 'llb', name: 'LLB (5 Years)', degree: 'LLB', departmentId: 'law' },
  { id: 'bs-eng', name: 'BS English', degree: 'BS', departmentId: 'eng' },
  { id: 'bs-urdu', name: 'BS Urdu', degree: 'BS', departmentId: 'urdu' },
  { id: 'bs-arch', name: 'BS Archaeology', degree: 'BS', departmentId: 'arch' },
];

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const departmentId = searchParams.get('departmentId');

    const programs = await executeDB(
      async () => {
        return await prisma.program.findMany({
          where: {
            isActive: true,
            ...(departmentId ? { departmentId } : {}),
          },
          orderBy: { name: 'asc' },
        });
      },
      async () => {
        const db = await readLocalDB();
        let list = (db.programs && db.programs.length > 0) ? db.programs : DEFAULT_PROGRAMS;
        if (departmentId) {
          list = list.filter((p: any) => p.departmentId === departmentId);
        }
        return list;
      }
    );

    return NextResponse.json({ success: true, data: programs });
  } catch (error) {
    console.error('[GET_PROGRAMS]', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
