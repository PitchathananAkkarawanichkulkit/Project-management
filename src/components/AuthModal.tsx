import React, { useEffect, useState } from 'react';
import {
  Database,
  LogIn,
  LogOut,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { tr } from '@shared/i18n';
import type {
  AppLanguage,
  AuthStatus,
  AuthUser,
  UserRole,
} from '@shared/types';

interface AuthModalProps {
  lang: AppLanguage;
  authStatus: AuthStatus;
  dbPath: string;
  onClose: () => void;
  onAuthChanged: (nextStatus: AuthStatus) => void;
}

const ROLE_BADGE: Record<UserRole, string> = {
  admin: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  member: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  viewer: 'bg-slate-100 text-slate-600 border-slate-200',
};

export const AuthModal: React.FC<AuthModalProps> = ({
  lang,
  authStatus,
  dbPath,
  onClose,
  onAuthChanged,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(
    authStatus.hasUsers && !authStatus.user ? 'login' : 'register'
  );
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>(authStatus.hasUsers ? 'member' : 'admin');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [users, setUsers] = useState<AuthUser[]>([]);

  const loadUsers = async () => {
    if (!window.voxpilot.auth) return;
    try {
      const list = await window.voxpilot.auth.listUsers();
      setUsers(list);
    } catch {
      // ignore if viewer/unauthenticated
    }
  };

  useEffect(() => {
    if (authStatus.user?.role === 'admin' || !authStatus.hasUsers) {
      void loadUsers();
    }
  }, [authStatus]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.voxpilot.auth || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      if (mode === 'login') {
        const res = await window.voxpilot.auth.login({ username, password });
        if (!res.ok || !res.user) {
          setError(res.error || tr(lang, 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง', 'Invalid credentials'));
          return;
        }
        const status = await window.voxpilot.auth.getStatus();
        onAuthChanged(status);
        onClose();
      } else {
        const res = await window.voxpilot.auth.register({
          username,
          displayName: displayName.trim() || username.trim(),
          password,
          role: authStatus.hasUsers ? role : 'admin',
        });
        if (!res.ok) {
          setError(res.error || tr(lang, 'ไม่สามารถสร้างบัญชีได้', 'Could not create account'));
          return;
        }
        setUsername('');
        setDisplayName('');
        setPassword('');
        const wasFirstAdmin = !authStatus.hasUsers;
        const status = await window.voxpilot.auth.getStatus();
        onAuthChanged(status);
        if (wasFirstAdmin) {
          onClose();
        } else {
          await loadUsers();
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (!window.voxpilot.auth) return;
    await window.voxpilot.auth.logout();
    const status = await window.voxpilot.auth.getStatus();
    onAuthChanged(status);
  };

  const handleDeleteUser = async (id: string) => {
    if (!window.voxpilot.auth) return;
    await window.voxpilot.auth.deleteUser(id);
    await loadUsers();
    const status = await window.voxpilot.auth.getStatus();
    onAuthChanged(status);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-100 bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--theme-panel)] text-[var(--theme-sidebar)]">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {tr(lang, 'บัญชีทีม & สิทธิ์การใช้งาน (Team Auth)', 'Team Accounts & Roles')}
              </h2>
              <p className="text-xs text-slate-400">
                {tr(
                  lang,
                  'กำหนดบัญชีทีมและสิทธิ์ Admin / Member / Viewer บนฐานข้อมูล',
                  'Manage team accounts with Admin / Member / Viewer permissions'
                )}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Active Database Engine Banner */}
        <div className="mb-4 flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
          <Database className="h-4 w-4 shrink-0 text-emerald-600" />
          <div className="min-w-0">
            <div className="font-bold">
              {authStatus.dbEngine === 'postgres'
                ? 'Supabase PostgreSQL (Cloud 24/7 Connected)'
                : authStatus.dbEngine === 'sqlite'
                ? 'Local SQLite Database'
                : 'Browser Standalone Storage'}
            </div>
            <div className="truncate font-mono text-[10.5px] text-emerald-700/80">{dbPath}</div>
          </div>
        </div>

        {/* Currently Signed-In Card */}
        {authStatus.user && (
          <div className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
            <div>
              <div className="font-semibold text-slate-900">
                {authStatus.user.displayName}{' '}
                <span className="font-normal text-slate-500">(@{authStatus.user.username})</span>
              </div>
              <span
                className={`mt-1 inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${
                  ROLE_BADGE[authStatus.user.role]
                }`}
              >
                {authStatus.user.role}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              {tr(lang, 'ออกจากระบบ', 'Sign Out')}
            </button>
          </div>
        )}

        {/* Mode Switcher */}
        {(!authStatus.user || authStatus.user.role === 'admin') && (
          <div className="mb-4 flex gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs">
            {authStatus.hasUsers && !authStatus.user && (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 font-semibold transition ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                <LogIn className="h-3.5 w-3.5" />
                {tr(lang, 'เข้าสู่ระบบ', 'Sign In')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 font-semibold transition ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              {authStatus.user?.role === 'admin'
                ? tr(lang, 'เพิ่มสมาชิกทีมใหม่', 'Add Team Account')
                : tr(lang, 'สร้างบัญชีแรก (Admin)', 'Create First Admin')}
            </button>
          </div>
        )}

        {/* Login / Register Form */}
        {(!authStatus.user || authStatus.user.role === 'admin') && (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                {tr(lang, 'ชื่อผู้ใช้ (Username) *', 'Username *')}
              </label>
              <input
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="เช่น admin, nida, somchai"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  {tr(lang, 'ชื่อที่แสดง (Display Name)', 'Display Name')}
                </label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={tr(lang, 'เช่น นิดา (PM)', 'e.g. Nida (PM)')}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                {tr(lang, 'รหัสผ่าน (Password) *', 'Password *')}
              </label>
              <input
                required
                type="password"
                minLength={4}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="อย่างน้อย 4 ตัวอักษร"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[var(--theme-sidebar)] focus:bg-white focus:outline-none"
              />
            </div>

            {mode === 'register' && authStatus.hasUsers && (
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  {tr(lang, 'สิทธิ์การใช้งาน (Role)', 'Role')}
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
                >
                  <option value="admin">Admin — จัดการทุกอย่างและผู้ใช้</option>
                  <option value="member">Member — สร้าง/แก้ไขงานและเอกสาร</option>
                  <option value="viewer">Viewer — ดูอย่างเดียว (Read-Only)</option>
                </select>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="theme-btn-primary w-full rounded-lg py-2.5 text-xs font-semibold disabled:opacity-40"
            >
              {submitting
                ? tr(lang, 'กำลังดำเนินการ...', 'Processing...')
                : mode === 'login'
                ? tr(lang, 'เข้าสู่ระบบ', 'Sign In')
                : tr(lang, 'สร้างบัญชีผู้ใช้', 'Create Account')}
            </button>
          </form>
        )}

        {/* Team Users List (visible to Admin) */}
        {users.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4 space-y-2 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-slate-900">
              <Users className="h-4 w-4 text-[var(--theme-sidebar)]" />
              {tr(lang, `บัญชีผู้ใช้ในระบบ (${users.length})`, `Team Accounts (${users.length})`)}
            </div>
            <div className="space-y-1.5">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                >
                  <div>
                    <span className="font-bold text-slate-900">{u.displayName}</span>
                    <span className="ml-1.5 text-slate-400">@{u.username}</span>
                    <span
                      className={`ml-2 rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase ${
                        ROLE_BADGE[u.role]
                      }`}
                    >
                      {u.role}
                    </span>
                  </div>
                  {authStatus.user?.role === 'admin' && authStatus.user.id !== u.id && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteUser(u.id)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
