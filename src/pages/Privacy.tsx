import { Link } from 'react-router';
import { usePageTitle } from '@/lib/usePageTitle';

/**
 * Informazioni essenziali sui dati, in parole semplici. È la descrizione di come funziona l'app,
 * non una certificazione legale. Deve restare fedele a ciò che il server fa davvero: niente promesse in più.
 */
export default function Privacy() {
  usePageTitle('Privacy');
  return (
    <article className="page wrap guide">
      <header className="page-head">
        <h1 className="t-h1">Privacy</h1>
        <p className="t-muted">Quali dati conserva PASTATA?!, chi li vede e come eliminarli.</p>
      </header>

      <section className="guide__block" aria-labelledby="pr-1">
        <h2 id="pr-1" className="t-h2">Senza account</h2>
        <p>
          Il ricettario, l’estrazione, la dispensa e la lista della spesa funzionano senza accesso. Preferiti e spesa restano sul tuo dispositivo e si cancellano dal{' '}
          <Link to="/profilo">profilo</Link>. Non ci sono statistiche, pubblicità o tracciamenti, né cookie di terze parti.
        </p>
      </section>

      <section className="guide__block" aria-labelledby="pr-2">
        <h2 id="pr-2" className="t-h2">Il tuo account</h2>
        <p>
          Per creare un account si accede con Google. L’app conserva il nome, l’indirizzo email e un identificativo dell’account; non riceve la password né i contatti. Un cookie tecnico tiene aperta la sessione per 90 giorni; uscendo viene cancellato.
        </p>
        <p>
          Delle altre persone si vedono solo nome, username e avatar. L’email non viene mai mostrata.
        </p>
      </section>

      <section className="guide__block" aria-labelledby="pr-3">
        <h2 id="pr-3" className="t-h2">Diario e dati personali</h2>
        <p>
          Il diario, le foto, i voti, le raccolte (preferite, da provare, cucinate), la lista della spesa e la dispensa appartengono al tuo account. <strong>Ogni ricordo nasce privato: lo vedi solo tu.</strong>
        </p>
        <p>
          Un’altra persona vede un ricordo solo se la inviti e accetta. Da quel momento lo legge per intero, può aggiungere foto e voto e può uscirne quando vuole. Solo chi ha scritto il ricordo può modificarlo, eliminarlo, invitare o togliere persone. Il resto del diario non è visibile a nessuno.
        </p>
        <p>
          Chi gestisce il ricettario si occupa delle ricette: dall’app non vede il tuo diario, le tue foto, le tue raccolte né i tuoi amici. Vede soltanto le proposte di ricette che gli mandi tu.
        </p>
      </section>

      <section className="guide__block" aria-labelledby="pr-4">
        <h2 id="pr-4" className="t-h2">Amici</h2>
        <p>
          Le persone si trovano solo con lo username esatto: non esiste un elenco degli iscritti e non si può cercare per nome o per email. L’amicizia inizia quando la richiesta viene accettata e permette soltanto di invitarsi ai singoli ricordi.
        </p>
        <p>
          Puoi rimuovere un’amicizia o bloccare una persona quando vuoi. Chi è bloccato non può più trovarti, chiederti l’amicizia né invitarti, e tra voi due spariscono amicizia, richieste e ricordi condivisi.
          Non riceve nessun avviso.
        </p>
      </section>

      <section className="guide__block" aria-labelledby="pr-5">
        <h2 id="pr-5" className="t-h2">Le foto</h2>
        <p>
          Prima di essere caricate le foto vengono rimpicciolite sul tuo dispositivo e perdono i dati della fotocamera (posizione, modello del telefono, data). Non hanno indirizzi pubblici: le mostra solo
          l’app, a te e alle persone che partecipano a quel ricordo. Una foto la elimina chi l’ha caricata o chi ha scritto il ricordo.
        </p>
      </section>

      <section className="guide__block" aria-labelledby="pr-6">
        <h2 id="pr-6" className="t-h2">Dove si trovano i dati</h2>
        <p>
          Sito, database e foto sono ospitati su Cloudflare; l’accesso passa da Google. Nessun dato viene venduto, usato per pubblicità o condiviso con altri. Le notifiche sono interne all’app: niente email,
          niente servizi esterni.
        </p>
        <p>
          I dati non sono cifrati end-to-end: chi amministra l’infrastruttura può accedere al database e alle foto per le copie di sicurezza e la manutenzione. Evita di inserire informazioni sensibili.
        </p>
      </section>

      <section className="guide__block" aria-labelledby="pr-7">
        <h2 id="pr-7" className="t-h2">Scaricare ed eliminare i dati</h2>
        <p>
          Dal <Link to="/profilo#privacy">profilo</Link> puoi scaricare in qualsiasi momento tutti i tuoi dati (un file con profilo, diario, voti, raccolte, amicizie) e le tue foto.
        </p>
        <p>
          Sempre dal profilo puoi eliminare il tuo account. Spariscono per sempre il profilo, il diario con le foto, i voti, le raccolte, la lista della spesa, le amicizie e le sessioni aperte. I ricordi che
          avevi scritto tu spariscono anche dal diario delle persone con cui li avevi condivisi; dai ricordi scritti da altri escono le foto e i voti che avevi aggiunto tu. Non si può annullare.
        </p>
        <p>
          Quando esci dall’account, raccolte, lista della spesa e ricordi vengono rimossi dal dispositivo.
        </p>
      </section>

      <section className="guide__block" aria-labelledby="pr-8">
        <h2 id="pr-8" className="t-h2">Ricordi condivisi</h2>
        <ul>
          <li>Se chi ha scritto un ricordo lo elimina, sparisce per tutte le persone invitate, con le foto che avevano aggiunto.</li>
          <li>Se esci da un ricordo, o chi l’ha scritto ti toglie, non lo vedi più; le foto e il voto che avevi aggiunto vengono tolti.</li>
          <li>Se rimuovi un’amicizia, gli inviti in attesa vengono annullati; i ricordi già condivisi restano visibili finché qualcuno non esce o non viene rimosso.</li>
          <li>Se blocchi una persona, la condivisione dei ricordi tra voi termina in entrambe le direzioni.</li>
        </ul>
      </section>
    </article>
  );
}
