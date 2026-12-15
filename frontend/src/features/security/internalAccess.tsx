import { useState } from 'react';
import { create } from 'zustand';

export function avatarTap(previous: { count: number; last: number }, now: number) {
  const count = now - previous.last > 2500 ? 1 : previous.count + 1;
  return { count: count % 10, last: now, prompt: count === 10 };
}

let timeout: ReturnType<typeof setTimeout>;
export const useInternalAccess = create<{ token: string | null; expires: number }>(() => ({ token: null, expires: 0 }));

export function lockInternal(reload = true) {
  if (!useInternalAccess.getState().token) return;
  clearTimeout(timeout);
  useInternalAccess.setState({ token: null, expires: 0 });
  // Drop all cached queries, open details and unsaved internal form values.
  if (reload) window.location.reload();
}

export function unlockInternal(token: string, seconds: number) {
  clearTimeout(timeout);
  const ttl = Math.min(300, seconds) * 1000;
  if (!token || !Number.isFinite(ttl) || ttl <= 0) return;
  useInternalAccess.setState({ token, expires: Date.now() + ttl });
  timeout = setTimeout(() => lockInternal(), ttl);
}

if (typeof window !== 'undefined') {
  const check = () => {
    if (Date.now() >= useInternalAccess.getState().expires) lockInternal();
  };
  window.addEventListener('pageshow', check);
  document.addEventListener?.('visibilitychange', check);
}

export function useInternalEntry(editing: boolean) {
  const unlocked = useInternalAccess(state => Boolean(state.token));
  const [checked, setChecked] = useState(false);
  const active = !editing && checked;
  return {
    control: unlocked && !editing && (
      <label className="inline-flex items-center gap-2 text-sm font-medium text-blue-800">
        <input type="checkbox" checked={checked} onChange={event => setChecked(event.target.checked)} />
        Internal entry
      </label>
    ),
    options: active ? { headers: { 'x-internal-entry': '1' } } : undefined,
  };
}

export function InternalNumber({ value, change }: { value?: string; change: (value: string) => void }) {
  const unlocked = useInternalAccess(state => Boolean(state.token));
  if (!unlocked) return null;
  return (
    <label className="inline-flex items-center gap-2 text-xs font-medium text-blue-800">
      <input type="checkbox" checked={/^INT-/i.test(value || '')}
        onChange={event => change(event.target.checked ? 'INT-' + (value || '') : (value || '').replace(/^INT-/i, ''))} />
      Internal number (INT-)
    </label>
  );
}
