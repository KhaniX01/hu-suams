'use client';

import { useState, useEffect } from 'react';
import {
  Search, Filter, Eye, ChevronLeft, ChevronRight, CheckCircle2,
  XCircle, Clock, Calendar, Mail, FileText
} from 'lucide-react';
import { cn, getStatusColor } from '@/lib/utils';

export default function AdminAppointmentsPage() {
  const [appointments, setAppointments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadAppointments = async () => {
    try {
      const res = await fetch('/api/appointments?limit=100');
      const json = await res.json();
      if (res.ok && json.success) {
        setAppointments(
          json.data.map((a: any) => ({
            ...a,
            priority: a.isUrgent ? 'High' : 'Medium',
            appointmentDate: a.appointmentDate ? String(a.appointmentDate).slice(0, 10) : '',
            bookedBy: a.bookedBy || { fullName: a.applicantName || 'Applicant' },
            official: { title: a.official?.title || '', user: { fullName: a.official?.user?.fullName || 'Official' } },
          }))
        );
      }
    } catch {
      /* leave list empty */
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAppointments();
  }, []);

  const decide = async (id: string, status: 'Approved' | 'Rejected') => {
    const body: any = { status };
    if (status === 'Rejected') {
      const reason = prompt('Reason for rejection (optional):');
      if (reason === null) return;
      if (reason) body.rejectionReason = reason;
    }
    const res = await fetch(`/api/appointments/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    setActionMsg(res.ok && json.success ? `Appointment ${status.toLowerCase()}.` : json.error || 'Action failed');
    setTimeout(() => setActionMsg(null), 4000);
    loadAppointments();
  };

  const filteredAppts = appointments.filter((a) => {
    const q = search.toLowerCase();
    const matchesSearch =
      (a.appointmentNo || '').toLowerCase().includes(q) ||
      (a.bookedBy?.fullName || '').toLowerCase().includes(q) ||
      (a.bookedBy?.email || '').toLowerCase().includes(q) ||
      (a.official?.user?.fullName || '').toLowerCase().includes(q);

    const matchesStatus = statusFilter === 'All' || a.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  return (
    <div className="max-w-6xl mx-auto py-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold font-display text-white">
            Global Appointment Ledger
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            System-wide timeline monitoring of all active, approved, or pending meetings.
          </p>
        </div>
      </div>

      {actionMsg && (
        <div className="p-3.5 rounded-xl mb-6 border border-amber-500/20 bg-amber-500/5 text-xs text-amber-300">{actionMsg}</div>
      )}

      {/* Filter toolbar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-6">
        <div className="relative w-full sm:max-w-xs">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-400" />
          <input
            type="search"
            placeholder="Search by ID, applicant, or official..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 rounded-xl text-sm outline-none border border-[var(--border)] bg-black/25 text-white"
          />
        </div>

        <div className="w-full sm:w-auto flex justify-end">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="p-2.5 rounded-xl border border-[var(--border)] bg-black/25 text-xs text-white"
          >
            <option value="All">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="glass-card rounded-2xl overflow-hidden border border-[var(--border)]">
        {loading ? (
          <div className="py-20 text-center text-sm">Loading ledger...</div>
        ) : filteredAppts.length === 0 ? (
          <div className="py-20 text-center">
            <div className="text-4xl mb-4">📅</div>
            <div className="font-bold text-white mb-2">No schedules logged.</div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b text-xs font-bold uppercase tracking-wider bg-black/10" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                  <th className="p-4">ID</th>
                  <th className="p-4">Applicant</th>
                  <th className="p-4">Official Target</th>
                  <th className="p-4">Schedule Date/Time</th>
                  <th className="p-4">Priority</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y text-sm" style={{ borderColor: 'var(--border)' }}>
                {filteredAppts.map((a) => (
                  <tr key={a.id} className="hover:bg-white/5 transition-colors">
                    <td className="p-4 font-mono font-bold text-amber-400">{a.appointmentNo}</td>
                    <td className="p-4 text-white font-semibold">
                      {a.bookedBy.fullName}
                      {a.isGuest && <span className="ml-2 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border text-zinc-300 border-white/10 bg-white/5">Guest</span>}
                      {a.bookedBy.email && <div className="text-[10px] font-mono text-zinc-500 font-normal">{a.bookedBy.email}</div>}
                    </td>
                    <td className="p-4 text-zinc-300">{a.official.user.fullName} ({a.official.title})</td>
                    <td className="p-4">
                      <div className="text-white">{a.appointmentDate}</div>
                      <div className="text-[10px] font-mono text-zinc-500">{a.startTime} - {a.endTime}</div>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold border uppercase ${a.priority === 'High' ? 'text-red-400 border-red-500/20 bg-red-500/5' : 'text-amber-400 border-amber-500/20 bg-amber-500/5'}`}>
                        {a.priority}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className={cn('px-2.5 py-0.5 rounded-full text-xs font-bold border uppercase', getStatusColor(a.status))}>
                        {a.status}
                      </span>
                    </td>
                    <td className="p-4">
                      {a.status === 'Pending' ? (
                        <div className="flex gap-2">
                          <button onClick={() => decide(a.id, 'Approved')} className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-green-500/10 hover:bg-green-500/20 text-green-400">Approve</button>
                          <button onClick={() => decide(a.id, 'Rejected')} className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-red-500/10 hover:bg-red-500/20 text-red-400">Reject</button>
                        </div>
                      ) : <span className="text-zinc-600 text-xs">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
