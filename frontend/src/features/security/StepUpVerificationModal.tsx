import React, { useState } from 'react';
import { apiClient } from '../../core/api/apiClient';
import { stepUpTokenStore } from './stepUpTokenStore';

interface StepUpVerificationModalProps {
  open: boolean;
  actionScope: string;
  onVerified: (token: string, expiresIn: number) => void;
  onClose: () => void;
}

export const StepUpVerificationModal: React.FC<StepUpVerificationModalProps> = ({
  open,
  actionScope,
  onVerified,
  onClose,
}) => {
  const [passcode, setPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.post('/security/verify', { passcode, actionScope });
      const result = res?.data?.data ?? res?.data ?? res;
      const token = result?.token;
      if (token) {
        if (actionScope !== 'internal-data') stepUpTokenStore.set(token, actionScope);
        setPasscode('');
        onVerified(token, result.expiresIn);
      } else {
        setError('Verification failed');
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Verification failed. Please check your passcode.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="step-up-title"
    >
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h2 id="step-up-title" className="text-base font-semibold text-slate-900">
          {actionScope === 'internal-data' ? 'Unlock internal data' : 'Step-Up Verification Required'}
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          {actionScope === 'internal-data'
            ? 'Enter your organization’s internal passcode. Access expires within five minutes. Save your work before it locks.'
            : 'Enter your personal verification passcode to continue.'}
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="step-up-passcode" className="block text-xs font-medium text-slate-700">
              Verification Passcode
            </label>
            <input
              id="step-up-passcode"
              type="password"
              autoFocus
              required
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              placeholder="Enter passcode"
            />
          </div>

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !passcode}
              className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? 'Verifying...' : 'Verify'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
