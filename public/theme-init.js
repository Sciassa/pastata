// Applica il tema scelto prima del primo disegno (niente lampo bianco in modalità scura).
(function () {
  try {
    var p = JSON.parse(localStorage.getItem('pastata:theme') || '"system"');
    if (p === 'light' || p === 'dark') document.documentElement.setAttribute('data-theme', p);
  } catch (e) {}
})();
