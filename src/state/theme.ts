import { createStore } from './storage';

export type ThemePref = 'system' | 'light' | 'dark';
export const themeStore = createStore<ThemePref>('pastata:theme', 'system', (v): v is ThemePref =>
  v === 'system' || v === 'light' || v === 'dark',
);

export function applyTheme(pref: ThemePref) {
  const root = document.documentElement;
  if (pref === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', pref);
  const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0D0D0C' : '#F4F2ED');
}
themeStore.subscribe(() => applyTheme(themeStore.get()));
