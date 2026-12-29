import { useEffect, useRef } from 'react';

// Makes the browser ask "Leave site?" when the tab is closed or refreshed
// while `hasUnsaved()` is true.
export function useUnsavedWarning(hasUnsaved) {
  const check = useRef(hasUnsaved);
  useEffect(() => { check.current = hasUnsaved; });
  useEffect(() => {
    const warn = (e) => { if (check.current()) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
}
