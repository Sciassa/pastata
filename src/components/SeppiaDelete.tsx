import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { BackendError, type SeppiaListItem, type SeppiaState } from '@/lib/backend/types';
import { forgetSeppiaCopy, isGone } from '@/lib/seppia-copy';
import { useAuth } from '@/state/auth';
import { useCatalog } from '@/state/catalog';
import { useToast } from '@/state/toast';
import { Sheet } from './Sheet';

/** Conferma prima di eliminare una bozza o una ricetta di Seppia. */
export function SeppiaDeleteSheet({ open, title, state, busy, onClose, onConfirm }: { open: boolean; title: string; state: SeppiaState; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={state === 'draft' ? 'Eliminare questa bozza?' : 'Eliminare questa ricetta?'}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Annulla
          </button>
          <button type="button" className="btn btn--primary" disabled={busy} onClick={onConfirm}>
            Elimina
          </button>
        </>
      }
    >
      <p>
        «{title}» verrà eliminata, insieme al testo originale. <strong>Non si può annullare.</strong>
      </p>
      {state === 'published' && <p className="t-small t-muted">Per nasconderla senza eliminarla, archiviala. I ricordi del diario collegati non vengono modificati.</p>}
      {state === 'archived' && <p className="t-small t-muted">I ricordi del diario collegati non vengono modificati.</p>}
    </Sheet>
  );
}

/** Il cestino accanto a una riga del quaderno. */
export function SeppiaDeleteButton({ item, onAsk }: { item: SeppiaListItem; onAsk: (item: SeppiaListItem) => void }) {
  return (
    <button type="button" className="icon-btn seppia-notebook__del" aria-label={`Elimina ${item.state === 'draft' ? 'la bozza' : 'la ricetta'} ${item.title.trim() || 'Senza titolo'}`} onClick={() => onAsk(item)}>
      <Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}

/** Elimina dal quaderno, senza aprire l'editor. Una sola finestra per tutto l'elenco: `ask` la apre sulla riga scelta. */
export function useSeppiaDelete(onDone: () => void) {
  const { backend } = useAuth();
  const { reload } = useCatalog();
  const toast = useToast();
  const [item, setItem] = useState<SeppiaListItem | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const remove = async (target: SeppiaListItem) => {
    const draft = target.state === 'draft';
    setBusy(true);
    try {
      await backend!.seppia.remove(target.id, target.rev).catch((e: unknown) => {
        if (!isGone(e)) throw e;
      });
      forgetSeppiaCopy(target.id);
      toast.show(draft ? 'Bozza eliminata.' : 'Ricetta eliminata.');
      if (!draft) void reload();
    } catch (e) {
      const changed = e instanceof BackendError && e.code === 'conflict';
      toast.show(changed ? 'È stata modificata da un altro dispositivo. Ricontrollala e riprova.' : 'Eliminazione non riuscita: controlla la connessione e riprova.', { tone: 'error' });
    }
    setBusy(false);
    setOpen(false);
    onDone();
  };

  return {
    ask: (target: SeppiaListItem) => {
      setItem(target);
      setOpen(true);
    },
    sheet: item && <SeppiaDeleteSheet open={open} title={item.title.trim() || 'Senza titolo'} state={item.state} busy={busy} onClose={() => setOpen(false)} onConfirm={() => void remove(item)} />,
  };
}
