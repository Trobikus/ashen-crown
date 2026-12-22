// Spielstände pro Grimoire-Konto, lokal getrennt: Jeder Spielstand-Schlüssel
// bekommt die pseudonyme Spieler-ID aus dem Spiel-Token als Suffix
// („ashen-crown-save:<id>“). Ein zweites Konto auf demselben Gerät sieht
// damit nie den Stand des ersten. Keine Cloud, die Daten bleiben lokal.
//
// Vorhandene Spielstände aus der Zeit vor der Konto-Pflicht gehören dem
// ersten Konto, das sich meldet: Sie werden einmalig in dessen Schlüssel
// kopiert. Die Originale bleiben als Sicherung unverändert stehen und werden
// nie gelöscht; eine Markierung verhindert, dass ein weiteres Konto sie
// ebenfalls übernimmt.
import { readStorage, writeStorage } from './storage.js';

export const CLAIM_KEY = 'ashen-crown-save.claimed-by';

// Basisschlüssel, die zu einem Spielstand gehören (Hauptstand + Backups).
let ownerId = null;
// Zwischen Spielstart-Vorbereitung und Anmeldung darf nichts gespeichert werden,
// sonst überschriebe der noch ungeladene Grundzustand einen echten Stand.
let awaiting = false;

/** Sperrt das Speichern, bis setSaveOwner() aufgerufen wurde. */
export function awaitSaveOwner() {
  awaiting = true;
}

export const savePending = () => awaiting;

/** Legt das Konto fest, dem alle folgenden Spielstand-Zugriffe gehören. Nur einmal wirksam. */
export function setSaveOwner(id) {
  awaiting = false;
  if (ownerId || !id) return ownerId;
  ownerId = id;
  return ownerId;
}

export const saveOwner = () => ownerId;

/** Schlüssel des aktuellen Kontos; ohne Konto (Entwicklung/Tests) der alte, unveränderte. */
export const slotKey = (baseKey) => (ownerId ? `${baseKey}:${ownerId}` : baseKey);

/**
 * Erste Anmeldung mit vorhandenen Altständen: kopiert sie in den Schlüssel des
 * Kontos und markiert sie als vergeben. Gibt true zurück, wenn kopiert wurde.
 */
export function claimLegacySaves(baseKeys) {
  if (!ownerId) return false;
  if (readStorage(CLAIM_KEY)) return false; // schon einem Konto zugeordnet
  const legacy = baseKeys.map((key) => [key, readStorage(key)]).filter(([, raw]) => raw);
  if (!legacy.length) return false;
  // Erst alle Kopien schreiben, dann markieren: scheitert etwas (Quota),
  // bleibt die Zuordnung offen und der nächste Start versucht es erneut.
  for (const [key, raw] of legacy) {
    if (readStorage(`${key}:${ownerId}`)) continue; // nie einen vorhandenen Stand überschreiben
    if (!writeStorage(`${key}:${ownerId}`, raw)) return false;
  }
  return writeStorage(CLAIM_KEY, ownerId);
}
