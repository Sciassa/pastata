/** Pulizia dei dati personali in cache al logout. Il catalogo pubblico e la lista della spesa restano. */
export async function clearPersonalCaches() {
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith('pastata:private:') || k.startsWith('sb-')) localStorage.removeItem(k);
    }
    sessionStorage.clear();
  } catch {
    /* ignora */
  }
  if ('caches' in window) {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('pastata-private')).map((n) => caches.delete(n)));
  }
}
