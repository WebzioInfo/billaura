import { useCallback, useState, useSyncExternalStore } from 'react';

// The dropdowns have uniform row heights. Subscribe to the mounted portal's
// viewport and render only visible rows plus a small buffer on either side.
export function useFixedRows(count: number, size: number) {
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  const subscribe = useCallback((notify: () => void) => {
    if (!viewport) return () => {};
    const observer = new ResizeObserver(notify);
    observer.observe(viewport);
    viewport.addEventListener('scroll', notify, { passive: true });
    return () => {
      observer.disconnect();
      viewport.removeEventListener('scroll', notify);
    };
  }, [viewport]);
  const snapshot = useSyncExternalStore(subscribe, () =>
    viewport ? [Math.floor(viewport.scrollTop / size), viewport.clientHeight].join(',') : '0,0'
  );
  const [offset, height] = snapshot.split(',').map(Number);
  const visible = Math.ceil(height / size) + 1;
  const first = Math.max(0, Math.min(offset, count - visible) - 5);
  const end = Math.min(count, first + visible + 10);
  const rows = Array.from({ length: end - first }, (_, i) => ({
    index: first + i, size, start: (first + i) * size,
  }));

  function scrollToIndex(index: number) {
    if (!viewport || index < 0 || index >= count) return;
    const top = index * size;
    const bottom = top + size + 8; // p-1 on both sides of the list
    if (top < viewport.scrollTop) viewport.scrollTo({ top });
    else if (bottom > viewport.scrollTop + viewport.clientHeight) {
      viewport.scrollTo({ top: bottom - viewport.clientHeight });
    }
  }

  return { setViewport, rows, totalSize: count * size, scrollToIndex };
}
