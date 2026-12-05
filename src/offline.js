// Offline-Fortschritt: Während der Spieler fort ist, rechnet ein simulierter
// Kampf mit denselben Formeln wie das Live-Gefecht — Krit, Tempo, Gegner-
// profile, erlittener Schaden und Lifeleech. Bossen weicht der Held aus (sie
// verlangen deine Anwesenheit); nach einem Tod heilt er am Schrein voll und
// kämpft weiter — die Rast geht von der Offline-Zeit ab.
import { state, settings, offlineCapMs, ashGainFactor, deathReviveShare, hubRegenFactor, addAsh } from './state.js';
import { ATTACK_INTERVAL_MS, ENEMY_RESPAWN_S, HUB_REGEN_PER_SECOND, RETREAT_MIN_KILLS, OFFLINE_MIN_GAP_MS, OFFLINE_YIELD, ELITE_EVERY_KILLS, HERO_MISS_CHANCE, ENEMY_MISS_CHANCE, armorReduction, BOSS_AFTER_KILLS, GEAR_SLOTS, growMemory, enemyXpMultiplier, zoneDef, formatNum, formatDuration } from './data.js';
import { t, lname } from './i18n.js';
import { scaledEnemy, statBonus, heroDamage, heroMaxHp, heroArmor, heroCritChance, heroAttackSpeed, critMultiplier, heroLifeleech, heroMemoryBonus } from './stats.js';
import { archetypeOf } from './sprites.js';
import { rollDrop } from './items.js';
import { echoManifests, ECHO_MANIFEST_KILLS } from './echo.js';
import { quiet } from './feedback.js';
import { scheduleComeback } from './retreat.js';
import { save } from './saveio.js';
import { use } from './bus.js';

let offlineSummary = null;

let offlineDiversion = null;

let offlineDiversionEcho = false;

let offlineRetreat = null;

// Offline-Zeit ist in einem rein lokalen Spiel nicht gegen die Systemuhr
// beweisbar. Diese Funktion begrenzt deshalb nur den gutgeschriebenen Zeitraum
// auf den vorgesehenen Cap und behandelt ungültige sowie rückwärts laufende
// Zeitstempel als null statt sie in die Kampfsimulation zu übernehmen.
function offlineDurationMs(now, lastSeen, cap) {
  if (!Number.isFinite(now) || !Number.isFinite(lastSeen) || lastSeen <= 0) return 0;
  return Math.min(Math.max(0, now - lastSeen), Math.max(0, cap));
}

// Abwesenheit samt der Kampfzeit, die davor schon im Hintergrund liegen blieb.
const awayMs = () => Math.min(offlineCapMs(), offlineDurationMs(Date.now(), state.lastSeen, offlineCapMs()) + state.backlogMs);

function addBacklog(ms) {
  state.backlogMs = Math.min(offlineCapMs(), state.backlogMs + Math.max(0, ms));
}

// Rast nach dem Tod: vom Auferstehungs-Anteil bis zur vollen Lebenskraft.
const restSeconds = () => (1 - deathReviveShare()) / (HUB_REGEN_PER_SECOND * hubRegenFactor());

// Rückgabe: Zahl der Tode und der Todeszoll — er fällt nur beim ersten Tod an,
// sonst wäre die Asche nach einer langen Abwesenheit aufgezehrt.
function simulateKills(seconds, heroHpService) {
  let deaths = 0;
  let toll = 0;
  let killsSinceRest = 0;
  const speed = heroAttackSpeed();
  const critFactor = 1 + (Math.min(100, heroCritChance()) / 100) * (critMultiplier() - 1);
  const baseAvgHit = heroDamage() * critFactor;
  const { pct, flat } = heroLifeleech();
  let remaining = seconds;
  let guard = 0;
  while (remaining > 0 && guard < 200000) {
    guard += 1;
    if (state.cleared <= state.zone && state.zoneKills >= BOSS_AFTER_KILLS) {
      // Boss-Wand offline: Bosse verlangen deine Anwesenheit — der simulierte
      // Held weicht aufs höchste errungene Gebiet aus und farmt dort weiter.
      // Ohne errungenes Gebiet beginnt er im ersten von vorn.
      state.zone = Math.max(0, state.cleared - 1);
      state.zoneKills = 0;
      offlineDiversion = lname(zoneDef(state.zone).name);
      offlineDiversionEcho = false;
    } else if (echoManifests(state)) {
      // Der Nachhall verlangt ebenfalls Anwesenheit: Er verteidigt seine
      // Zone, bis du ihn persönlich brichst — offline wird ausgewichen.
      state.zone = Math.max(0, state.cleared - 1);
      state.zoneKills = 0;
      offlineDiversion = lname(zoneDef(state.zone).name);
      offlineDiversionEcho = true;
    }
    const isElite = state.zoneKills > 0 && state.zoneKills % ELITE_EVERY_KILLS === 0;
    const def = scaledEnemy(isElite ? 'elite' : 'normal');
    // Gedächtnis: Der Bonus der getragenen Ausrüstung gegen diese Familie
    // zählt auch offline — je Kampf frisch gelesen, Stufenwechsel greifen
    // also sofort.
    const avgHit = baseAvgHit * (1 + heroMemoryBonus(archetypeOf(def.name)) / 100);
    // Erwartete Treffer: HERO_MISS_CHANCE der eigenen Schläge geht daneben.
    const fightS = Math.max(1, Math.ceil(def.hp / avgHit)) * (ATTACK_INTERVAL_MS / 1000) / speed / (1 - HERO_MISS_CHANCE);
    const swings = Math.max(0, Math.floor(fightS / (def.attackIntervalMs / 1000)) - 1);
    const reduction = armorReduction(heroArmor(), def.damage);
    const taken = Math.max(1, Math.round(def.damage * (1 - reduction)));
    const heroHits = Math.ceil(def.hp / avgHit) / (1 - HERO_MISS_CHANCE);
    const healed = Math.round(def.hp * pct / 100) + flat * heroHits;
    // Erwartungswert: ENEMY_MISS_CHANCE der Gegner-Schläge geht daneben.
    const expectedTaken = swings * taken * (1 - ENEMY_MISS_CHANCE);
    const loss = expectedTaken - healed;
    if (loss >= heroHpService.get()) {
      // Der Kampf endet, sobald die Lebenskraft aufgezehrt ist — nicht erst,
      // wenn der Gegner gefallen wäre.
      const untilDeath = fightS * (heroHpService.get() / loss);
      if (untilDeath > remaining) return { deaths, toll };
      remaining -= untilDeath + restSeconds();
      deaths += 1;
      if (deaths === 1) toll = use('takeDeathToll')();
      if (killsSinceRest < RETREAT_MIN_KILLS && state.zone > 0) {
        state.zone -= 1;
        state.zoneKills = 0;
        offlineRetreat = lname(zoneDef(state.zone).name);
      }
      killsSinceRest = 0;
      // Reicht die Zeit nicht für die ganze Rast, erwacht er entsprechend angeschlagen.
      const missing = Math.max(0, -remaining) * HUB_REGEN_PER_SECOND * hubRegenFactor();
      heroHpService.set(Math.round(heroMaxHp() * Math.max(deathReviveShare(), 1 - missing)));
      continue;
    }
    const duration = fightS + ENEMY_RESPAWN_S;
    if (duration > remaining) return { deaths, toll };
    remaining -= duration;
    killsSinceRest += 1;
    // Safedrop: Der erste Elite-Kill eines Gebiets garantiert auch offline.
    const eliteSafedrop = isElite && !state.safedropZones[state.zone];
    if (eliteSafedrop) state.safedropZones[state.zone] = 1;
    heroHpService.set(Math.min(heroMaxHp(), heroHpService.get() - expectedTaken + healed));
    state.kills += 1;
    state.zoneKills += 1;
    // Bestiarium: Offline-Erlegtes zählt wie im Feld unter dem Kreaturnamen.
    state.bestiary[def.name] = (state.bestiary[def.name] ?? 0) + 1;
    // Gedächtnis: Die getragene Ausrüstung bucht offline dieselben Beutezüge
    // (ohne Meilenstein-Meldung — die Zusammenfassung fasst ohnehin zusammen).
    for (const slot of GEAR_SLOTS) growMemory(state.equipment[slot.key], def.name);
    addAsh(Math.round(def.ash * (1 + statBonus('ash') / 100) * ashGainFactor() * OFFLINE_YIELD));
    use('gainXp')(Math.round(def.xp * enemyXpMultiplier(def.level, state.level) * OFFLINE_YIELD));
    rollDrop(isElite ? 'elite' : 'normal', eliteSafedrop);
  }
  return { deaths, toll };
}

// Wer am Schrein rastete, heilt auch bei geschlossenem Spiel — im selben Takt
// wie hubTick.
function applyShrineRest() {
  const seconds = offlineDurationMs(Date.now(), state.lastSeen, Infinity) / 1000;
  const heroHp = use('heroHp');
  const max = heroMaxHp();
  heroHp.set(Math.min(max, heroHp.get() + max * HUB_REGEN_PER_SECOND * hubRegenFactor() * seconds));
}

function applyOfflineProgress() {
  // Wer nach einem Tod auf den Auto-Abstieg wartete, zählt als im Feld — sobald
  // die Rast am Schrein vorbei ist.
  let restS = 0;
  if (!state.inField) {
    const heroHp = use('heroHp');
    const away = awayMs();
    restS = (1 - heroHp.get() / heroMaxHp()) / (HUB_REGEN_PER_SECOND * hubRegenFactor());
    if (!state.recovering || !settings.autoDescend || !settings.offlineProgress
      || away - restS * 1000 < OFFLINE_MIN_GAP_MS) {
      applyShrineRest();
      return;
    }
    heroHp.set(heroMaxHp());
  }
  state.inField = false;
  state.recovering = false;
  const capped = awayMs();
  state.backlogMs = 0;
  if (!settings.offlineProgress || capped < OFFLINE_MIN_GAP_MS) {
    save();
    return;
  }
  // Den Zeitstempel und den Feldzustand vor der Simulation sichern. Falls
  // der Prozess während der Offline-Berechnung beendet wird, darf der nächste
  // Start denselben Zeitraum nicht ein zweites Mal gutschreiben.
  save();
  const { kills, deaths, summary } = simulateAbsence(capped, restS);
  // Abschluss immer persistieren (save() fängt blockierten Speicher selbst
  // ab): Auch ohne Kill oder Tod muss der simulierte Fortschritt gespeichert
  // werden.
  if (kills > 0 || deaths > 0) offlineSummary = summary;
  save();
}

// Gutschrift im laufenden Spiel: Lag das Spiel im Hintergrund, holt der Held die
// liegen gebliebene Kampfzeit nach — zwischen zwei Kämpfen, nie mitten im Gefecht.
// Rückgabe: null oder das Ergebnis für die Meldung.
function settleBacklog() {
  const ms = Math.min(offlineCapMs(), state.backlogMs);
  if (ms < OFFLINE_MIN_GAP_MS) return null;
  state.backlogMs = 0;
  // Wie beim Laden: erst den Verbrauch sichern, dann rechnen.
  save();
  if (!settings.offlineProgress) return null;
  const result = simulateAbsence(ms, 0, true);
  save();
  return result.kills > 0 || result.deaths > 0 ? { ...result, ms } : null;
}

// present: Der Spieler ist wieder da — wich der Held nur einem Boss oder dem
// Nachhall aus, steht er danach wieder vor ihm.
function simulateAbsence(ms, restS, present = false) {
  offlineDiversion = null;
  offlineDiversionEcho = false;
  offlineRetreat = null;
  const heroHpService = use('heroHp');
  const ashBefore = state.ash;
  const levelBefore = state.level;
  const killsBefore = state.kills;
  const dropsBefore = totalDropCount();
  const zoneBefore = state.zone;
  const zoneKillsBefore = state.zoneKills;
  quiet.on = true;
  let deaths;
  let toll;
  try {
    ({ deaths, toll } = simulateKills(ms / 1000 - restS, heroHpService));
  } finally {
    quiet.on = false;
  }
  if (present && offlineDiversion && !offlineRetreat) {
    state.zone = zoneBefore;
    state.zoneKills = Math.max(zoneKillsBefore, offlineDiversionEcho ? ECHO_MANIFEST_KILLS : BOSS_AFTER_KILLS);
  }
  // Ausgewichen oder zurückgezogen: Die alte Stelle bleibt vorgemerkt.
  if (settings.autoDescend && !state.comeback && state.zone < zoneBefore) {
    scheduleComeback(zoneBefore, zoneKillsBefore, levelBefore);
  }
  // Erbeutet, nicht netto: Der Todeszoll steht eigens dahinter — sonst
  // meldet ein Lauf mit Tod und wenig Beute „+-638 Asche“.
  const ash = Math.max(0, state.ash - ashBefore + toll);
  const levels = state.level - levelBefore;
  const kills = state.kills - killsBefore;
  const found = totalDropCount() - dropsBefore;
  const levelsPart = levels > 0 ? t(', +{n} {word}', { n: levels, word: levels === 1 ? t('Stufe') : t('Stufen') }) : '';
  const dropsPart = found > 0 ? t(', {n} {word}', { n: found, word: found === 1 ? t('Beutestück gefunden') : t('Beutestücke gefunden') }) : '';
  let summary = t('Während du fort warst ({dur}): {kills} Kämpfe, +{ash} Asche{levels}{drops}', {
    dur: formatDuration(ms),
    kills,
    ash: formatNum(ash),
    levels: levelsPart,
    drops: dropsPart,
  });
  if (offlineDiversion) {
    summary += offlineDiversionEcho
      ? t('. Der Nachhall versperrte den Weg — ausgewichen auf {name} und weitergefarmt.', { name: offlineDiversion })
      : t('. Ein Boss versperrte den Weg — ausgewichen auf {name} und weitergefarmt.', { name: offlineDiversion });
  } else {
    summary += '.';
  }
  if (deaths > 0) {
    // Eine Abwesenheit zählt höchstens als ein Tod — die Todes-Errungenschaften
    // sollen sich nicht über Nacht von allein füllen.
    state.deaths += 1;
    summary += t(' Dabei {n}-mal gefallen und am Schrein erholt — Todeszoll: {ash} Asche.', { n: deaths, ash: formatNum(toll) });
  }
  if (offlineRetreat) summary += t(' Zuletzt zurückgezogen nach {name}.', { name: offlineRetreat });
  return { kills, deaths, ash, summary };
}

const totalDropCount = () => Object.values(state.drops ?? {}).reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0);

function consumeOfflineSummary() {
  const summary = offlineSummary;
  offlineSummary = null;
  return summary;
}

export { applyOfflineProgress, addBacklog, settleBacklog, consumeOfflineSummary, offlineDurationMs };
