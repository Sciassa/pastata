import { useEffect, useState } from 'react';
import { useAuth } from '@/state/auth';
import type { DiaryPhoto } from '@/lib/backend';

/**
 * Foto privata: servita dal server solo a chi ha la sessione giusta, mai dalla cache del service worker né da URL pubblici.
 * Una foto appena caricata può non essere ancora leggibile per qualche secondo: si riprova da soli prima di arrendersi.
 */
const RETRY_MS = [2500, 5000, 10000];
export function PrivatePhoto({ photo, alt, className, sizes = '(min-width: 900px) 50vw, 100vw', eager = false }: { photo: DiaryPhoto; alt: string; className?: string; sizes?: string; eager?: boolean }) {
  const { backend } = useAuth();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    setFailed(false);
    setAttempt(0);
    setLoaded(false);
    backend
      ?.photoUrl(photo.path)
      .then((u) => alive && setUrl(u || null))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [backend, photo.path]);
  const ratio = photo.width && photo.height ? `${photo.width} / ${photo.height}` : '4 / 5';
  return (
    <span className={`private-photo ${className ?? ''}`} style={{ aspectRatio: ratio }}>
      {url && !failed ? (
        <img
          src={attempt && !url.startsWith('data:') && !url.startsWith('blob:') ? `${url}${url.includes('?') ? '&' : '?'}r=${attempt}` : url}
          alt={alt}
          className={loaded ? 'is-loaded' : undefined}
          onLoad={() => setLoaded(true)}
          width={photo.width ?? undefined}
          height={photo.height ?? undefined}
          sizes={sizes}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            const wait = RETRY_MS[attempt];
            if (wait === undefined) setFailed(true);
            else window.setTimeout(() => setAttempt((a) => a + 1), wait);
          }}
        />
      ) : failed ? (
        <span className="private-photo__error t-small">Foto non disponibile</span>
      ) : null}
    </span>
  );
}
