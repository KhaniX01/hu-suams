'use client';

// ============================================================
//  Admin — User Accounts Management Page
//  /admin/users
//
//  SECURITY:
//  - All data is fetched from /api/admin/users (server-enforced Admin role).
//  - Page uses useSession() to guard the UI, but the API enforces role
//    server-side independently (defence in depth).
//  - No mock/static data. All operations call the real API.
//  - Password hashes are never displayed.
// ============================================================

import { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search, Plus, Trash2, Edit2,
  UserCheck, UserX, ChevronLeft, ChevronRight, UserPlus, RefreshCw
} from 'lucide-react';
import { cn, getInitials } from '@/lib/utils';
import type { UserRole } from '@/types';

const ALL_ROLES: { value: UserRole | 'All'; label: string }[] = [
  { value: 'All', label: 'All Roles' },
  { value: 'Admin', label: 'Administrator' },
  { value: 'ViceChancellor', label: 'Vice Chancellor' },
  { value: 'Registrar', label: 'Registrar' },
  { value: 'Dean', label: 'Dean' },
  { value: 'Chairman', label: 'Chairman' },
  { value: 'HOD', label: 'Head of Department' },
  { value: 'Director', label: 'Director' },
  { value: 'Assistant', label: 'Assistant' },
  { value: 'AdmissionOfficer', label: 'Admission Officer' },
  { value: 'ExaminationOfficer', label: 'Examination Officer' },
  { value: 'Student', label: 'Student' },
  { value: 'Teacher', label: 'Teacher / Faculty' },
  { value: 'Parent', label: 'Parent / Guardian' },
  { value: 'Visitor', label: 'Visitor' },
  { value: 'Alumni', label: 'Alumni' },
];

export default function AdminUsersPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  // ── State ──────────────────────────────────────────────────────────────────
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const LIMIT = 15;

  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<any>(null);

  // Form state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [role, setRole] = useState<UserRole>('Student');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [cnic, setCnic] = useState('');
  const [universityId, setUniversityId] = useState('');
  const [password, setPassword] = useState('');
  const [isActiveForm, setIsActiveForm] = useState(true);

  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Pending registration requests (real data from /api/admin/registrations)
  const [pending, setPending] = useState<any[]>([]);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  // ── Client-side role guard ─────────────────────────────────────────────────
  // The API enforces this server-side too, but we redirect early for UX.
  useEffect(() => {
    if (status === 'loading') return;
    if (!session?.user || (session.user as any).role !== 'Admin') {
      router.replace('/');
    }
  }, [session, status, router]);

  // ── Fetch users from the real API ──────────────────────────────────────────
  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', String(LIMIT));
      if (search) params.set('search', search);
      if (roleFilter !== 'All') params.set('role', roleFilter);
      if (statusFilter === 'Active') params.set('status', 'active');
      if (statusFilter === 'Inactive') params.set('status', 'inactive');

      const res = await fetch(`/api/admin/users?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to fetch users');
      const json = await res.json();
      if (json.success) {
        setUsers(json.data);
        setTotalPages(json.meta?.totalPages ?? 1);
        setTotalUsers(json.meta?.total ?? 0);
      }
    } catch (err) {
      showMessage('Failed to load users. Please try again.', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, search, roleFilter, statusFilter]);

  useEffect(() => {
    if (session && (session.user as any).role === 'Admin') {
      fetchUsers();
    }
  }, [fetchUsers, session]);

  const fetchPending = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/registrations?status=pending');
      const json = await res.json();
      if (res.ok && json.success) setPending(json.data);
    } catch { /* non-fatal; users table still works */ }
  }, []);

  useEffect(() => {
    if (session && (session.user as any).role === 'Admin') fetchPending();
  }, [fetchPending, session]);

  const handleDecision = async (u: any, action: 'approve' | 'reject') => {
    let reason = '';
    if (action === 'reject') {
      const input = prompt(`Reject ${u.fullName}'s ${u.role} registration? Optional reason:`);
      if (input === null) return;
      reason = input;
    } else if (!confirm(`Approve ${u.fullName} as ${u.role}?`)) return;
    setDecidingId(u.id);
    try {
      const res = await fetch('/api/admin/registrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: u.id, action, reason }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showMessage(json.error || 'Failed to process registration', 'error');
      } else {
        showMessage(json.message);
      }
    } catch {
      showMessage('Network error.', 'error');
    } finally {
      setDecidingId(null);
      fetchPending();
      fetchUsers();
    }
  };

  const showMessage = (text: string, type: 'success' | 'error' = 'success') => {
    setMessage({ text, type });
    setTimeout(() => setMessage(null), 4000);
  };

  // ── Create user via API ────────────────────────────────────────────────────
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, email, password, role, mobileNumber, gender, cnic, universityId, isActive: isActiveForm }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showMessage(json.error || 'Failed to create user', 'error');
        return;
      }
      setCreateOpen(false);
      resetForm();
      showMessage('User account created successfully!');
      fetchUsers();
    } catch {
      showMessage('Network error. Please try again.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Update user via API ────────────────────────────────────────────────────
  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/users?userId=${selectedUser.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, role, mobileNumber }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showMessage(json.error || 'Failed to update user', 'error');
        return;
      }
      setEditOpen(false);
      resetForm();
      showMessage('User details updated successfully!');
      fetchUsers();
    } catch {
      showMessage('Network error. Please try again.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Toggle active/inactive status via API ──────────────────────────────────
  const handleToggleStatus = async (user: any) => {
    try {
      const newStatus = !user.isActive;
      const res = await fetch(`/api/admin/users?userId=${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: newStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showMessage(json.error || 'Failed to update status', 'error');
        return;
      }
      showMessage(`Account ${newStatus ? 'activated' : 'suspended'} successfully.`);
      fetchUsers();
    } catch {
      showMessage('Network error.', 'error');
    }
  };

  // ── Deactivate user via API ────────────────────────────────────────────────
  const handleDeactivate = async (userId: string) => {
    if (!confirm('Are you sure you want to deactivate this account?')) return;
    try {
      const res = await fetch(`/api/admin/users?userId=${userId}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showMessage(json.error || 'Failed to deactivate user', 'error');
        return;
      }
      showMessage('Account deactivated successfully.');
      fetchUsers();
    } catch {
      showMessage('Network error.', 'error');
    }
  };

  const resetForm = () => {
    setFullName(''); setEmail(''); setMobileNumber(''); setRole('Student');
    setGender('Male'); setCnic(''); setUniversityId(''); setPassword('');
    setIsActiveForm(true); setSelectedUser(null);
  };

  const openEdit = (u: any) => {
    setSelectedUser(u);
    setFullName(u.fullName);
    setMobileNumber(u.mobileNumber || '');
    setRole(u.role as UserRole);
    setEditOpen(true);
  };

  // ── Loading / access guard ─────────────────────────────────────────────────
  if (status === 'loading' || !session || (session.user as any).role !== 'Admin') {
    return <div className="py-20 text-center text-sm text-zinc-400">Loading...</div>;
  }

  return (
    <div className="max-w-6xl mx-auto py-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold font-display text-white">
            User Accounts Desk
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Manage registrations, assign role permissions, activate or suspend credentials. Total: {totalUsers} accounts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchUsers}
            className="p-2.5 rounded-xl border border-[var(--border)] bg-black/25 text-zinc-400 hover:text-white"
            title="Refresh"
          >
            <RefreshCw size={14} />
          </button>
          <button
            onClick={() => { resetForm(); setCreateOpen(true); }}
            className="px-4 py-2.5 rounded-xl text-xs font-bold bg-amber-500 text-black hover:bg-amber-400 flex items-center gap-1 shadow-lg shadow-amber-500/10"
          >
            <UserPlus size={14} /> Add User Account
          </button>
        </div>
      </div>

      {/* Message alerts */}
      <AnimatePresence>
        {message && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className={cn(
              'p-3.5 rounded-xl mb-6 border text-xs',
              message.type === 'success'
                ? 'border-emerald-500/20 bg-emerald-500/5 text-emerald-300'
                : 'border-red-500/20 bg-red-500/5 text-red-300'
            )}
          >
            {message.text}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pending Registration Requests */}
      {pending.length > 0 && (
        <div id="pending-registrations" className="glass-card rounded-2xl border border-amber-500/20 mb-6 overflow-hidden">
          <div className="px-4 py-3 border-b border-white/5 text-xs font-bold uppercase tracking-wider text-amber-400">
            Pending Registration Requests ({pending.length})
          </div>
          <div className="divide-y divide-white/5">
            {pending.map((u) => (
              <div key={u.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-white text-sm">{u.fullName} <span className="text-amber-400 text-xs">· {u.role}</span></div>
                  <div className="text-xs font-mono text-zinc-400">{u.email}{u.universityId ? ` · ID: ${u.universityId}` : ''}{u.cnic ? ` · CNIC: ${u.cnic}` : ''}</div>
                  <div className="text-[10px] text-zinc-500">Requested {u.createdAt ? new Date(u.createdAt).toLocaleString() : '—'}</div>
                </div>
                <div className="flex gap-2">
                  <button
                    id={`approve-${u.id}`}
                    disabled={decidingId === u.id}
                    onClick={() => handleDecision(u, 'approve')}
                    className="px-3 py-2 rounded-lg text-xs font-bold bg-green-500/10 hover:bg-green-500/20 text-green-400 disabled:opacity-50 flex items-center gap-1"
                  >
                    <UserCheck size={13} /> Approve
                  </button>
                  <button
                    id={`reject-${u.id}`}
                    disabled={decidingId === u.id}
                    onClick={() => handleDecision(u, 'reject')}
                    className="px-3 py-2 rounded-lg text-xs font-bold bg-red-500/10 hover:bg-red-500/20 text-red-400 disabled:opacity-50 flex items-center gap-1"
                  >
                    <UserX size={13} /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filters Toolbar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-6">
        <div className="relative w-full sm:max-w-xs">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-400" />
          <input
            type="search"
            placeholder="Search by name, email or ID..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full pl-9 pr-4 py-2.5 rounded-xl text-sm outline-none border border-[var(--border)] bg-black/25 text-white"
          />
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
          <select
            value={roleFilter}
            onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}
            className="p-2.5 rounded-xl border border-[var(--border)] bg-black/25 text-xs text-white"
          >
            {ALL_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="p-2.5 rounded-xl border border-[var(--border)] bg-black/25 text-xs text-white"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive / Pending</option>
          </select>
        </div>
      </div>

      {/* Users table */}
      <div className="glass-card rounded-2xl overflow-hidden border border-[var(--border)]">
        {loading ? (
          <div className="py-20 text-center text-sm text-zinc-400">Loading users...</div>
        ) : users.length === 0 ? (
          <div className="py-20 text-center">
            <div className="text-4xl mb-4">👥</div>
            <div className="font-bold text-white mb-2">No users found.</div>
            <p className="text-xs text-zinc-500">Adjust filters or add user accounts using the button above.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b text-xs font-bold uppercase tracking-wider bg-black/10" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                  <th className="p-4">User</th>
                  <th className="p-4">Email</th>
                  <th className="p-4">Assigned Role</th>
                  <th className="p-4">CNIC</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y text-sm" style={{ borderColor: 'var(--border)' }}>
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-white/5 transition-colors">
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-amber-500 text-black font-bold flex items-center justify-center text-sm flex-shrink-0">
                          {getInitials(u.fullName)}
                        </div>
                        <div>
                          <div className="font-semibold text-white">{u.fullName}</div>
                          {u.universityId && <div className="text-[10px] font-mono text-amber-400">ID: {u.universityId}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="p-4 text-white font-mono text-xs">{u.email}</td>
                    <td className="p-4 font-semibold text-white">{u.role}</td>
                    <td className="p-4 text-zinc-400 font-mono text-xs">{u.cnic || '—'}</td>
                    <td className="p-4">
                      <span className={cn(
                        'px-2.5 py-0.5 rounded-full text-[10px] font-bold border uppercase',
                        u.isActive
                          ? 'text-green-400 border-green-500/20 bg-green-500/5'
                          : 'text-amber-400 border-amber-500/20 bg-amber-500/5'
                      )}>
                        {u.isActive ? 'Active' : 'Pending/Inactive'}
                      </span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          onClick={() => openEdit(u)}
                          className="p-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-400"
                          title="Edit user"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          onClick={() => handleToggleStatus(u)}
                          className={cn('p-2 rounded-lg', u.isActive
                            ? 'bg-red-500/10 hover:bg-red-500/20 text-red-400'
                            : 'bg-green-500/10 hover:bg-green-500/20 text-green-400'
                          )}
                          title={u.isActive ? 'Suspend Account' : 'Activate Account'}
                        >
                          {u.isActive ? <UserX size={13} /> : <UserCheck size={13} />}
                        </button>
                        <button
                          onClick={() => handleDeactivate(u.id)}
                          className="p-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400"
                          title="Deactivate account"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-4 text-xs text-zinc-400">
          <span>Page {page} of {totalPages}</span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="p-2 rounded-lg border border-[var(--border)] bg-black/25 disabled:opacity-40"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="p-2 rounded-lg border border-[var(--border)] bg-black/25 disabled:opacity-40"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Add User Modal */}
      <AnimatePresence>
        {createOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85">
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="w-full max-w-md glass-card rounded-2xl p-6 border border-[var(--border)]">
              <div className="flex justify-between items-center mb-6 pb-2 border-b border-white/5">
                <h3 className="font-bold text-white text-base">Add User Account</h3>
                <button onClick={() => setCreateOpen(false)} className="text-zinc-400 hover:text-white">✕</button>
              </div>

              <form onSubmit={handleCreate} className="flex flex-col gap-4 text-xs text-white">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold uppercase mb-1 text-zinc-400">Full Name *</label>
                    <input type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full p-2.5 rounded-lg border border-white/5 bg-black/25 text-white" />
                  </div>
                  <div>
                    <label className="block font-semibold uppercase mb-1 text-zinc-400">Email Address *</label>
                    <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full p-2.5 rounded-lg border border-white/5 bg-black/25 text-white" />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold uppercase mb-1 text-zinc-400">Password *</label>
                    <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full p-2.5 rounded-lg border border-white/5 bg-black/25 text-white" placeholder="Min. 8 characters" />
                  </div>
                  <div>
                    <label className="block font-semibold uppercase mb-1 text-zinc-400">Mobile Number</label>
                    <input type="text" value={mobileNumber} onChange={(e) => setMobileNumber(e.target.value)} className="w-full p-2.5 rounded-lg border border-white/5 bg-black/25 text-white" />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold uppercase mb-1 text-zinc-400">National CNIC</label>
                    <input type="text" placeholder="XXXXX-XXXXXXX-X" value={cnic} onChange={(e) => setCnic(e.target.value)} className="w-full p-2.5 rounded-lg border border-white/5 bg-black/25 text-white" />
                  </div>
                  <div>
                    <label className="block font-semibold uppercase mb-1 text-zinc-400">University ID</label>
                    <input type="text" placeholder="Optional" value={universityId} onChange={(e) => setUniversityId(e.target.value)} className="w-full p-2.5 rounded-lg border border-white/5 bg-black/25 text-white" />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold uppercase mb-1 text-zinc-400">Assign Role *</label>
                    <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className="w-full p-2.5 rounded-lg border border-white/5 bg-black/25 text-white">
                      {ALL_ROLES.filter(r => r.value !== 'All').map(r => (
                        <option key={r.value} value={r.value}>{r.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col justify-end">
                    <label className="block font-semibold uppercase mb-1 text-zinc-400">Account Status</label>
                    <div className="flex items-center gap-2 p-2.5">
                      <input type="checkbox" id="isActiveCreate" checked={isActiveForm} onChange={(e) => setIsActiveForm(e.target.checked)} className="w-4 h-4" />
                      <label htmlFor="isActiveCreate" className="text-zinc-300">Active</label>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-2 mt-4 pt-4 border-t border-white/5">
                  <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-lg bg-zinc-800 text-white font-semibold">Cancel</button>
                  <button type="submit" disabled={submitting} className="px-5 py-2 rounded-lg bg-amber-500 text-black font-bold hover:bg-amber-400 disabled:opacity-60">
                    {submitting ? 'Creating...' : 'Create Account'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit User Modal */}
      <AnimatePresence>
        {editOpen && selectedUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85">
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="w-full max-w-md glass-card rounded-2xl p-6 border border-[var(--border)]">
              <div className="flex justify-between items-center mb-6 pb-2 border-b border-white/5">
                <h3 className="font-bold text-white text-base">Edit User Account</h3>
                <button onClick={() => setEditOpen(false)} className="text-zinc-400 hover:text-white">✕</button>
              </div>

              <form onSubmit={handleEditSave} className="flex flex-col gap-4 text-xs text-white">
                <div>
                  <label className="block font-semibold uppercase mb-1 text-zinc-400">Full Name *</label>
                  <input type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full p-2.5 rounded-lg border border-white/5 bg-black/25 text-white" />
                </div>

                <div>
                  <label className="block font-semibold uppercase mb-1 text-zinc-400">Mobile Number</label>
                  <input type="text" value={mobileNumber} onChange={(e) => setMobileNumber(e.target.value)} className="w-full p-2.5 rounded-lg border border-white/5 bg-black/25 text-white" />
                </div>

                <div>
                  <label className="block font-semibold uppercase mb-1 text-zinc-400">Assign Role</label>
                  <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className="w-full p-2.5 rounded-lg border border-white/5 bg-black/25 text-white">
                    {ALL_ROLES.filter(r => r.value !== 'All').map(r => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                </div>

                <div className="flex justify-end gap-2 mt-4 pt-4 border-t border-white/5">
                  <button type="button" onClick={() => setEditOpen(false)} className="px-4 py-2 rounded-lg bg-zinc-800 text-white font-semibold">Cancel</button>
                  <button type="submit" disabled={submitting} className="px-5 py-2 rounded-lg bg-amber-500 text-black font-bold hover:bg-amber-400 disabled:opacity-60">
                    {submitting ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
