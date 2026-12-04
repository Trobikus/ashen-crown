// Rückzug und Rückkehr: Ist ein Gebiet zu hart, farmt der Held eins tiefer —
// und kehrt ein paar Stufen stärker an die alte Stelle zurück. Reine Regeln
// auf dem Spielstand, gemeinsam für das Live-Gefecht und die Offline-Rechnung.
import { state } from './state.js';
import { BOSS_AFTER_KILLS, RETREAT_MIN_KILLS } from './data.js';

export const COMEBACK_LEVELS = 2;

// Ein schon vorgemerktes höheres Ziel bleibt bestehen; nur die Frist läuft neu.
export function scheduleComeback(zone, zoneKills, fromLevel = state.level) {
  const level = fromLevel + COMEBACK_LEVELS;
  state.comeback = state.comeback && state.comeback.zone > zone
    ? { ...state.comeback, level }
    : { zone, zoneKills: Math.min(zoneKills, BOSS_AFTER_KILLS), level };
}

// Nach einem Tod: An Boss und Nachhall weicht der Held immer zurück, sonst nur
// nach zu wenigen Siegen seit dem letzten Tod. Rückgabe: ob er gewichen ist.
export function retreatAfterDeath(enemyType, killsSinceDeath) {
  const wall = enemyType === 'boss' || enemyType === 'echo';
  if (!wall && killsSinceDeath >= RETREAT_MIN_KILLS) return false;
  if (state.zone > 0) {
    scheduleComeback(state.zone, state.zoneKills);
    state.zone -= 1;
  } else if (!wall) {
    return false;
  }
  // Im ersten Gebiet gibt es kein Zurück: Das Zählwerk beginnt von vorn.
  state.zoneKills = 0;
  return true;
}

// Stark genug? Dann steht der Held wieder dort, wo er gewichen ist.
export function takeComeback() {
  const target = state.comeback;
  if (!target || state.level < target.level) return false;
  state.comeback = null;
  if (target.zone <= state.zone || target.zone > state.cleared) return false;
  state.zone = target.zone;
  state.zoneKills = target.zoneKills;
  return true;
}
