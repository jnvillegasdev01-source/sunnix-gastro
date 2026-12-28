'use client';

import { FormEvent, useState } from 'react';
import { apiFetch } from '@/lib/api';

export interface StaffSession {
  accessToken: string;
  refreshToken: string;
  user: {
    sub: string;
    email: string;
    fullName: string;
    role: string;
    organizationId: string;
    branchId: string | null;
  };
}

export function StaffLoginCard({
  title,
  defaultEmail,
  onAuthenticated,
}: {
  title: string;
  defaultEmail: string;
  onAuthenticated: (session: StaffSession) => void;
}) {
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState('Password123!');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const session = await apiFetch<StaffSession>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de autenticación');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <div className="rounded-3xl border border-[#27272E] bg-[#18181C] p-7 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-b from-[#D92B2B] to-[#9E1B1B] shadow-md shadow-[#C8232C]/30">
            <span className="font-display text-sm font-bold text-white">A</span>
          </div>
          <div>
            <p className="font-display text-sm font-bold tracking-[0.14em] text-[#F5F2EB]">
              ARGENTO
            </p>
            <p className="text-[11px] font-medium text-[#C89B54]">
              Sunnix Gastro · Portal Operativo
            </p>
          </div>
        </div>

        <h1 className="mt-5 text-xl font-bold text-[#F5F2EB]">{title}</h1>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#9A989E]">
              Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#27272E] bg-[#0E0E10] px-3.5 py-2.5 text-sm text-[#F5F2EB] focus:border-[#C8232C] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#9A989E]">
              Contraseña
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#27272E] bg-[#0E0E10] px-3.5 py-2.5 text-sm text-[#F5F2EB] focus:border-[#C8232C] focus:outline-none"
            />
          </div>
          {error && <p className="text-xs font-medium text-[#F87171]">{error}</p>}
          <button
            disabled={loading}
            type="submit"
            className="w-full rounded-xl bg-gradient-to-r from-[#D92B2B] to-[#B91C1C] py-3 text-sm font-bold text-white shadow-lg shadow-[#C8232C]/25 transition-opacity hover:opacity-95 disabled:opacity-50"
          >
            {loading ? 'Ingresando...' : 'Ingresar'}
          </button>
        </form>
      </div>
    </main>
  );
}
