import { useState, type Dispatch, type SetStateAction } from 'react';

/** Follow the supplied default until the user edits it. Discard edits when the record changes. */
export function useDraftValue<T>(initial: T, key: unknown): [T, Dispatch<SetStateAction<T>>] {
  const [draft, setDraft] = useState<{ key: unknown; value: T } | null>(null);
  if (draft && !Object.is(key, draft.key)) setDraft(null);
  const value = draft && Object.is(key, draft.key) ? draft.value : initial;
  const update: Dispatch<SetStateAction<T>> = next => {
    setDraft(previous => {
      const current = previous && Object.is(previous.key, key) ? previous.value : initial;
      return { key, value: typeof next === 'function' ? (next as (v: T) => T)(current) : next };
    });
  };
  return [value, update];
}
