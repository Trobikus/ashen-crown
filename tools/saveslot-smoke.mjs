// Saveslot-Smoke: Spielstände liegen je Konto getrennt; vorhandene Altstände
// gehen einmalig ans erste Konto, die Originale bleiben als Sicherung stehen.
const fail = [];
const assert = (ok, msg) => { if (!ok) fail.push(msg); else console.log(`ok  ${msg}`); };

const backing = new Map();
globalThis.localStorage = {
  getItem: (k) => (backing.has(k) ? backing.get(k) : null),
  setItem: (k, v) => { backing.set(k, String(v)); },
  removeItem: (k) => { backing.delete(k); },
};
const legacy = JSON.stringify({ level: 12, ash: 99 });
backing.set('ashen-crown-save', legacy);
backing.set('ashen-crown-save.bak1', JSON.stringify({ level: 11, ash: 50 }));

const SS = await import('../src/saveslot.js');
const { claimLegacySaves, setSaveOwner, slotKey, CLAIM_KEY } = SS;
const bases = ['ashen-crown-save', 'ashen-crown-save.bak1', 'ashen-crown-save.bak2'];

assert(slotKey('ashen-crown-save') === 'ashen-crown-save', 'ohne Konto bleibt der Schlüssel unverändert');
assert(claimLegacySaves(bases) === false, 'ohne Konto wird nichts zugeordnet');

setSaveOwner('player-a');
assert(slotKey('ashen-crown-save') === 'ashen-crown-save:player-a', 'Schlüssel trägt die Spieler-ID');
assert(claimLegacySaves(bases) === true, 'erstes Konto übernimmt den Altstand');
assert(backing.get('ashen-crown-save:player-a') === legacy, 'Hauptstand kopiert');
assert(backing.has('ashen-crown-save.bak1:player-a'), 'Backup kopiert');
assert(!backing.has('ashen-crown-save.bak2:player-a'), 'fehlendes Backup wird nicht erfunden');
assert(backing.get('ashen-crown-save') === legacy, 'Original bleibt als Sicherung erhalten');
assert(backing.get(CLAIM_KEY) === 'player-a', 'Zuordnung markiert');

// zweiter Start desselben Kontos: nichts überschreiben
backing.set('ashen-crown-save:player-a', JSON.stringify({ level: 30, ash: 1 }));
assert(claimLegacySaves(bases) === false, 'erneuter Start ordnet nicht noch einmal zu');
assert(JSON.parse(backing.get('ashen-crown-save:player-a')).level === 30, 'weitergespielter Stand bleibt unberührt');

setSaveOwner('player-b'); // wirkt nicht: Konto steht pro Prozess fest
assert(slotKey('ashen-crown-save') === 'ashen-crown-save:player-a', 'Konto wechselt nicht mitten im Spiel');

if (fail.length) { console.error(`\n${fail.length} Fehler:\n- ${fail.join('\n- ')}`); process.exit(1); }
console.log('saveslot-smoke: alles grün');
