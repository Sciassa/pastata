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
        <p className="kicker kicker--red">Dati</p>
        <h1 className="t-h1">Privacy</h1>
        <p className="t-muted">PASTATA?! è un ricettario aperto a tutti, con un diario personale per chi fa l’accesso. Qui c’è scritto che cosa conserva, chi lo vede e come si cancella.</p>
      </header>

      <section className="guide__block" aria-labelledby="pr-1">
        <h2 id="pr-1" className="t-h2">Senza account</h2>
        <p>
          Il ricettario, l’estrazione, «in casa» e la lista della spesa funzionano senza accesso. Preferiti e spesa restano sul tuo dispositivo e si cancellano dal{' '}
          <Link to="/profilo">profilo</Link>. Non ci sono statistiche, pubblicità o tracciamenti, né cookie di terze parti.
        </p>
      </section>

      <section className="guide__block" aria-labelledby="pr-2">
        <h2 id="pr-2" className="t-h2">Il tuo account</h2>
        <p>
          Chiunque può creare un account personale accedendo con Google: non serve un invito. L’accesso serve solo a riconoscerti. Da Google l’app conserva il nome, l’indirizzo email e un identificativo
          dell’account; non riceve la password, i contatti né altro. Un cookie tecnico tiene aperta la sessione per 90 giorni; uscendo viene cancellato.
        </p>
        <p>
          Poi scegli tu un nome, uno username e un avatar tra le illustrazioni di PASTATA?!. È tutto ciò che un’altra persona può vedere di te: l’email non viene mai mostrata a nessuno.
        </p>
      </section>

      <section className="guide__block" aria-labelledby="pr-3">
        <h2 id="pr-3" className="t-h2">Che cosa è tuo, e chi lo vede</h2>
        <p>
          Il diario, le foto, i voti, le raccolte (preferite, da provare, cucinate), la lista della spesa e «in casa» appartengono al tuo account. <strong>Ogni ricordo nasce privato: lo vedi solo tu.</strong>
        </p>
        <p>
          Un ricordo lo vede un’altra persona solo se la inviti tu a quel singolo ricordo e lei accetta. Da quel momento lo legge per intero, può aggiungere le sue foto e il suo voto, e può uscirne quando
          vuole. Solo chi ha scritto il ricordo può modificarlo, eliminarlo, invitare o togliere persone. Il resto del tuo diario resta invisibile a tutti.
        </p>
        <p>
          Chi gestisce il ricettario si occupa delle ricette: dall’app non vede il tuo diario, le tue foto, le tue raccolte né i tuoi amici. Vede soltanto le proposte di ricette che gli mandi tu.
        </p>
      </section>

      <section className="guide__block" aria-labelledby="pr-4">
        <h2 id="pr-4" className="t-h2">Amici</h2>
        <p>
          Le persone si trovano solo con lo username esatto: non esiste un elenco degli iscritti e non si può cercare per nome o per email. L’amicizia nasce quando l’altra persona accetta la richiesta, e non
          mostra niente a nessuno: serve soltanto per potervi invitare ai singoli ricordi.
        </p>
        <p>
          Puoi togliere un’amicizia o bloccare una persona quando vuoi. Chi è bloccato non può più trovarti, chiederti l’amicizia né invitarti, e tra voi due spariscono amicizia, richieste e ricordi condivisi.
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
        <h2 id="pr-6" className="t-h2">Dove stanno i dati, e che cosa non promettiamo</h2>
        <p>
          Sito, database e foto sono ospitati su Cloudflare; l’accesso passa da Google. Nessun dato viene venduto, usato per pubblicità o condiviso con altri. Le notifiche sono interne all’app: niente email,
          niente servizi esterni.
        </p>
        <p>
          I dati non sono cifrati da un capo all’altro: chi amministra l’infrastruttura tecnica può materialmente accedere al database e alle foto, per le copie di sicurezza e la manutenzione. Non lo fa per
          leggere i diari, ma è giusto saperlo: non affidare a PASTATA?! niente che non scriveresti su un quaderno tenuto a casa di un amico.
        </p>
      </section>

      <section className="guide__block" aria-labelledby="pr-7">
        <h2 id="pr-7" className="t-h2">Scaricare e cancellare i propri dati</h2>
        <p>
          Dal <Link to="/profilo#privacy">profilo</Link> puoi scaricare in qualsiasi momento tutti i tuoi dati (un file con profilo, diario, voti, raccolte, amicizie) e le tue foto.
        </p>
        <p>
          Sempre dal profilo puoi eliminare il tuo account. Spariscono per sempre il profilo, il diario con le foto, i voti, le raccolte, la lista della spesa, le amicizie e le sessioni aperte. I ricordi che
          avevi scritto tu spariscono anche dal diario delle persone con cui li avevi condivisi; dai ricordi scritti da altri escono le foto e i voti che avevi aggiunto tu. Non si può annullare.
        </p>
        <p>
          Quando esci dall’account, su quel dispositivo non resta niente di tuo: raccolte, lista della spesa e ricordi vengono tolti, così chi usa lo stesso dispositivo dopo di te non li trova.
        </p>
      </section>

      <section className="guide__block" aria-labelledby="pr-8">
        <h2 id="pr-8" className="t-h2">Che cosa succede ai ricordi condivisi</h2>
        <ul>
          <li>Se chi ha scritto un ricordo lo elimina, sparisce per tutte le persone invitate, con le foto che avevano aggiunto.</li>
          <li>Se esci da un ricordo, o chi l’ha scritto ti toglie, non lo vedi più; le foto e il voto che avevi aggiunto vengono tolti.</li>
          <li>Se togli un’amicizia, gli inviti ancora in attesa vengono annullati; i ricordi già condivisi restano finché uno dei due non esce o non viene tolto.</li>
          <li>Se blocchi una persona, i ricordi condivisi tra voi due smettono di esserlo, in entrambe le direzioni.</li>
        </ul>
      </section>
    </article>
  );
}
