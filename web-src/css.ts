// SPDX-License-Identifier: Apache-2.0
/** Własne style: XBPM buduje tylko klasy ze swoich źródeł, więc dodatek nie może liczyć na dowolne klasy. Kolory z motywu XBPM. */
export const css = `
.xv-mic { pointer-events: auto; z-index: 50; display: grid; place-items: center; border-radius: 9999px; border: 1px solid rgb(var(--border)); background: rgb(var(--surface)); color: rgb(var(--muted)); }
.xv-mic:hover { color: rgb(var(--accent)); }
.xv-panel { pointer-events: auto; bottom: 1rem; left: 50%; transform: translateX(-50%); z-index: 60; display: flex; flex-direction: column; align-items: center; gap: .75rem; width: min(420px, 92%); padding: 1rem; border-radius: 1rem; border: 1px solid rgb(var(--accent) / .6); background: rgb(var(--surface)); box-shadow: 0 8px 30px rgb(0 0 0 / .25); }
.xv-bars { display: flex; align-items: center; gap: .375rem; height: 3rem; }
.xv-bar { width: .5rem; border-radius: 9999px; background: rgb(var(--accent)); transition: height .1s; }
`;
