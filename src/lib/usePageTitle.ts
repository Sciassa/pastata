import { useEffect } from 'react';

export function usePageTitle(title?: string, opts: { noindex?: boolean } = {}) {
  useEffect(() => {
    document.title = title ? `${title} — PASTATA?!` : 'PASTATA?!';
    let meta: HTMLMetaElement | null = null;
    if (opts.noindex) {
      meta = document.createElement('meta');
      meta.name = 'robots';
      meta.content = 'noindex, nofollow';
      document.head.appendChild(meta);
    }
    return () => {
      meta?.remove();
    };
  }, [title, opts.noindex]);
}
