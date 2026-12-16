import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Check, ExternalLink, X } from 'lucide-react';
import { useAuth } from '@/state/auth';
import { useToast } from '@/state/toast';
import type { CatalogDecision, Proposal } from '@/lib/backend';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { AUDIT_LABEL, PASTA_LABEL } from '@/domain/labels';

interface QueueItem {
  id: string;
  title: string;
  description?: string;
  url?: string;
  domain?: string;
  author?: string;
  shape?: keyof typeof PASTA_LABEL;
  servings?: number;
  totalMin?: number;
  ingredients: string[];
  role: 'iniziale' | 'riserva';
  audit: { status: keyof typeof AUDIT_LABEL; decision: string; hash: string; findings: string[]; reason: string | null } | null;
  approvable: boolean;
}
interface Discovered {
  url: string;
  title: string;
  source: string;
  foundAt: string;
}

/**
 * Coda del catalogo (solo owner). Le candidate verificate si approvano qui; la pubblicazione mensile (CI) le porta
 * nel catalogo solo se l'impronta approvata coincide ancora con i dati. Le novità settimanali sono link da valutare:
 * si aggiungono a mano con il modulo "Nuova ricetta" (nessun testo copiato automaticamente).
 */
export function QueueTab() {
  const { backend } = useAuth();
  const toast = useToast();
  const [queue, setQueue] = useState<{ items: QueueItem[]; active: number; maxActive: number } | null>(null);
  const [found, setFound] = useState<Discovered[]>([]);
  const [decisions, setDecisions] = useState<CatalogDecision[] | null>(null);
  const [error, setError] = useState(false);
  const [show, setShow] = useState<'approvabili' | 'tutte' | 'novita'>('approvabili');

  const load = useCallback(async () => {
    try {
      const [q, d, dec] = await Promise.all([
        import('@data/queue/candidates.json').then((m) => m.default as unknown as { items: QueueItem[]; active: number; maxActive: number }),
        import('@data/queue/discovered.json').then((m) => (m.default as unknown as { items: Discovered[] }).items).catch(() => [] as Discovered[]),
        backend!.listCatalogDecisions(),
      ]);
      setQueue(q);
      setFound(d);
      setDecisions(dec);
    } catch {
      setError(true);
    }
  }, [backend]);
  useEffect(() => {
    void load();
  }, [load]);

  const decisionOf = useMemo(() => {
    const m = new Map<string, CatalogDecision>();
    for (const d of [...(decisions ?? [])].sort((a, b) => a.decidedAt.localeCompare(b.decidedAt))) m.set(d.candidateId, d);
    return m;
  }, [decisions]);

  const decide = async (it: QueueItem, decision: 'approve' | 'reject') => {
    if (!it.audit) return;
    try {
      await backend!.decideCandidate(it.id, it.audit.hash, decision, null);
      toast.show(decision === 'approve' ? 'Approvata: entra in catalogo con la prossima pubblicazione mensile.' : 'Rifiutata: resta fuori dal catalogo.');
      await load();
    } catch {
      toast.show('Non salvato: controlla connessione e permessi.', { tone: 'error' });
    }
  };

  if (error) return <ErrorState title="Coda non disponibile">Riprova tra poco: la coda si carica dal sito, le decisioni dal database.</ErrorState>;
  if (!queue || !decisions) return <Loading />;
  const items = show === 'approvabili' ? queue.items.filter((i) => i.approvable) : queue.items;
  const room = queue.maxActive - queue.active;

  return (
    <section className="queue">
      <p className="t-small t-muted">
        In catalogo <span className="t-data">{queue.active}</span> ricette, massimo <span className="t-data">{queue.maxActive}</span>
        {room <= 0 ? ': per approvarne una nuova, prima archiviane una.' : `: c'è posto per ${room}.`} Le approvazioni entrano nel catalogo con la
        pubblicazione mensile, solo se i dati non sono cambiati nel frattempo.
      </p>
      <div className="seg-row" role="radiogroup" aria-label="Cosa mostrare">
        {(
          [
            ['approvabili', 'Pronte da approvare'],
            ['tutte', 'Tutte le candidate'],
            ['novita', 'Novità dai siti'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={show === k} className={`seg ${show === k ? 'is-on' : ''}`} onClick={() => setShow(k)}>
            {l}
          </button>
        ))}
      </div>

      {show === 'novita' ? (
        found.length === 0 ? (
          <EmptyState title="Nessuna novità" pose="scimmia">
            <p>Ogni lunedì il sito controlla i feed delle fonti scelte e mette qui i nuovi titoli di pasta.</p>
          </EmptyState>
        ) : (
          <ul className="admin-list">
            {found.map((f) => (
              <li key={f.url} className="admin-row queue-row">
                <a href={f.url} target="_blank" rel="noopener noreferrer nofollow" className="admin-row__title">
                  {f.title} <ExternalLink size={14} aria-hidden="true" />
                </a>
                <span className="t-small t-faint admin-row__meta">
                  {f.source} · trovata il {f.foundAt.split('-').reverse().join('.')}
                </span>
                <Link to={`/admin/ricette/nuova?fonte=${encodeURIComponent(f.url)}`} className="btn btn--outline btn--sm">
                  Aggiungi a mano
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : items.length === 0 ? (
        <EmptyState title="Niente in attesa" pose="scimmia">
          <p>Nessuna candidata verificata da approvare.</p>
        </EmptyState>
      ) : (
        <ul className="queue-list">
          {items.map((it) => {
            const d = decisionOf.get(it.id);
            const current = d && it.audit && d.hash === it.audit.hash ? d.decision : null;
            const stale = d && it.audit && d.hash !== it.audit.hash;
            return (
              <li key={it.id} className="queue-card">
                <div className="queue-card__head">
                  <h3 className="t-h3">{it.title}</h3>
                  <span className={`pill ${it.approvable ? '' : 'pill--quiet'}`}>{it.audit ? AUDIT_LABEL[it.audit.status] : 'Audit da fare'}</span>
                </div>
                {it.description && <p className="t-small">{it.description}</p>}
                <p className="t-small t-muted">
                  {it.shape ? PASTA_LABEL[it.shape] : ''} · {it.totalMin} min · dosi per {it.servings} · {it.ingredients.join(', ')}
                </p>
                {it.url && (
                  <a href={it.url} target="_blank" rel="noopener noreferrer nofollow" className="link-ext t-small">
                    Fonte: {it.author ?? it.domain} <ExternalLink size={14} aria-hidden="true" />
                  </a>
                )}
                {it.audit?.findings.length ? (
                  <ul className="t-small t-faint queue-card__notes">
                    {it.audit.findings.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                ) : null}
                {it.audit?.reason && <p className="t-small t-faint">Perché non è ancora in catalogo: {it.audit.reason.replace(/^riserva:\s*/i, '')}</p>}
                <div className="queue-card__actions">
                  {current && <span className="t-small">{current === 'approve' ? 'Approvata, in attesa di pubblicazione.' : 'Rifiutata.'}</span>}
                  {stale && <span className="t-small basis-warn">I dati sono cambiati dopo la tua decisione: va ripresa.</span>}
                  {it.approvable && (
                    <>
                      <button type="button" className="btn btn--primary btn--sm" disabled={current === 'approve' || room <= 0} onClick={() => void decide(it, 'approve')}>
                        <Check size={16} aria-hidden="true" /> Approva
                      </button>
                      <button type="button" className="btn btn--outline btn--sm" disabled={current === 'reject'} onClick={() => void decide(it, 'reject')}>
                        <X size={16} aria-hidden="true" /> Rifiuta
                      </button>
                    </>
                  )}
                  <span className="t-data t-faint queue-card__hash" title="Impronta dei dati approvati">
                    {it.audit?.hash ?? '—'}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const STATUS_LABEL: Record<Proposal['status'], string> = {
  pending: 'Da guardare',
  reviewing: 'In valutazione',
  accepted: 'Accolta',
  rejected: 'Non accolta',
};

/** Proposte dei membri: l'owner le legge e decide; per accoglierne una, la aggiunge con "Nuova ricetta". */
export function ProposalsTab() {
  const { backend } = useAuth();
  const toast = useToast();
  const [list, setList] = useState<Proposal[] | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    try {
      setList(await backend!.listProposals());
    } catch {
      setError(true);
    }
  }, [backend]);
  useEffect(() => {
    void load();
  }, [load]);
  const review = async (p: Proposal, status: Proposal['status']) => {
    try {
      await backend!.reviewProposal(p.id, status, p.ownerNote);
      await load();
    } catch {
      toast.show('Non salvato: controlla connessione e permessi.', { tone: 'error' });
    }
  };
  if (error) return <ErrorState title="Proposte non disponibili">Controlla la connessione e riprova.</ErrorState>;
  if (!list) return <Loading />;
  if (list.length === 0)
    return (
      <EmptyState title="Nessuna proposta" pose="scimmia">
        <p>Chi ha accesso al ricettario può proporre una ricetta dal proprio profilo.</p>
      </EmptyState>
    );
  return (
    <ul className="queue-list">
      {list.map((p) => (
        <li key={p.id} className="queue-card">
          <div className="queue-card__head">
            <h3 className="t-h3">{p.title}</h3>
            <span className="pill pill--quiet">{STATUS_LABEL[p.status]}</span>
          </div>
          {p.note && <p className="t-small">{p.note}</p>}
          {p.sourceUrl && (
            <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="link-ext t-small">
              Apri il link <ExternalLink size={14} aria-hidden="true" />
            </a>
          )}
          <div className="queue-card__actions">
            <label className="t-small">
              Esito{' '}
              <select className="input input--short" value={p.status} onChange={(e) => void review(p, e.target.value as Proposal['status'])}>
                {(Object.keys(STATUS_LABEL) as Proposal['status'][]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
            <Link to={`/admin/ricette/nuova${p.sourceUrl ? `?fonte=${encodeURIComponent(p.sourceUrl)}` : ''}`} className="btn btn--outline btn--sm">
              Aggiungi a mano
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );
}
