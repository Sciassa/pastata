import { usePageTitle } from '@/lib/usePageTitle';

/** Attribuzioni: fonti, illustrazioni, carattere. Collegata dal fondo della home. */
export default function Credits() {
  usePageTitle('Crediti');
  return (
    <article className="page wrap guide">
      <header className="page-head">
        <h1 className="t-h1">Crediti</h1>
      </header>
      <section className="guide__block" aria-labelledby="cr-1">
        <h2 id="cr-1" className="t-h2">Ricette</h2>
        <p>Ogni ricetta del ricettario rimanda alla sua fonte; i testi sono riscritti. Le stelle sono valutazioni editoriali, non recensioni.</p>
      </section>
      <section className="guide__block" aria-labelledby="cr-2">
        <h2 id="cr-2" className="t-h2">Illustrazioni</h2>
        <p>Marchio, mascotte e illustrazioni sono originali.</p>
      </section>
      <section className="guide__block" aria-labelledby="cr-3">
        <h2 id="cr-3" className="t-h2">Carattere</h2>
        <p>
          Archivo, di The Archivo Project Authors, distribuito con{' '}
          <a href="https://openfontlicense.org" target="_blank" rel="noreferrer">
            SIL Open Font License 1.1
          </a>
          .
        </p>
      </section>
    </article>
  );
}
