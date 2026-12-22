// Konto-Prüfung über den Grimoire Launcher: Das Spiel startet nur mit
// Grimoire-Konto. Der Launcher übergibt ein kurzlebiges Token über die
// Prozessumgebung (src-tauri/src/launch.rs); die Prüfbibliothek fragt damit
// den Server und sperrt das Spiel, sobald das Konto nicht mehr bestätigt ist.
// Das Spiel sieht nie Passwort oder Refresh-Token.
import { AccountGuard, readLaunchContext } from './vendor/game-auth.ts';
import { t } from './i18n.js';

export const PRODUCT_ID = 'grimoire.ashen-crown';

let guard = null;
let ready = null;

const gate = () => document.getElementById('account-gate');

// Text je Sperrgrund — Titel und Hinweis, beides über t() übersetzt.
function messageFor(state) {
  if (state.status === 'pending') {
    return { title: t('Konto wird geprüft …'), hint: t('Einen Moment bitte.'), retry: false };
  }
  switch (state.reason) {
    case 'invalid_token':
      return {
        title: t('Anmeldung beendet'),
        hint: t('Deine Anmeldung im Launcher ist abgelaufen oder wurde beendet. Melde dich im Grimoire Launcher neu an und starte das Spiel von dort.'),
        retry: false,
      };
    case 'token_expired':
      return {
        title: t('Start abgelaufen'),
        hint: t('Starte das Spiel noch einmal über den Grimoire Launcher.'),
        retry: false,
      };
    case 'offline':
      return {
        title: t('Keine Verbindung'),
        hint: t('Dein Konto konnte nicht geprüft werden. Verbinde dich mit dem Internet und versuche es erneut.'),
        retry: true,
      };
    case 'grace_expired':
      return {
        title: t('Offline-Zeit abgelaufen'),
        hint: t('Das Spiel konnte zu lange nicht prüfen, ob du angemeldet bist. Sobald die Verbindung steht, geht es weiter.'),
        retry: true,
      };
    case 'product_mismatch':
    case 'bad_response':
      return {
        title: t('Prüfung fehlgeschlagen'),
        hint: t('Starte das Spiel über den Grimoire Launcher neu. Hilft das nicht, aktualisiere den Launcher.'),
        retry: false,
      };
    default:
      return {
        title: t('Nur über den Grimoire Launcher'),
        hint: t('Ashen Crown startest du im Grimoire Launcher, nachdem du dich mit deinem Grimoire-Konto angemeldet hast.'),
        retry: false,
      };
  }
}

function render(state) {
  const gateEl = gate();
  const chip = document.getElementById('account-chip');
  const open = !guard?.canPlay;
  if (gateEl) {
    gateEl.hidden = !open;
    if (open) {
      const m = messageFor(state);
      document.getElementById('account-gate-title').textContent = m.title;
      document.getElementById('account-gate-hint').textContent = m.hint;
      document.getElementById('account-gate-retry').hidden = !m.retry;
    }
  }
  if (chip) chip.hidden = !(guard?.canPlay && state.status === 'offline');
  document.getElementById('btn-start')?.toggleAttribute('disabled', open);
}

async function readContext() {
  const invoke = window.__TAURI__?.core?.invoke;
  if (!invoke) return readLaunchContext({});
  try {
    const raw = await invoke('grimoire_launch_context');
    return readLaunchContext({
      GRIMOIRE_GAME_TOKEN: raw.token ?? undefined,
      GRIMOIRE_PRODUCT_ID: raw.productId ?? undefined,
      GRIMOIRE_PLAYER_ID: raw.playerId ?? undefined,
      GRIMOIRE_OFFLINE_UNTIL: raw.offlineUntil ?? undefined,
    });
  } catch {
    return readLaunchContext({});
  }
}

// Entwicklung im Browser (vite dev) ohne Launcher: nur dort, nie im Build.
const devBypass = () => import.meta.env.DEV && !window.__TAURI__;

export function initAccount() {
  if (ready) return ready;
  ready = (async () => {
    const gateEl = gate();
    document.getElementById('account-gate-retry')?.addEventListener('click', () => guard?.check());
    document.getElementById('account-gate-quit')?.addEventListener('click', () => {
      window.__TAURI__?.window?.getCurrentWindow?.()?.close?.();
    });
    if (devBypass()) {
      if (gateEl) gateEl.hidden = true;
      return null;
    }
    if (gateEl) gateEl.hidden = false;
    render({ status: 'pending' });
    guard = new AccountGuard({ productId: PRODUCT_ID, launch: await readContext(), onChange: () => render(guard.state) });
    render(guard.state);
    await guard.start();
    render(guard.state);
    return guard;
  })();
  return ready;
}

/** Darf gespielt werden? Im Entwicklungsmodus (Browser, vite dev) immer. */
export const canPlay = () => devBypass() || Boolean(guard?.canPlay);

/** Pseudonyme Spieler-ID dieses Spiels, solange ein Konto bestätigt ist; sonst null. */
export const playerId = () => guard?.playerId ?? null;
