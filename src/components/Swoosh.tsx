/** Il "colpo" rosso del marchio: fascia curva con un filo bianco. Solo decorazione. */
export function Swoosh({ className, variant = 'hero' }: { className?: string; variant?: 'hero' | 'banner' }) {
  if (variant === 'banner')
    return (
      <svg className={className} viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true">
        <path d="M250,0 C300,60 300,140 230,200 L400,200 L400,0Z" fill="var(--c-red)" />
        <path d="M268,0 C318,64 314,140 252,200" stroke="#fff" strokeWidth="3" fill="none" />
      </svg>
    );
  return (
    <svg className={className} viewBox="0 0 600 520" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path d="M-40,500 C60,420 140,390 240,372 C380,345 470,250 520,90 C540,30 580,0 640,-10 L640,150 C600,180 580,250 545,330 C480,450 370,490 250,492 C150,494 60,510 -40,580 Z" fill="var(--c-red)" />
      <path d="M-40,525 C60,450 150,420 245,408 C385,388 490,290 545,140 C565,85 595,50 640,35" stroke="#fff" strokeWidth="4" fill="none" opacity=".95" />
    </svg>
  );
}
