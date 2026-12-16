// Applica il tema scelto prima del primo disegno (niente lampo bianco in modalità scura).
(function () {
  try {
    var p = JSON.parse(localStorage.getItem('pastata:theme') || '"system"');
    if (p === 'light' || p === 'dark') document.documentElement.setAttribute('data-theme', p);
  } catch (e) {}
  // Home (percorso base, senza rotta nell'hash): mostra la scena già presente nell'HTML, prima del JavaScript.
  var h = location.hash;
  if (/\/(index\.html)?$/.test(location.pathname) && (h === '' || h === '#' || h === '#/')) document.documentElement.classList.add('is-home');
  else {
    // Fuori dalla home il catalogo serve subito: lo scarica in parallelo al JavaScript (stessa richiesta del fetch dell'app).
    var m = document.querySelector('meta[name="pastata-catalog"]');
    if (m) {
      var l = document.createElement('link');
      l.rel = 'preload';
      l.as = 'fetch';
      l.crossOrigin = 'anonymous';
      l.href = m.getAttribute('content');
      document.head.appendChild(l);
    }
  }
})();
