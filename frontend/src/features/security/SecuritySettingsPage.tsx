import { useSessionStore } from '../auth/stores/sessionStore';
import React, { useState } from 'react';
import { apiClient } from '../../core/api/apiClient';

export const SecuritySettingsPage: React.FC = () => {
  const user = useSessionStore(state => state.user);
  const [internal, setInternal] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [chainResult, setChainResult] = useState<{ valid: boolean; checkedRows?: number } | null>(null);

  const handleSetPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    try {
      await apiClient.post('/security/passcode', { passcode, internal });
      setPasscode('');
      setStatusMsg(internal ? 'Organization internal passcode updated.' : 'Verification passcode updated.');
    } catch (err: any) {
      setStatusMsg(err?.response?.data?.message || 'Failed to update passcode.');
    }
  };

  const handleVerifyChain = async () => {
    const res = await apiClient.get('/security/audit-logs/verify');
    setChainResult(res.data?.data || res.data);
  };

  return (
    <div className="space-y-6 p-6">
      <div className="border-b border-slate-200 pb-3">
        <h1 className="text-lg font-semibold text-slate-900">Security &amp; Confidential Access</h1>
        <p className="text-xs text-slate-500">Manage personal step-up verification and audit chain integrity.</p>
      </div>

      <section className="max-w-lg rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900">{internal ? 'Organization internal passcode' : 'My Verification Passcode'}</h2>
        {(user?.role === 'ADMIN' || user?.globalRole === 'SUPER_ADMIN') && (
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={internal} onChange={e => {
              setInternal(e.target.checked);
              setPasscode('');
              setStatusMsg(null);
            }} />
            Set shared internal access for this organization
          </label>
        )}
        <form onSubmit={handleSetPasscode} className="mt-3 space-y-3">
          <input
            type="password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="New passcode (min 6 chars, include a digit)"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
            required
          />
          <button
            type="submit"
            className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            {internal ? 'Save shared passcode' : 'Save personal passcode'}
          </button>
          {statusMsg && <p className="text-xs text-slate-600">{statusMsg}</p>}
        </form>
      </section>

      <section className="max-w-lg rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900">Security Audit Log Integrity</h2>
        <div className="mt-3 flex items-center gap-3">
          <button
            type="button"
            onClick={handleVerifyChain}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Verify Hash Chain
          </button>
          {chainResult && (
            <span className={`text-xs font-medium ${chainResult.valid ? 'text-emerald-700' : 'text-red-700'}`}>
              {chainResult.valid
                ? `Valid (${chainResult.checkedRows ?? 0} rows verified)`
                : 'Tamper detected in audit chain'}
            </span>
          )}
        </div>
      </section>
    </div>
  );
};
