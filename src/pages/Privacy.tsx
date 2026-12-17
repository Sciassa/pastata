import { Link } from 'react-router';
import { usePageTitle } from '@/lib/usePageTitle';

/**
 * Informazioni essenziali sui dati, in parole semplici. È la descrizione di come funziona l'app,
 * non una certificazione legale.
 */
export default function Privacy() {
  usePageTitle('Privacy');
  return (
    <article className="page wrap guide">
      <header className="page-head">
        <p className="kicker kicker--red">Dati</p>
        <h1 className="t-h1">Privacy</h1>
        <p className="t-muted">PASTATA?! è un ricettario privato tra amici. Qui c’è scritto che cosa conserva e come si cancella.</p>
      </header>

      <section className="guide__block" aria-labelledby="pr-1">
        <h2 id="pr-1" className="t-h2">Senza account</h2>
        <p>
          Il ricettario, l’estrazione e la lista della spesa funzionano senza accesso. Preferiti e spesa restano sul tuo dispositivo e si cancellano dal{' '}
          <Link to="/profilo">profilo</Link>. Non ci sono statistiche, pubblicità o tracciamenti, né cookie di terze parti.
        </p>
      </section>

      <section className="guide__block" aria-labelledby="pr-2">
        <h2 id="pr-2" className="t-h2">Con l’accesso Google</h2>
        <p>
          L’accesso serve solo a riconoscerti. Da Google arrivano nome, indirizzo email, immagine del profilo e un identificativo dell’account; non arrivano la password, i contatti né altro. Un cookie tecnico
          tiene aperta la sessione per 90 giorni; uscendo viene cancellato.
        </p>
        <p>Se sei tra le persone invitate, l’app conserva anche quello che scrivi tu: pastate del diario, voti, foto, raccolte e proposte di ricette. Lo vedono solo le persone invitate dal proprietario.</p>
      </section>

      <section className="guide__block" aria-labelledby="pr-3">
        <h2 id="pr-3" className="t-h2">Le foto</h2>
        <p>
          Prima di essere caricate le foto vengono rimpicciolite sul tuo dispositivo e perdono i dati della fotocamera (posizione, modello del telefono, data). Non hanno indirizzi pubblici: le mostra solo
          l’app, a chi ha fatto l’accesso ed è invitato.
        </p>
      </section>

      <section className="guide__block" aria-labelledby="pr-4">
        <h2 id="pr-4" className="t-h2">Dove stanno i dati</h2>
        <p>Sito, database e foto sono ospitati su Cloudflare; l’accesso passa da Google. Nessun dato viene venduto o condiviso con altri.</p>
      </section>

      <section className="guide__block" aria-labelledby="pr-5">
        <h2 id="pr-5" className="t-h2">Cancellare i propri dati</h2>
        <p>
          Dal <Link to="/profilo">profilo</Link> puoi eliminare il tuo account: spariscono profilo, ruolo, accessi e raccolte. Le pastate del diario sono ricordi condivisi e restano, senza più il
          collegamento al tuo account; le tue voci e le tue foto puoi eliminarle una per una prima di cancellarti, oppure chiedere al proprietario di toglierle.
        </p>
        <p>Il proprietario del ricettario può rimuovere una persona, le sue voci e le sue foto in qualsiasi momento dal pannello.</p>
      </section>
    </article>
  );
}
