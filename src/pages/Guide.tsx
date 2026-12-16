import { Link } from 'react-router';
import { usePageTitle } from '@/lib/usePageTitle';

/**
 * Guida alla pastata: poche regole pratiche, senza ripetere quello che l'interfaccia spiega già.
 * Testo editoriale generico (nessun ricordo personale, nessun claim nutrizionale).
 */
export default function Guide() {
  usePageTitle('Guida alla pastata');
  return (
    <article className="page wrap guide">
      <header className="page-head">
        <p className="kicker kicker--red">Guida</p>
        <h1 className="t-h1">Guida alla pastata</h1>
        <p className="t-muted">Dalla scelta della ricetta al piatto in tavola, in sei passi.</p>
      </header>

      <section className="guide__block" aria-labelledby="g-1">
        <h2 id="g-1" className="t-h2">1. Scegliere</h2>
        <p>
          Le stelle dicono <strong>quanto costa</strong>, <strong>quanto è veloce</strong> (tempo totale reale, acqua compresa) e{' '}
          <strong>quanto è delicata</strong> da fare: non dicono quanto è buona. La reperibilità A/B/C indica se trovi tutto al supermercato
          (A) o se serve un negozio più fornito (C), con l'alternativa accanto all'ingrediente.
        </p>
        <p>
          Indecisi? <Link to="/estrai">Estrai</Link> pesca una ricetta a caso tra quelle che rispettano i vostri filtri;{' '}
          <Link to="/in-casa">Cosa abbiamo in casa?</Link> parte da frigo e dispensa.
        </p>
      </section>

      <section className="guide__block" aria-labelledby="g-2">
        <h2 id="g-2" className="t-h2">2. Persone e spesa</h2>
        <p>
          Ogni ricetta conserva le dosi originali della sua fonte; lo slider <em>Persone</em> (da 1 a 8, parte da 2) le ricalcola in proporzione.
          Sale, pepe e «q.b.» restano a occhio, e tempi e temperature non cambiano. Per più di quattro persone conviene una pentola più
          grande e, se serve, saltare la pasta in due volte.
        </p>
        <p>La lista della spesa segue le persone scelte e somma gli ingredienti uguali di più ricette.</p>
      </section>

      <section className="guide__block" aria-labelledby="g-3">
        <h2 id="g-3" className="t-h2">3. Prima di accendere il fuoco</h2>
        <ul className="guide__list">
          <li>Leggete la ricetta fino in fondo: riposi, marinature e forno sono già nel tempo totale.</li>
          <li>Preparate tutto prima (tagli, formaggi grattugiati, erbe): molte salse si fanno nei minuti di cottura della pasta.</li>
          <li>L'acqua per la pasta impiega una decina di minuti ad arrivare a bollore: mettetela sul fuoco per prima.</li>
        </ul>
      </section>

      <section className="guide__block" aria-labelledby="g-4">
        <h2 id="g-4" className="t-h2">4. Cuocere e mantecare</h2>
        <ul className="guide__list">
          <li>Scolate la pasta un minuto prima del tempo di confezione se finisce di cuocere in padella.</li>
          <li>Tenete sempre da parte una tazza d'acqua di cottura: è l'amido che lega formaggi e salse.</li>
          <li>Formaggi e creme si mantecano a fuoco basso o spento, così non diventano grumosi.</li>
          <li>
            Uova crude o tuorlo cremoso: uova freschissime o pastorizzate, mantecate fino a una crema calda e densa. Le indicazioni di
            sicurezza sono nella scheda di ogni ricetta.
          </li>
        </ul>
      </section>

      <section className="guide__block" aria-labelledby="g-5">
        <h2 id="g-5" className="t-h2">5. In cucina con il telefono</h2>
        <p>
          <strong>Cucina</strong> apre un passaggio alla volta, con i timer e lo schermo che resta acceso. Dopo cena il{' '}
          <Link to="/diario">Diario</Link> tiene la foto, il voto e due righe sulla serata, e dalle pastate del diario nasce la{' '}
          <Link to="/hall-of-fame">Hall of Fame</Link>.
        </p>
      </section>

      <section className="guide__block" aria-labelledby="g-6">
        <h2 id="g-6" className="t-h2">6. Cosa bere</h2>
        <p>Ogni ricetta suggerisce un vino, una birra e un analcolico. La regola di fondo è semplice:</p>
        <ul className="guide__list">
          <li>
            <strong>Cremose, burro e formaggi</strong>: qualcosa di fresco e sapido che pulisca la bocca, come un Vermentino, una Falanghina o
            una Pils.
          </li>
          <li>
            <strong>Pomodoro e carne</strong>: rossi giovani e non troppo tannici (Chianti, Montepulciano d'Abruzzo) o un rosato secco.
          </li>
          <li>
            <strong>Pesce e agrumi</strong>: bianchi leggeri (Frascati, Pecorino) o una Blanche.
          </li>
          <li>
            <strong>Piccante</strong>: meglio poco alcol e un po' di freschezza, come una Lager o un'acqua frizzante con limone.
          </li>
        </ul>
      </section>
    </article>
  );
}
