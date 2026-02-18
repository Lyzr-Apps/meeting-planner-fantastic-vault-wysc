'use client';

import { useEffect } from 'react';

/**
 * Listens for ARCHITECT_APPLY_THEME postMessages from the Architect parent frame
 * and applies the received CSS variable map to the [data-theme-wrapper] element.
 * This enables deterministic, zero-rebuild theme switching from the Architect UI.
 */
export function ThemeOverrideListener() {
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data || event.data.type !== 'ARCHITECT_APPLY_THEME') return;

      const vars = event.data.vars as Record<string, string> | undefined;
      if (!vars || typeof vars !== 'object') return;

      const wrapper = document.querySelector('[data-theme-wrapper]') as HTMLElement | null;
      if (!wrapper) return;

      Object.entries(vars).forEach(([key, val]) => {
        if (typeof val === 'string') {
          wrapper.style.setProperty(key, val);
        }
      });
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  return null;
}
