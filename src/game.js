// Der App-Kern: Kampf (Held & Gegner, Tod, Wut, Ticks), Held-Fortschritt
// (EP, Statpunkte, Respec), der zentrale Render-Pfad, der Ablauf der Szenen
// (Hub, Abstieg, Sieg) und die Verkabelung der Eingaben.
//
// Fach-Module leben daneben: domfx (DOM-Effekte), overlay (Botschaften),
// saveio (Speichern/Laden), offline (Offline-Fortschritt), throne (Prestige),
// records (Bestiarium/Errungenschaften/Statistik). Ihre Rückwärts-Abhängig-
// keiten zu diesem Kern laufen über den Bus (bus.js) — game.js meldet dort
// Rendern, Szenenwechsel, Lebenskraft und Kampfhelfer als Dienste an.
import { el, cacheDom } from './dom.js';

import { state, settings, inventoryCap, deathPenalty, ashGainFactor, xpGainFactor, hubRegenFactor, deathReviveShare, addAsh } from './state.js';

import { loadSettings, saveSettings, applySettings } from './settings.js';

import { TICK_MS, ATTACK_INTERVAL_MS, STATS_SYNC_INTERVAL_MS, OFFLINE_MIN_GAP_MS, BOSS_AFTER_KILLS, ELITE_EVERY_KILLS, MAIN_ZONE_COUNT, LAST_ZONE_INDEX, GEAR_SLOTS, formatPct, STAT_POINT, armorReduction, ENRAGE_THRESHOLD, ENRAGE_INTERVAL_MULT, CRIT_CHANCE_CAP, HUB_REGEN_PER_SECOND, ENEMY_MISS_CHANCE, HERO_MISS_CHANCE, DAMAGE_VARIANCE, SKILL_TREE_UNLOCK_LEVEL, STAT_POINTS_PER_LEVEL, enemyXpMultiplier, continentKeyOf, xpNeeded, zoneDef, formatNum, itemNameOf, growMemory, ARCHETYPE_LABELS } from './data.js';

import { scaledEnemy, statBonus, heroDamage, heroMaxHp, heroArmor, heroCritChance, heroAttackSpeed, critMultiplier, heroLifeleech, heroMemoryBonus } from './stats.js';

import { buildSkillTree, renderSkillTree, bindSkillTreeEvents, applySkillView, refreshSkillLabels, MAX_SKILL_POINTS } from './skilltree.js';

import { buildZoneList, renderZones, resetZoneView, switchZoneView, rebuildZoneList } from './zones.js';

import { sfx, setLowHp, setBossFight, setCombatIntensity } from './audio.js';

import { toast, levelUpFloat } from './feedback.js';

import { buildCraftSlots, renderCrafting, bindCraftEvents } from './crafting.js';

import { INTRO_PAGES, COMBAT_INTRO_PAGES, CONTINENT_LORE, epitaphOf, continentLoreKeyOf, renderChronicle } from './lore.js';

import { initItems, rollDrop, unequipItem, sortInventory, equipBest, exitSellMode, sellButtonAction, toggleLockMode, selectAllForSale, handleInventoryClick, renderGearIfDirty, buildDepthRelic, buildEchoRelic, grantItem, markGearDirty, bindDragAndDrop } from './items.js';

import { t, lname, fmtDec, onLangChange, getLang } from './i18n.js';

import { ACHIEVEMENTS, claimAchievement, evaluateAchievements } from './achievements.js';

import { kronenascheReward } from './prestige.js';

import { echoEnemy, echoManifests } from './echo.js';

import { spriteSvgFor, archetypeOf } from './sprites.js';

import { placeTooltip, bindTouchTooltips, flash, pulseClass, setText, setWidth, setHidden, setHpBar, spawnDamageFloat, spawnHealFloat, spawnMissFloat, spawnSlash, spawnImpact, flashButton, refreshArenaParticles, CONTINENT_FIGURE_CLASSES } from './domfx.js';

import { showOverlay, hideOverlay, showDismissibleOverlay, dismissOverlay, isDismissible, cancelScene, clearSceneTimer } from './overlay.js';

import { setSaveOwner, awaitSaveOwner } from './saveslot.js';
import { playerId } from './account.js';
import { save, purgeSaves, loadSave, consumeSaveNotice, exportSave, importSave } from './saveio.js';

import { COMEBACK_LEVELS, retreatAfterDeath, takeComeback } from './retreat.js';
import { applyOfflineProgress, consumeOfflineSummary, addBacklog, settleBacklog } from './offline.js';

import { renderThrone, buyLegacy, attemptPrestige } from './throne.js';

import { renderStats, renderBestiary, renderAchievements, renderRuhmShop, buyRuhmUpgrade } from './records.js';

import { provide } from './bus.js';



let heroHp = state.maxHp;

let enemy = null;

let paused = true;

let tickTimer = null;

let heroAttackProgress = 0;

let enemyAttackProgress = 0;

let autoDoorTimer = null;

let respawnTimer = null;

// Siege seit dem letzten Tod — entscheidet über den Rückzug.
let killsSinceDeath = 0;

// Bedenkzeit am Schrein vor dem Auto-Abstieg: Wer aus einer anderen Ansicht
// zurückkehrt, wird nicht sofort wieder ins Feld gezogen.
const DESCEND_GRACE_MS = 5000;

let descendGraceMs = DESCEND_GRACE_MS;

let lastHubTick = null;

// Ab hier gilt ein verspäteter Tick als Drosselung statt als kurzer Ruckler.
const THROTTLED_MS = 400;

// Kürzere Hintergrundzeiten meldet ein Toast statt der Vollbild-Zusammenfassung.
const BACKLOG_OVERLAY_MS = 5 * 60 * 1000;

let lastTick = 0;

// Nur die eben freigekämpfte Tür heilt — durch alte Türen geht es ohne Segen.
let doorHeals = false;

let hasSave = false;

let visited = false;

let statSpendAmount = 1;

let optionsReturnScreen = null;

let resetArmed = false;

let resetTimer = null;

let lastPlayTick = null;

let hooks = { after: () => {}, clampHp: () => {}, save: () => {}, render: () => {} };

// Der Name kommt vom Spieler — überall, wo er in innerHTML landet
// (Begrüßung, Tod, Sieg), wird er escaped; der Schrein schreibt per textContent.
const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Der Stat-Respec erscheint erst, wenn genug verteilt wurde — darunter gäbe
// es nichts zurückzuholen und die Zeile wäre nur Deko.
const STAT_RESPEC_MIN_SPENT = 5;

// Gegner-Typ als Wort (Boss/Elite/Nachhall/Normal — Boss und Elite in beiden
// Sprachen gleich, der Nachhall ist ein eigener Typ mit eigenem Wort).
const typeLabelOf = (type) => t(type === 'boss' ? 'Boss' : type === 'elite' ? 'Elite' : type === 'echo' ? 'Nachhall' : 'Normal');

// Anzeigename eines Gegners: Bestiarium-Namen übersetzt lname(); der Nachhall
// ist ein zusammengesetzter Satz mit Spielernamen — der fällt durch lname
// hindurch und wird darum hier als eigener Schlüssel gebaut (Player-Namen
// sind Freitext: Wer das Ergebnis in innerHTML setzt, muss es escapen).
const enemyDisplayName = (e) => (e.type === 'echo'
  ? t('Nachhall von {name}', { name: e.echoHero ?? '' })
  : lname(e.name));

// Gedächtnis der Ausrüstung füttern: Alle getragenen Stücke buchen den Kill
// je Kreaturfamilie; überquert der GESAMMELTE Bonus eine Schwelle, meldet
// sich die Asche einmal — leise, aber hörbar (Offline bucht ohne Meldung).
function growGearMemory(enemyName) {
  const family = archetypeOf(enemyName);
  const before = heroMemoryBonus(family);
  for (const slot of GEAR_SLOTS) growMemory(state.equipment[slot.key], enemyName);
  const after = heroMemoryBonus(family);
  if (after > before) {
    toast(t('Gedächtnis wächst: +{n} % Schaden gegen {fam}.', { n: after, fam: t(ARCHETYPE_LABELS[family]) }), '#9fb4c8');
  }
}

// Die Bus-Anmeldung: Kern-Dienste für die Fach-Module. Funktionsdeklarationen
// sind gehoistet — die Closures dürfen sich auf weiter unten stehende
// Funktionen beziehen, denn gelesen wird erst zur Laufzeit.
provide('heroHp', { get: () => heroHp, set: (value) => { heroHp = value; } });

provide('gainXp', gainXp);

provide('takeDeathToll', takeDeathToll);

provide('showScreen', showScreen);

provide('render', render);

// Der Auto-Tür-Lauf hängt an einem eigenen Timer-Register statt am Szenen-
// Timer: dismissOverlay räumt die Szene ab, ein Klick aufs Gate würde den
// Lauf sonst canceln und die Arena leer zurücklassen. Klick aufs Gate führt
// den Lauf sofort aus — Tür auf, voll heilen, Kampf an.
provide('overlayGate', () => {
  if (!autoDoorTimer) return false;
  autoDoorAdvance();
  return true;
});

function autoDoorAdvance() {
  clearTimeout(autoDoorTimer);
  autoDoorTimer = null;
  cancelScene();
  enterZone(state.zone + 1);
  heroAttackProgress = 0;
  enemyAttackProgress = 0;
  heroHp = heroMaxHp();
  spawnEnemy();
}

function showScreen(target) {
  if (target !== el.sceneHero) exitSellMode();
  for (const screen of [el.menu, el.hub, el.sceneHero, el.sceneSkills, el.sceneOptions, el.sceneMap, el.sceneCrafting, el.sceneBestiary, el.sceneAchievements, el.sceneThrone, el.sceneChronik, el.sceneVictory, el.game]) {
    screen.hidden = screen !== target;
  }
  // Sanfter Einstieg statt harter Schaltung — ein kurzes Aufblenden pro
  // Szenenwechsel (pulseClass erzwingt per Reflow den Neustart der Animation).
  pulseClass(target, 'scene-enter', 450);
}

function setEnemyFigure(zoneIndex, name, enemyType) {
  for (const cls of CONTINENT_FIGURE_CLASSES) el.enemyFigure.classList.remove(cls);
  el.enemyFigure.classList.remove('enraged', 'echo');
  el.enemyFigure.classList.add(`cont-${continentKeyOf(zoneIndex)}`);
  el.enemyFigure.classList.toggle('boss', enemyType === 'boss');
  el.enemyFigure.classList.toggle('elite', enemyType === 'elite');
  el.enemyFigure.classList.toggle('echo', enemyType === 'echo');
  // Der Sprite folgt dem Namen (Bestiarium-Konsistenz) und der Type gibt
  // Bossen die Krone — dieselbe Kreatur sieht überall gleich aus.
  el.enemyFigure.innerHTML = spriteSvgFor(name, enemyType === 'boss');
}

function reportBacklog() {
  if (document.hidden || el.overlay.classList.contains('show')) return;
  const result = settleBacklog();
  if (!result || !settings.offlineSummary) return;
  const { ms, kills, deaths, ash, summary } = result;
  if (deaths > 0 || ms >= BACKLOG_OVERLAY_MS) showDismissibleOverlay(summary, Math.max(4500, summary.length * 45));
  else toast(t('Im Hintergrund: {kills} Kämpfe, +{ash} Asche.', { kills, ash: formatNum(ash) }));
}

function spawnEnemy() {
  clearTimeout(respawnTimer);
  reportBacklog();
  if (settings.autoDescend && takeComeback()) {
    toast(t('Gestärkt zurück nach {name}.', { name: lname(zoneDef(state.zone).name) }), '#c1663a');
    save();
  }
  // Der Nachhall hat Vorrang vor allem anderen: Er STEHT in seiner Zone,
  // sobald die Manifestations-Schwelle erreicht ist — bis er gebrochen ist.
  if (echoManifests(state)) {
    spawnEcho();
    return;
  }
  let type = 'normal';
  const zoneCleared = state.cleared > state.zone;
  if (!zoneCleared && state.zoneKills >= BOSS_AFTER_KILLS) {
    type = 'boss';
  } else if (state.zoneKills > 0 && state.zoneKills % ELITE_EVERY_KILLS === 0) {
    type = 'elite';
  }
  const def = scaledEnemy(type);
  enemy = { type, name: def.name, level: def.level, hp: def.hp, maxHp: def.hp, damage: def.damage, attackIntervalMs: def.attackIntervalMs, enraged: false, profileLabel: def.profileLabel, hitsOnHero: 0, damageToHero: 0 };
  setEnemyFigure(state.zone, def.name, type);
  el.enemyFigure.classList.remove('dying');
  pulseClass(el.enemyFigure, 'spawn', 600);
  // Elite-Moment: Der goldene Rand blitzt einmal auf, ein kurzer Sting
  // meldet den Auftritt — Eliten sind ein Ereignis, kein Normalgegner.
  if (type === 'elite') {
    pulseClass(el.enemyFigure, 'elite-flash', 900);
    sfx.rare();
  }
  refreshArenaParticles();
  el.enemyName.textContent = lname(def.name);
  el.enemyLevel.textContent = `Lv ${def.level} · ${typeLabelOf(type)}`;
  // Beim Boss zeigt die Level-Zeile den Typ; die Profil-Zeile bleibt der Wut
  // vorbehalten, damit nicht zweimal „Boss" steht.
  el.enemyProfile.textContent = def.boss ? '' : t(def.profileLabel);
  el.enemyProfile.classList.remove('enraged-label');
  enemyAttackProgress = 0;
  if (def.boss) {
    sfx.boss();
    hintOnce('hint-boss', t('Ein Boss hütet den Ausgang — zäh und unerbittlich. Kehr notfalls zum Schrein zurück, heile, und stelle ihn vorbereitet.'), { pauseCombat: true });
  }
  render();
}

// Der Nachhall manifestiert sich: Die Asche des letzten Laufs steigt in der
// Grenzzone des alten Ichs auf — ein Duell gegen das frühere Selbst. Kamp-
// werte aus echo.js (80 % des Zonen-Bossen, Tempo des alten Ichs), Identität
// aus dem Snapshot (Name, Stufe). Er wird nicht im Bestiarium gezählt —
// er ist kein Wesen der Welt, er bist du.
function spawnEcho() {
  const echo = state.echo;
  const def = echoEnemy(echo, state.zone);
  enemy = { type: 'echo', name: `Nachhall von ${echo.name}`, echoHero: echo.name, level: echo.level, hp: def.hp, maxHp: def.hp, damage: def.damage, attackIntervalMs: def.attackIntervalMs, enraged: false, hitsOnHero: 0, damageToHero: 0 };
  setEnemyFigure(state.zone, enemy.name, 'echo');
  el.enemyFigure.classList.remove('dying');
  pulseClass(el.enemyFigure, 'spawn', 600);
  refreshArenaParticles();
  el.enemyName.textContent = enemyDisplayName(enemy);
  el.enemyLevel.textContent = `Lv ${echo.level} · ${typeLabelOf('echo')}`;
  el.enemyProfile.textContent = t('Nachhall — kämpft wie du einst');
  el.enemyProfile.classList.remove('enraged-label');
  enemyAttackProgress = 0;
  sfx.boss();
  hintOnce('hint-echo', t('Die Asche gestaltet sich: Der Nachhall von {name} tritt dir entgegen — mit allem, was du einst warst. Er verteidigt diese Zone, bis du ihn brichst.', { name: echo.name }), { duration: 5600 });
  render();
}

function gainXp(amount) {
  state.xp += Math.round(amount * (1 + statBonus('xp') / 100) * xpGainFactor());
  while (state.xp >= xpNeeded(state.level)) {
    state.xp -= xpNeeded(state.level);
    state.level += 1;
    state.statPoints += STAT_POINTS_PER_LEVEL;
    // Runenpunkte gibt es erst ab SKILL_TREE_UNLOCK_LEVEL, dann alle zwei
    // Stufen einen — und der Zustrom stoppt an der Obergrenze: Mehr Punkte,
    // als zwei vollständige Pfade je verteilen können, würde nur gehortet.
    if (state.level >= SKILL_TREE_UNLOCK_LEVEL && (state.level - SKILL_TREE_UNLOCK_LEVEL) % 2 === 0) {
      if (state.skills.length - 1 + state.skillPoints < MAX_SKILL_POINTS) {
        state.skillPoints += 1;
        if (state.level === SKILL_TREE_UNLOCK_LEVEL) toast(t('Stufe 20 — die Runen erwachen: Die Fertigkeiten-Kachel ist im Schrein erschienen.'), '#c1663a');
      }
    }
    heroHp = heroMaxHp();
    sfx.levelUp();
    levelUpFloat(state.level);
    pulseClass(el.heroFigure, 'level-flash', 750);
  }
}

function allocateStat(stat) {
  // Über dem Krit-Deckel verpufft jeder Punkt — dort nimmt der Held keine an.
  const room = stat === 'crit' ? Math.ceil((CRIT_CHANCE_CAP - heroCritChance()) / STAT_POINT.crit) : Infinity;
  const amount = Math.min(statSpendAmount, state.statPoints, room);
  if (amount <= 0) return;
  state.statPoints -= amount;
  if (stat === 'damage') state.damage += amount;
  else if (stat === 'hp') {
    const before = heroMaxHp();
    state.maxHp += STAT_POINT.hp * amount;
    heroHp = Math.min(heroHp + heroMaxHp() - before, heroMaxHp());
  } else if (stat === 'armor') state.armorBase += amount;
  else if (stat === 'crit') state.critBonus += amount;
  save();
  render();
}

// Verteilte Statpunkte: Schaden und Lebenskraft (5 je Punkt) sind aus den
// Basen rekonstruierbar, Rüstung und Kritchance liegen direkt vor.
function allocatedStatPoints() {
  return Math.max(0, state.damage - 2)
    + Math.max(0, Math.round((state.maxHp - 35) / STAT_POINT.hp))
    + state.armorBase + state.critBonus;
}

// Statpunkte neu verteilen: gleiche Kostenschule wie der Runen-Respec
// (Ilvl bis zum Hauptspiel-Ende, Preis je verteiltem Punkt), kleinerer
// Grundpreis — und dieselbe Doppelklick-Bestätigung.
function statRespecCost() {
  if (state.freeRespecs.stats) return 0;
  const ilvl = zoneDef(Math.min(state.cleared, LAST_ZONE_INDEX)).ilvl;
  return Math.round(100 * (1 + 0.1 * ilvl) * (1 + 0.15 * allocatedStatPoints()));
}

let statRespecArmed = false;

let statRespecArmTimer = null;

function attemptStatRespec() {
  const spent = allocatedStatPoints();
  if (spent <= 0) return;
  if (!statRespecArmed) {
    statRespecArmed = true;
    el.statRespecButton.classList.add('armed');
    clearTimeout(statRespecArmTimer);
    statRespecArmTimer = setTimeout(() => {
      statRespecArmed = false;
      statRespecArmTimer = null;
      render();
    }, 4000);
    render();
    return;
  }
  clearTimeout(statRespecArmTimer);
  statRespecArmTimer = null;
  statRespecArmed = false;
  const cost = statRespecCost();
  if (state.ash < cost) {
    render();
    return;
  }
  state.ash -= cost;
  state.freeRespecs.stats = false;
  state.statPoints += spent;
  state.damage = 2;
  state.maxHp = 35;
  state.armorBase = 0;
  state.critBonus = 0;
  heroHp = Math.min(heroHp, heroMaxHp());
  save();
  render();
}

function bindHoldToRepeat(button, action) {
  let delayTimer = null;
  let repeatTimer = null;
  const stop = () => {
    clearTimeout(delayTimer);
    clearInterval(repeatTimer);
    delayTimer = null;
    repeatTimer = null;
  };
  button.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    action();
    delayTimer = setTimeout(() => {
      repeatTimer = setInterval(action, 110);
    }, 400);
  });
  button.addEventListener('pointerup', stop);
  button.addEventListener('pointerleave', stop);
  button.addEventListener('pointercancel', stop);
}

// Lifeleech heilt beim Treffer: fester Anteil pro Schlag plus Prozent des
// ausgeteilten Schadens. Die einzige Heilung im Feld — Rasten am Schrein
// füllt komplett auf.
function applyLifeleech(damage) {
  const { pct, flat } = heroLifeleech();
  const heal = flat + Math.round(damage * pct / 100);
  if (heal <= 0 || heroHp >= heroMaxHp()) return;
  const before = heroHp;
  heroHp = Math.min(heroMaxHp(), heroHp + heal);
  spawnHealFloat(el.heroFighter, heroHp - before);
}

function killEnemy() {
  killsSinceDeath += 1;
  if (enemy.type === 'echo') {
    killEcho();
    return;
  }
  const def = scaledEnemy(enemy.type);
  pulseClass(el.enemyFigure, 'dying', 500);
  state.kills += 1;
  state.zoneKills += 1;
  // Bestiarium: Jede erlegte Kreatur zählt unter ihrem Namen; der Erstkill
  // einer Art wird gefeiert — sonst füllt sich das Bestiarium unsichtbar.
  const firstOfKind = !state.bestiary[def.name];
  state.bestiary[def.name] = (state.bestiary[def.name] ?? 0) + 1;
  if (firstOfKind) toast(t('Neue Kreatur erlegt: {name}', { name: lname(def.name) }), '#c1663a');
  // Gedächtnis: Die getragene Ausrüstung war dabei — jede Familie zählt.
  growGearMemory(def.name);
  // Safedrop: Der erste Elite-Kill eines Gebiets garantiert ein Stück.
  const eliteSafedrop = enemy.type === 'elite' && !state.safedropZones[state.zone];
  if (eliteSafedrop) state.safedropZones[state.zone] = 1;
  addAsh(Math.round(def.ash * (1 + statBonus('ash') / 100) * ashGainFactor()));
  // Gegner unter dem Helden-Niveau tragen weniger bis keine Erfahrung bei.
  gainXp(Math.round(def.xp * enemyXpMultiplier(enemy.level, state.level)));
  rollDrop(enemy.type, eliteSafedrop);
  sfx.kill();
  if (def.boss) {
    const firstClear = state.cleared <= state.zone;
    state.cleared = Math.max(state.cleared, state.zone + 1);
    doorHeals = firstClear;
    if (!state.crownWon && state.zone === LAST_ZONE_INDEX) {
      state.crownWon = true;
      enemy = null;
      save();
      showVictory();
      render();
      return;
    }
    const next = zoneDef(state.zone + 1);
    const continentGate = next.continent !== zoneDef(state.zone).continent
      ? t('Neuer Kontinent: {name}. ', { name: lname(next.continent) })
      : '';
    const epitaph = t(epitaphOf(state.zone));
    // Tiefenrelikt: Der erste Boss einer Aschentiefe hinterlässt garantiert
    // ein Legendärstück mit zwei Meisterschaften und gesicherter Lifeleech.
    let relicLine = '';
    if (state.zone >= MAIN_ZONE_COUNT && firstClear) {
      const relic = buildDepthRelic(zoneDef(state.zone).ilvl, state.zone);
      grantItem(relic);
      toast(t('Tiefenrelikt erbeutet: {name}', { name: itemNameOf(relic) }), '#c1663a');
      relicLine = t('<br><br>Tiefenrelikt erbeutet: <strong>{name}</strong> — Legendär mit zwei Meisterschaften und gesicherter Lifeleech.', { name: itemNameOf(relic) });
    }
    showDismissibleOverlay(
      `${epitaph}<br><br>${t('{boss} bezwungen — {gate}{zone} ist jetzt offen.{relic}', { boss: lname(def.name), gate: continentGate, zone: lname(next.name), relic: relicLine })}`,
      5000,
      true,
    );
    sfx.unlock();
    // Auto-Tür: Das Gate geht von allein weiter — Epitaph kurz lesen lassen,
    // dann heilt der Eintritt ins nächste Gebiet und der Kampf läuft an.
    if (settings.autoDoor) {
      clearSceneTimer();
      autoDoorTimer = setTimeout(autoDoorAdvance, 2200);
      enemy = null;
      save();
      render();
      return;
    }
  }
  enemy = null;
  save();
  respawnTimer = setTimeout(spawnEnemy, 600);
  render();
}

// Der gebrochene Nachhall: +1 Kronenasche (einmal je Erweckung) und seine
// Klinge — ein Nachhallrelikt, das die Beutezüge des alten Ichs im Gedächtnis
// trägt. Volles Inventar ist kein Verlust: grantItem schafft Platz.
function killEcho() {
  const echo = state.echo;
  pulseClass(el.enemyFigure, 'dying', 500);
  state.kills += 1;
  state.zoneKills += 1;
  // Auch der Nachhall zählt ins Gedächtnis — er ist eine Schatten-Familie.
  growGearMemory(enemy.name);
  echo.defeated = true;
  state.kronenascheEarned += 1;
  const relic = buildEchoRelic(echo);
  grantItem(relic);
  const relicLine = t('Seine Klinge bleibt: <strong>{item}</strong> — mit dem Gedächtnis all ihrer Beutezüge.', { item: itemNameOf(relic) });
  sfx.kill();
  sfx.legendary();
  showDismissibleOverlay(
    t('Der Nachhall von {name} ist gebrochen — die Asche nimmt ihn zurück, bis du erneut erwachst.<br><br>{relic}<br><br>+1 Kronenasche.', { name: escapeHtml(echo.name), relic: relicLine }),
    7000,
    true,
  );
  enemy = null;
  save();
  respawnTimer = setTimeout(spawnEnemy, 900);
  render();
}

function heroAttack() {
  // Der Schwung passiert immer — auch ein Fehlschlag war ein Angriff.
  pulseClass(el.heroFigure, 'lunge');
  spawnSlash(el.heroFighter, 1);
  // Auch der Held verfehlt manchmal — harte Gegner bleiben harte Gegner.
  if (Math.random() < HERO_MISS_CHANCE) {
    spawnMissFloat(el.enemyFighter);
    return;
  }
  // Der Schaden rollt in einer Spanne — kein Schlag trifft gleich hart.
  let damage = Math.round(heroDamage() * (1 - DAMAGE_VARIANCE + Math.random() * DAMAGE_VARIANCE * 2));
  // Gedächtnis: Die Ausrüstung schlägt härter gegen Familien, die sie kennt.
  const memoryBonus = heroMemoryBonus(archetypeOf(enemy.name));
  if (memoryBonus > 0) damage = Math.round(damage * (1 + memoryBonus / 100));
  const isCrit = Math.random() * 100 < heroCritChance();
  if (isCrit) {
    damage = Math.round(damage * critMultiplier());
    sfx.crit();
    if (settings.screenshake) pulseClass(el.arena, 'shake');
  } else {
    sfx.hit();
  }
  pulseClass(el.enemyFigure, 'recoil');
  enemy.hp -= damage;
  applyLifeleech(damage);
  flash(el.enemyFigure);
  spawnImpact(el.enemyFighter, isCrit ? 'crit' : 'hit');
  spawnDamageFloat(el.enemyFighter, damage, isCrit);
  if (enemy.hp <= 0) {
    killEnemy();
  } else {
    render();
  }
}

function enemyAttack() {
  // Der Schwung passiert immer — auch ein Fehlschlag war ein Angriff.
  // Im selben Takt getroffen: Der Angriff löst das Zurückweichen ab.
  el.enemyFigure.classList.remove('recoil');
  pulseClass(el.enemyFigure, 'lunge');
  spawnSlash(el.enemyFighter, -1);
  if (enemy.type === 'boss' && settings.screenshake) pulseClass(el.arena, 'shake-strong');
  // Nicht jeder Gegner-Schlag trifft — Fehlschläge entlasten den Helden.
  if (Math.random() < ENEMY_MISS_CHANCE) {
    spawnMissFloat(el.heroFighter);
    return;
  }
  const reduction = armorReduction(heroArmor(), enemy.damage);
  const taken = Math.max(1, Math.round(enemy.damage * (1 - reduction)));
  heroHp -= taken;
  enemy.hitsOnHero += 1;
  enemy.damageToHero += taken;
  flash(el.heroFigure);
  pulseClass(el.heroFigure, 'recoil');
  spawnImpact(el.heroFighter, 'wound');
  spawnDamageFloat(el.heroFighter, taken);
  if (heroHp <= 0) {
    die();
  } else {
    render();
  }
}

// Der Todeszoll: Die Asche einbehält einen Anteil der getragenen Asche —
// der Zollerlass aus dem Ruhm-Laden senkt den Anteil (Boden 3 %).
function takeDeathToll() {
  const toll = Math.min(state.ash, Math.round(state.ash * deathPenalty()));
  state.ash -= toll;
  return toll;
}

function retreatHint() {
  const back = lname(zoneDef(state.zone).name);
  const from = state.zone;
  const moved = retreatAfterDeath(enemy?.type, killsSinceDeath);
  if (!moved) return '';
  const to = lname(zoneDef(state.zone).name);
  return state.zone < from
    ? t('<br><br>Rückzug nach {to}: {n} Stufen stärker kehrt er nach {back} zurück.', { to, back, n: COMEBACK_LEVELS })
    : t('<br><br>Er sammelt sich in {to} und stellt den Boss später erneut.', { to });
}

function die() {
  // Aufwachen mit einem Anteil statt 0 — der sofortige Rückkehr-Versuch ist
  // angeschlagen, aber nicht tot; das Warten am Schrein behält seinen Wert.
  // Aschewille hebt den Anteil an.
  heroHp = Math.round(heroMaxHp() * deathReviveShare());
  paused = true;
  state.inField = false;
  state.recovering = settings.autoDescend;
  setLowHp(false);
  setBossFight(false);
  const toll = takeDeathToll();
  state.deaths += 1;
  sfx.death();
  // An einer unüberwundenen Boss-Wand erklärt der Tod den Weg zurück:
  // Dieses Gebiet spawnt bis zur Befreiung nur noch den Boss — Farmen
  // läuft über die Gebiete-Reise (erneutes Betreten setzt das Zählwerk).
  // Mit Auto-Abstieg weicht der Held selbst zurück und sagt, wohin.
  const wallHint = settings.autoDescend
    ? retreatHint()
    : enemy?.type === 'boss' && state.cleared <= state.zone
    ? t('<br><br>Wand erreicht: In diesem Gebiet wartet jetzt nur noch der Boss. Reise über die Gebiete zurück — erneutes Betreten setzt das Zählwerk zurück und stellt sichere Gegner zum Farmen. Komm stärker zurück.')
    : '';
  // Todesrückblick: Wer nicht versteht, warum er starb, kann nicht dazulernen —
  // das Overlay nennt den Bezwinger und die eingesteckte Summe.
  const recap = enemy
    ? t('<br><br>Gefallen gegen <strong>{name}</strong> (Lv {level}): {hits} Treffer, {damage} Schaden insgesamt.', { name: escapeHtml(enemyDisplayName(enemy)), level: enemy.level, hits: enemy.hitsOnHero, damage: formatNum(enemy.damageToHero) })
    : '';
  killsSinceDeath = 0;
  const text = t('<strong>{name}</strong> ist gefallen — die Asche nimmt dich zurück{toll}. Am Schrein erwachst du mit {pct} % deiner Lebenskraft.', {
    name: escapeHtml(lname(state.heroName)),
    toll: toll > 0 ? t(', und ihren Zoll: {n} Asche', { n: formatNum(toll) }) : '',
    pct: Math.round(deathReviveShare() * 100),
  }) + recap + wallHint;
  // Lesezeit nach Textlänge; ein Klick kehrt sofort zum Schrein zurück.
  showDismissibleOverlay(text, Math.max(4000, text.length * 45), true, returnToHub);
  render();
  save();
}

function enemyAttackInterval() {
  return enemy.attackIntervalMs * (enemy.enraged ? ENRAGE_INTERVAL_MULT : 1);
}

function updateEnrage() {
  // Der Nachhall rast wie ein Boss — das frühere Ich kämpft um sein Dasein.
  if (!enemy || (enemy.type !== 'boss' && enemy.type !== 'echo')) return;
  const enraged = enemy.hp / enemy.maxHp <= ENRAGE_THRESHOLD;
  if (enraged === enemy.enraged) return;
  enemy.enraged = enraged;
  el.enemyFigure.classList.toggle('enraged', enraged);
  el.enemyProfile.textContent = enraged ? t('Wütend') : '';
  el.enemyProfile.classList.toggle('enraged-label', enraged);
  if (enraged) sfx.enrage();
}

function tick() {
  const now = Date.now();
  const missed = now - lastTick - TICK_MS;
  lastTick = now;
  if (paused) return;
  // Gedrosselte Tabs und der Ruhezustand lassen Ticks aus — die Zeit wird
  // vorgemerkt. Hinter einem Overlay zählt nur, was es weit überdauert hätte.
  const covered = el.overlay.classList.contains('show');
  if (missed >= (covered ? OFFLINE_MIN_GAP_MS : THROTTLED_MS)) addBacklog(missed);
  // Das Overlay deckt die Arena vollständig ab — dahinter ruht der Kampf.
  if (!enemy || covered) return;
  updateEnrage();
  setBossFight(enemy.type === 'boss' || enemy.type === 'echo');
  setLowHp(heroHp / heroMaxHp() <= 0.25);
  heroAttackProgress += TICK_MS * heroAttackSpeed();
  enemyAttackProgress += TICK_MS;
  if (heroAttackProgress >= ATTACK_INTERVAL_MS) {
    // Den Überschuss behalten — sonst wirkt Angriffstempo nur in Tick-Stufen.
    heroAttackProgress -= ATTACK_INTERVAL_MS;
    heroAttack();
  }
  if (enemy && enemyAttackProgress >= enemyAttackInterval()) {
    enemyAttackProgress -= enemyAttackInterval();
    enemyAttack();
  }
}

// Der Schrein atmet: Außerhalb des Felds kehrt die Lebenskraft zurück —
// 2 % des Maximums pro Sekunde (Schrein-Atem beschleunigt das), ganz ohne
// Zutun.
function hubTick() {
  // Echte Zeit statt Ticks: Gedrosselte Tabs heilen genauso schnell.
  const now = Date.now();
  const elapsedMs = lastHubTick === null ? TICK_MS : Math.max(0, now - lastHubTick);
  lastHubTick = now;
  if (state.inField) return;
  const max = heroMaxHp();
  const waiting = awaitsDescent();
  // Der Abstieg wartet, bis der Schrein offen und unverdeckt zu sehen ist.
  const atShrine = !el.hub.hidden && !el.overlay.classList.contains('show');
  const regen = HUB_REGEN_PER_SECOND * hubRegenFactor();
  const waitMs = Math.max(descendGraceMs, (1 - heroHp / max) / regen * 1000);
  descendGraceMs = atShrine ? Math.max(0, descendGraceMs - elapsedMs) : DESCEND_GRACE_MS;
  if (heroHp >= max && !waiting) return;
  heroHp = Math.min(max, heroHp + max * regen * (elapsedMs / 1000));
  if (waiting && atShrine && heroHp >= max && descendGraceMs <= 0) {
    // Im Hintergrund kommt der Abstieg zu spät — der Rest war Kampfzeit.
    if (elapsedMs - waitMs >= THROTTLED_MS) addBacklog(elapsedMs - waitMs);
    descend();
    return;
  }
  renderHubHero();
}

function awaitsDescent() {
  return state.recovering && settings.autoDescend && !state.inField;
}

function renderHubHero() {
  const max = heroMaxHp();
  setText(el.heroNameText, lname(state.heroName));
  setText(el.hubHeroLevel, state.level);
  setHpBar(el.hubHeroHp, el.hubHeroHpGhost, (heroHp / max) * 100);
  setText(el.hubHeroHpText, `${formatNum(Math.ceil(Math.max(0, heroHp)))} / ${formatNum(max)}`);
  // Schrein-Regeneration sichtbar machen: Der Balken schimmert, während er
  // kehrt, und daneben zählt ein Timer die Sekunden bis zum vollen Leben.
  const regenerating = !state.inField && heroHp < max;
  const waiting = awaitsDescent();
  setHidden(el.stayButton, !waiting);
  if (waiting) {
    const healS = (max - heroHp) / (max * HUB_REGEN_PER_SECOND * hubRegenFactor());
    setText(el.stayButton, t('Abstieg in {n} s — hier bleiben', { n: Math.ceil(Math.max(healS, descendGraceMs / 1000)) }));
  }
  el.hubHeroHpBar.classList.toggle('regen', regenerating);
  if (regenerating) {
    const regen = HUB_REGEN_PER_SECOND * hubRegenFactor();
    const seconds = Math.ceil((max - heroHp) / (max * regen));
    setHidden(el.hubHeroRegen, false);
    setText(el.hubHeroRegen, t('voll in {n} s', { n: seconds }));
  } else {
    setHidden(el.hubHeroRegen, true);
  }
}

// Gegner-Inspektor: Hover auf den Gegner zeigt Schaden, Tempo, Temperament
// und die eigene Schadensminderung — „warum stirbe ich?" wird beantwortbar.
// Das Markup baut nur bei geänderter Signatur neu — nicht bei jedem Schlag.
let tooltipSignatur = '';

function renderEnemyTooltip() {
  if (!enemy) {
    if (tooltipSignatur) {
      el.enemyTooltip.innerHTML = '';
      tooltipSignatur = '';
    }
    return;
  }
  const reduction = armorReduction(heroArmor(), enemy.damage);
  const speed = fmtDec(1000 / enemyAttackInterval());
  const temperament = enemy.enraged
    ? t('Wütend — greift schneller an')
    : enemy.type === 'boss' ? t('Standard')
    : enemy.type === 'echo' ? t('Nachhall — kämpft wie du einst')
    : t(enemy.profileLabel || 'Standard');
  const memoryBonus = heroMemoryBonus(archetypeOf(enemy.name));
  const signatur = `${getLang()}|${enemy.name}|${enemy.level}|${enemy.type}|${memoryBonus}|${enemy.enraged ? 'wütend' : 'ruhig'}|${reduction.toFixed(3)}`;
  if (signatur === tooltipSignatur) return;
  tooltipSignatur = signatur;
  el.enemyTooltip.innerHTML = `
    <div class="tt-name">${escapeHtml(enemyDisplayName(enemy))}</div>
    <div class="tt-rarity">${typeLabelOf(enemy.type)} · Lv ${enemy.level}</div>
    <div class="tt-stat">${t('Schlag: bis zu {n} Schaden', { n: formatNum(enemy.damage) })}</div>
    <div class="tt-stat">${t('Angriffstempo: {s} / s', { s: speed })}</div>
    <div class="tt-stat">${t('Temperament: {t}', { t: temperament })}</div>
    ${memoryBonus > 0 ? `<div class="tt-stat">${t('Gedächtnis deiner Ausrüstung: +{n} % Schaden', { n: memoryBonus })}</div>` : ''}
    <div class="tt-stat">${t('Deine Rüstung mindert: {p} %', { p: Math.round(reduction * 100) })}</div>`;
}

const pointsFree = (n) => (n > 0 ? (n === 1 ? t('1 Punkt frei') : t('{n} Punkte frei', { n })) : null);

function render() {
  setText(el.hubLevel, state.level);
  setText(el.hubAsh, formatNum(state.ash));
  renderHubHero();
  setText(el.hudLevel, state.level);
  setText(el.hudAsh, formatNum(state.ash));
  setText(el.inventoryCount, `${state.inventory.length} / ${inventoryCap()}`);
  setHidden(el.statPointsRow, state.statPoints === 0);
  setText(el.statPointsValue, state.statPoints);
  const hasPoints = state.statPoints > 0;
  for (const button of el.statPlusButtons) {
    setHidden(button, !hasPoints || (button.dataset.stat === 'crit' && heroCritChance() >= CRIT_CHANCE_CAP));
  }
  for (const button of el.spendButtons) {
    button.classList.toggle('active', Number(button.dataset.amount) === statSpendAmount);
  }
  const statSpent = allocatedStatPoints();
  const statCost = statRespecCost();
  setHidden(el.statRespecRow, statSpent < STAT_RESPEC_MIN_SPENT);
  setText(el.statRespecCost, formatNum(statCost));
  el.statRespecButton.disabled = statSpent <= 0 || state.ash < statCost;
  setText(el.statRespecButton, statRespecArmed
    ? t('Wirklich? Die Werte fallen.')
    : statCost > 0 ? t('Punkte neu verteilen · {n} Asche', { n: formatNum(statCost) }) : t('Punkte neu verteilen · einmal kostenlos'));
  setText(el.skillPointsHud, state.skillPoints);
  el.skillPointsHud.classList.toggle('has-points', state.skillPoints > 0);
  const skillsLocked = state.level < SKILL_TREE_UNLOCK_LEVEL;
  // Der Schrein hält Kacheln verborgen, bis sie etwas zu sagen haben:
  // Fertigkeiten erwachen auf Stufe 20 (mit Toast), die Werkstatt erscheint
  // mit der ersten Beute — hint-drop hält sie dauerhaft sichtbar, sobald
  // einmal etwas gefunden wurde.
  setHidden(el.tileSkills, skillsLocked);
  setText(el.tileSkillsSub, pointsFree(state.skillPoints) ?? t('Wähle weise'));
  setText(el.tileHeroSub, pointsFree(state.statPoints) ?? t('Der Erweckte'));
  const claimable = state.achievementsPending?.length ?? 0;
  setText(el.tileAchievementsSub, claimable > 0 ? t('{n} zum Abholen', { n: claimable }) : t('Ruhm wird gezählt'));
  el.tileSkillsSub.classList.toggle('calling', state.skillPoints > 0);
  el.tileHeroSub.classList.toggle('calling', state.statPoints > 0);
  el.tileAchievementsSub.classList.toggle('calling', claimable > 0);
  setHidden(el.tileCrafting, !(state.inventory.length > 0 || state.hints['hint-drop']));
  setHidden(el.tileThrone, !state.crownWon);
  setText(el.tileThroneSub, state.crownWon && state.cleared >= MAIN_ZONE_COUNT
    ? t('Erneut erwachen · {n} Kronenasche', { n: formatNum(kronenascheReward(state.cleared)) })
    : state.crownWon ? t('Die Krone dieses Laufs fehlt') : t('Nach der Krone'));
  const zone = zoneDef(state.zone);
  setText(el.hudZone, `${lname(zone.continent)} · ${lname(zone.name)}`);
  const showProgress = state.cleared <= state.zone;
  setHidden(el.hudProgress, !showProgress);
  if (showProgress) {
    const bossPhase = state.zoneKills >= BOSS_AFTER_KILLS;
    setText(el.hudProgressText, bossPhase ? t('Boss!') : `${Math.min(state.zoneKills, BOSS_AFTER_KILLS)} / ${BOSS_AFTER_KILLS}`);
    el.hudProgressText.classList.toggle('gold', bossPhase);
    setWidth(el.hudProgressFill, Math.min(100, (state.zoneKills / BOSS_AFTER_KILLS) * 100));
  }
  setText(el.tileMapSub, state.cleared < MAIN_ZONE_COUNT
    ? t('{a} von {b} Gebieten offen', { a: Math.min(state.cleared + 1, MAIN_ZONE_COUNT), b: MAIN_ZONE_COUNT })
    : t('Tiefe {n} erreicht', { n: state.cleared + 1 - MAIN_ZONE_COUNT }));
  renderZones();
  renderCrafting();
  setHidden(el.doorButton, !(state.zone + 1 <= state.cleared));
  setText(el.doorButton, state.zone + 1 === MAIN_ZONE_COUNT ? t('In die Tiefen hinabsteigen') : t('Durch die Tür gehen'));
  checkOnboardingHints();
  renderSkillTree();
  setText(el.modalHeroLevel, state.level);
  setText(el.modalHeroXp, `${formatNum(state.xp)} / ${formatNum(xpNeeded(state.level))}`);
  setText(el.modalHeroHp, formatNum(heroMaxHp()));
  const dmgBase = heroDamage();
  setText(el.modalHeroDamage, `${formatNum(Math.round(dmgBase * (1 - DAMAGE_VARIANCE)))} – ${formatNum(Math.round(dmgBase * (1 + DAMAGE_VARIANCE)))}`);
  setText(el.modalHeroArmor, formatNum(heroArmor()));
  setText(el.modalHeroCrit, `${formatPct(heroCritChance())} %`);
  setText(el.modalHeroCritDmg, `${Math.round(critMultiplier() * 100)} %`);
  const leech = heroLifeleech();
  setText(el.modalHeroLeech, leech.pct && leech.flat
    ? `${leech.pct} % · +${formatNum(leech.flat)}`
    : leech.pct ? `${leech.pct} %`
    : leech.flat ? t('+{n} / Treffer', { n: formatNum(leech.flat) })
    : '0 %');
  setText(el.modalHeroSpeed, `${fmtDec(heroAttackSpeed())} / s`);
  setText(el.modalHeroKills, formatNum(state.kills));
  setText(el.heroLevel, t('Lv {n} · Held', { n: state.level }));
  el.game.classList.toggle('low-hp', state.inField && !paused && heroHp / heroMaxHp() <= 0.25);
  setHpBar(el.heroHp, el.heroHpGhost, (heroHp / heroMaxHp()) * 100);
  setText(el.fighterName, lname(state.heroName));
  setText(el.heroHpText, `${formatNum(Math.ceil(Math.max(0, heroHp)))} / ${formatNum(heroMaxHp())}`);
  // XP-Streifen: Der Stufenfortschritt läuft unter dem HP-Balken mit.
  const xpNeed = xpNeeded(state.level);
  setWidth(el.heroXpFill, Math.min(100, (state.xp / xpNeed) * 100));
  setText(el.heroXpText, `${formatNum(state.xp)} / ${formatNum(xpNeed)}`);
  if (enemy) {
    setText(el.enemyName, enemyDisplayName(enemy));
    setText(el.enemyLevel, `Lv ${enemy.level} · ${typeLabelOf(enemy.type)}`);
    setHpBar(el.enemyHp, el.enemyHpGhost, (enemy.hp / enemy.maxHp) * 100);
    setText(el.enemyHpText, `${formatNum(Math.max(0, enemy.hp))} / ${formatNum(enemy.maxHp)}`);
    renderEnemyTooltip();
  } else {
    setText(el.enemyLevel, '—');
    setWidth(el.enemyHp, 0);
    setText(el.enemyHpText, '—');
    renderEnemyTooltip();
  }
  renderGearIfDirty();
  renderStats();
  renderBestiary();
  renderAchievements();
  renderRuhmShop();
}

// Errungenschaften prüfen: Im 3-Sekunden-Tick reicht — Erfülltes landet im
// Abhol-Regal, meldet sich mit Toast und Klang und pulsier in den Annalen;
// gebucht wird der Ruhm erst beim Einsammeln. Offline-Errungenschaften
// erscheinen beim nächsten Tick wie gewohnt.
function checkAchievements() {
  const fresh = evaluateAchievements(state);
  if (!fresh.length) return;
  for (const id of fresh) {
    const achievement = ACHIEVEMENTS.find((a) => a.id === id);
    toast(t('Errungenschaft erfüllt: {name} — bereit zum Abholen.', { name: t(achievement.name) }), '#c1663a');
  }
  sfx.unlock();
  save();
}

// ——— Onboarding: Einmal-Hinweise im richtigen Moment ———

function hintOnce(key, text, { duration = 4400, pauseCombat = false } = {}) {
  if (state.hints[key]) return;
  // Kein Hinweis überdeckt laufende Overlays (Tod, Boss-Gate, Annalen).
  if (el.overlay.classList.contains('show')) return;
  state.hints[key] = true;
  const resume = pauseCombat && tickTimer && !paused;
  if (resume) paused = true;
  showDismissibleOverlay(text, duration, false, () => {
    if (resume) paused = false;
  });
  save();
}

// Zustandsbasierte Hinweise: in jedem render geprüft, fire-once. Sobald alle
// vier verbraucht sind, steigt render() hier ohne Inventar-/Ausrüstungs-
// Durchläufe aus — der Normalfall ab den ersten Spielminuten.
function checkOnboardingHints() {
  if (state.hints['hint-levelup'] && state.hints['hint-drop'] && state.hints['hint-epic'] && state.hints['hint-leech']) return;
  if (state.level >= 2) {
    hintOnce('hint-levelup', t('Jede Stufe bringt 2 Statpunkte (Held-Screen). Ab Stufe 20 erwacht der Fertigkeitenbaum — danach kommt alle zwei Stufen ein Runenpunkt dazu.'));
  }
  if (state.inventory.length > 0) {
    hintOnce('hint-drop', t('Beute landet im Inventar deines Helden — „Bestes anlegen" rüstet das Stärkste in einem Klick an.'));
  }
  if (ownsEpic()) {
    hintOnce('hint-epic', t('Legendäre Stücke (orange) tragen eine goldene Meisterschaft — einen Prozentbonus, den es sonst nirgends gibt. Halte ihn in Ehren.'));
  }
  if (ownsLifeleech()) {
    hintOnce('hint-leech', t('Lifeleech sitzt selten auf epischen und legendären Waffen — als Prozente deines Schadens oder als feste Zahl pro Treffer. Ein netter Bonus, der dich im Feld länger auf die Beine hält.'));
  }
}

function ownsEpic() {
  for (const slot of GEAR_SLOTS) {
    if (state.equipment[slot.key]?.rarity === 'legendär') return true;
  }
  return state.inventory.some((item) => item.rarity === 'legendär');
}

function ownsLifeleech() {
  for (const slot of GEAR_SLOTS) {
    const item = state.equipment[slot.key];
    if ((item?.lifeleech ?? 0) > 0 || (item?.lifeleechFlat ?? 0) > 0) return true;
  }
  return state.inventory.some((item) => (item.lifeleech ?? 0) > 0 || (item.lifeleechFlat ?? 0) > 0);
}

function playCombatIntro() {
  if (state.hints['hint-combat']) return;
  state.hints['hint-combat'] = true;
  const resume = () => {
    if (tickTimer) paused = false;
  };
  const page = (i) => () => (i + 1 < COMBAT_INTRO_PAGES.length
    ? showDismissibleOverlay(t(COMBAT_INTRO_PAGES[i + 1]), 4400, false, page(i + 1))
    : resume());
  paused = true;
  showDismissibleOverlay(t(COMBAT_INTRO_PAGES[0]), 4400, false, page(0));
  save();
}

function idleTick() {
  // Spielzeit: echte Wanduhr-Deltas, bei Kommastillstand (Throttling,
  // Ruhezustand) auf eine Minute je Tick geklemmt.
  const now = Date.now();
  if (lastPlayTick !== null) state.playtimeMs += Math.min(60000, now - lastPlayTick);
  lastPlayTick = now;
  checkAchievements();
  save();
  render();
}

function beginCombat() {
  if (tickTimer) return;
  spawnEnemy();
  paused = false;
  lastTick = Date.now();
  tickTimer = setInterval(tick, TICK_MS);
}

function descend() {
  if (!state.inField) {
    // Der Abstieg nimmt die Lebenskraft mit, wie der Schrein sie hinterlässt —
    // volle Kraft nur durch Warten (hubTick) oder eine gewonnene Tür.
    state.inField = true;
    state.recovering = false;
    save();
  }
  showScreen(el.game);
  render();
  beginCombat();
  setCombatIntensity(true);
  if (state.kills === 0) playCombatIntro();
}

// Beim ersten Betreten eines Kontinents (oder der Tiefen): seine Annale.
function announceContinent(index) {
  const key = continentLoreKeyOf(index);
  if (state.seenContinents.includes(key)) return;
  const lore = CONTINENT_LORE[key];
  if (!lore) return;
  state.seenContinents.push(key);
  showDismissibleOverlay(t(lore), 6800, true);
}

function enterZone(index) {
  if (index < 0 || index > state.cleared) return;
  state.zone = index;
  state.zoneKills = 0;
  doorHeals = false;
  announceContinent(index);
  save();
}

// Das Erwachen: Intro-Seiten für frisch Geformte, klickbar zum Weiterblättern —
// als Abschluss gibt sich der Held seinen Namen.
function playIntro() {
  const pages = [...INTRO_PAGES];
  const next = () => {
    if (!pages.length) return askHeroName();
    const page = pages.shift();
    showDismissibleOverlay(`<em>${t(page)}</em>`, pages.length ? 4200 : 3400, true, next);
  };
  next();
}

// Die Namensfrage: Kein Klick-Weiter hier — das Overlay bleibt stehen, Enter
// oder der Knopf bestätigen. Steuerzeichen schneidet die Save-Härtung ohnehin
// weg; hier klemmen wir nur Zeilenabstände und Länge vor. Wer leer lässt,
// bleibt schlicht „Held".
function askHeroName(rename = false) {
  showOverlay(`
    <h3>${t('Wie nennst du dich?')}</h3>
    <p>${t('Die Asche wird dich so erinnern — Lauf für Lauf, bis du selbst vergisst.')}</p>
    <input id="hero-name-input" class="hero-name-input" maxlength="24" autocomplete="off" spellcheck="false" placeholder="${t('Held')}">
    <button id="hero-name-confirm" class="btn-small hero-name-confirm">${rename ? t('Übernehmen') : t('Erwache')}</button>
  `, true);
  const input = document.getElementById('hero-name-input');
  if (rename && state.heroName !== 'Held') input.value = state.heroName;
  const confirm = () => {
    state.heroName = (input.value || '').replace(/\s+/g, ' ').trim().slice(0, 24) || 'Held';
    state.hints['hint-intro'] = true;
    save();
    hideOverlay();
    if (rename) {
      render();
      return;
    }
    showDismissibleOverlay(t('So sei gegrüßt, <strong>{name}</strong> — die Asche erinnert sich an dich.', { name: escapeHtml(lname(state.heroName)) }), 4400, true);
    render();
  };
  const onKey = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      confirm();
    }
  };
  input.addEventListener('keydown', onKey);
  document.getElementById('hero-name-confirm').addEventListener('click', confirm);
  setTimeout(() => input.focus(), 60);
}

function showVictory() {
  paused = true;
  state.inField = false;
  setLowHp(false);
  setBossFight(false);
  setCombatIntensity(false);
  sfx.victory();
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
  el.victoryKills.textContent = formatNum(state.kills);
  el.victoryLevel.textContent = formatNum(state.level);
  el.victoryAsh.textContent = formatNum(state.ash);
  setText(el.victoryHeroName, t('{name} trägt die Krone.', { name: lname(state.heroName) }));
  showScreen(el.sceneVictory);
  // Kronen-Settle: Der Titel senkt sich einmal glühend auf den Sieg-Screen.
  pulseClass(el.sceneVictory.querySelector('h2'), 'crown-settle', 1600);
}

function returnToHub() {
  clearTimeout(respawnTimer);
  if (autoDoorTimer) {
    // Das Feld verlassen bricht den Auto-Tür-Lauf ab — kein Weitergehen aus dem Hub.
    clearTimeout(autoDoorTimer);
    autoDoorTimer = null;
  }
  cancelScene();
  paused = true;
  doorHeals = false;
  state.inField = false;
  setLowHp(false);
  setBossFight(false);
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
  // Die Lebenskraft bleibt, wie das Feld sie hinterließ — der Schrein im
  // Hub regeneriert sie stetig (hubTick), und der Abstieg nimmt sie mit.
  enemy = null;
  setCombatIntensity(false);
  save();
  showScreen(el.hub);
  render();
}

function returnToMenu() {
  showScreen(el.menu);
}

// Szene-interne Reiter: gleiche Mechanik wie die Options-Tabs — Klick setzt
// den aktiven Knopf und die sichtbare Seite; onPage rendert die neue Seite
// sofort, sonst bliebe sie bis zum nächsten 3-Sekunden-Tick im alten Stand.
function bindSceneTabs(nav, panel, onPage) {
  nav.addEventListener('click', (e) => {
    const btn = e.target.closest('.options-tab');
    if (!btn) return;
    for (const tab of nav.querySelectorAll('.options-tab')) {
      tab.classList.toggle('active', tab === btn);
    }
    for (const page of panel.querySelectorAll('.options-page')) {
      page.hidden = page.dataset.page !== btn.dataset.tab;
    }
    onPage(btn.dataset.tab);
  });
}

function bindEvents() {
  el.shrineButton.addEventListener('click', () => {
    // Der Schrein verwirft den laufenden Kampf — Bosse heilen sich voll, der
    // Nachhall genauso: kein Zermürben über viele Besuche hinweg.
    if (enemy?.type === 'boss') toast(t('Der Boss heilt sich beim Verlassen vollständig.'));
    else if (enemy?.type === 'echo') toast(t('Der Nachhall heilt sich beim Verlassen vollständig.'));
    returnToHub();
  });
  el.btnDescend.addEventListener('click', descend);
  el.stayButton.addEventListener('click', () => {
    state.recovering = false;
    save();
    render();
  });
  el.doorButton.addEventListener('click', () => {
    if (state.zone + 1 > state.cleared) return;
    state.comeback = null; // selbst gewählt — keine Rückkehr von allein
    const heals = doorHeals;
    enterZone(state.zone + 1);
    enemy = null;
    heroAttackProgress = 0;
    enemyAttackProgress = 0;
    if (heals) heroHp = heroMaxHp();
    spawnEnemy();
    render();
  });
  el.hubMenu.addEventListener('click', returnToMenu);
  el.victoryContinue.addEventListener('click', returnToHub);
  el.hubOptions.addEventListener('click', () => openOptions('hub'));
  el.overlay.addEventListener('click', dismissOverlay);
  document.addEventListener('pointerover', placeTooltip);
  document.addEventListener('focusin', placeTooltip);
  bindTouchTooltips();
  document.addEventListener('keydown', (e) => {
    if (!['Escape', 'Enter', ' '].includes(e.key) || e.repeat || !isDismissible()) return;
    e.preventDefault();
    dismissOverlay();
  });
  bindSceneTabs(el.optionsTabs, el.optionsPanel, (tab) => {
    // Sofort rendern — der Guard in renderStats überspringt den Reiter,
    // solange er verborgen ist; ohne diesen Aufruf bliebe er bis zum
    // nächsten 3-Sekunden-Tick im alten Zustand.
    if (tab === 'stats') renderStats();
  });
  el.optionsPanel.addEventListener('change', (e) => {
    const input = e.target.closest('[data-setting]');
    if (input) {
      settings[input.dataset.setting] = input.checked;
      saveSettings();
      applySettings();
      return;
    }
    const select = e.target.closest('[data-choicesetting]');
    if (!select) return;
    settings[select.dataset.choicesetting] = select.value;
    saveSettings();
    applySettings();
  });
  el.optionsPanel.addEventListener('input', (e) => {
    const input = e.target.closest('[data-volume]');
    if (!input) return;
    settings[input.dataset.volume] = Number(input.value);
    saveSettings();
    applySettings();
  });
  el.resetButton.addEventListener('click', () => {
    if (!resetArmed) {
      resetArmed = true;
      el.resetButton.classList.add('armed');
      el.resetButton.textContent = t('Wirklich? Erneut klicken');
      resetTimer = setTimeout(() => {
        resetArmed = false;
        el.resetButton.classList.remove('armed');
        el.resetButton.textContent = t('Zurücksetzen');
      }, 4000);
      return;
    }
    clearTimeout(resetTimer);
    // purgeSaves löscht Hauptstand UND Backup-Kette und dämmt das Speichern
    // bis zum Reload — sonst lädt der nächste Start still das Backup und
    // der „gelöschte" Held kehrt zurück.
    purgeSaves();
    location.reload();
  });
  el.exportButton.addEventListener('click', () => {
    exportSave()
      .then((ok) => flashButton(el.exportButton, ok ? t('Exportiert ✓') : t('Abgebrochen')))
      .catch(() => flashButton(el.exportButton, t('Fehlgeschlagen')));
  });
  el.importButton.addEventListener('click', importSave);
  el.renameButton.addEventListener('click', () => askHeroName(true));
  el.feedbackButton.addEventListener('click', () => {
    const url = 'https://github.com/Trobikus/ashen-crown/issues';
    navigator.clipboard?.writeText(url).catch(() => {});
    try {
      window.open(url, '_blank');
    } catch {
      // Desktop-Webview blockt evtl. Pop-ups — die Zwischenablage reicht.
    }
    flashButton(el.feedbackButton, t('Adresse kopiert ✓'));
  });
  document.getElementById('btn-options-back').addEventListener('click', () => {
    showScreen(optionsReturnScreen ?? el.hub);
  });
  el.tileHero.addEventListener('click', () => showScreen(el.sceneHero));
  el.tileSkills.addEventListener('click', () => {
    if (state.level < SKILL_TREE_UNLOCK_LEVEL) return;
    showScreen(el.sceneSkills);
    // Sofort rendern — der Guard in renderSkillTree überspringt die Szene,
    // solange sie verborgen ist; ohne diesen Aufruf bliebe sie bis zum
    // nächsten 3-Sekunden-Tick im alten Zustand.
    renderSkillTree();
    hintOnce('hint-skills', t('Benachbarte Runen schalten andere frei — klicke verfügbare an. Maximal zwei Pfade erwachen gleichzeitig; „Runen neu schneiden“ bricht alles zurück und erstattet die Punkte.'));
  });
  el.tileMap.addEventListener('click', () => {
    resetZoneView();
    showScreen(el.sceneMap);
    renderZones();
    hintOnce('hint-map', t('Errungene Ebenen bleiben offen — reise zurück, um sicher Asche und Beute zu farmen.'));
  });
  el.tileCrafting.addEventListener('click', () => {
    showScreen(el.sceneCrafting);
    // Sofort rendern — sonst bleiben die Slots leer, bis der 3-Sekunden-Tick
    // die Szene das nächste Mal streift.
    renderCrafting();
    hintOnce('hint-crafting', t('Die Werkstatt stärkt getragene Ausrüstung: Verstärken hebt die Werte, Umschmieden die Seltenheit. Beides kostet Asche.'));
  });
  el.tileChronik.addEventListener('click', () => {
    renderChronicle();
    showScreen(el.sceneChronik);
  });
  el.tileBestiary.addEventListener('click', () => {
    showScreen(el.sceneBestiary);
    renderBestiary();
  });
  el.tileAchievements.addEventListener('click', () => {
    showScreen(el.sceneAchievements);
    renderAchievements();
  });
  el.achievementsList.addEventListener('click', (e) => {
    const claim = e.target.closest('[data-claim]');
    if (!claim) return;
    const reward = claimAchievement(state, claim.dataset.claim);
    if (!reward) return;
    toast(t('Ruhm eingeheimst: +{n} Ruhm.', { n: formatNum(reward) }), '#c1663a');
    sfx.unlock();
    save();
    renderAchievements();
    renderRuhmShop();
  });
  bindSceneTabs(el.achievementsTabs, el.achievementsPanel, (tab) => {
    if (tab === 'achievements') renderAchievements();
    if (tab === 'ruhm') renderRuhmShop();
  });
  el.ruhmShop.addEventListener('click', (e) => {
    const buy = e.target.closest('[data-buy]');
    if (!buy || buy.disabled) return;
    buyRuhmUpgrade(buy.dataset.buy);
  });
  el.tileThrone.addEventListener('click', () => {
    showScreen(el.sceneThrone);
    renderThrone();
  });
  el.legacyShop.addEventListener('click', (e) => {
    const buy = e.target.closest('[data-legacy]');
    if (!buy || buy.disabled) return;
    buyLegacy(buy.dataset.legacy);
  });
  el.prestigeButton.addEventListener('click', attemptPrestige);
  el.victoryThrone.addEventListener('click', () => {
    showScreen(el.sceneThrone);
    renderThrone();
  });
  bindCraftEvents(hooks);
  el.zoneList.addEventListener('click', (e) => {
    const pager = e.target.closest('.zone-pager');
    if (pager && !pager.disabled) {
      switchZoneView(Number(pager.dataset.dir));
      return;
    }
    const row = e.target.closest('.zone-row');
    if (!row || row.disabled) return;
    state.comeback = null;
    enterZone(Number(row.dataset.zone));
    showScreen(el.hub);
    render();
  });
  el.sortInventoryButton.addEventListener('click', sortInventory);
  el.equipBestButton.addEventListener('click', equipBest);
  el.sellButton.addEventListener('click', sellButtonAction);
  el.sellAllButton.addEventListener('click', selectAllForSale);
  el.lockButton.addEventListener('click', toggleLockMode);
  el.inventoryGrid.addEventListener('click', handleInventoryClick);
  el.overflowGrid.addEventListener('click', handleInventoryClick);
  bindDragAndDrop();
  for (const button of el.statPlusButtons) {
    bindHoldToRepeat(button, () => allocateStat(button.dataset.stat));
  }
  el.statRespecButton.addEventListener('click', attemptStatRespec);
  for (const button of el.spendButtons) {
    button.addEventListener('click', () => {
      statSpendAmount = Number(button.dataset.amount);
      render();
    });
  }
  bindSkillTreeEvents(hooks);
  for (const slotEl of el.gearSlots) {
    slotEl.addEventListener('click', () => unequipItem(slotEl.dataset.slot));
    // Tastaturbedienung (Tab + Enter/Leer) für die Slot-Divs — der Tooltip
    // erscheint über :focus-visible, das Ablegen wie per Klick.
    slotEl.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      unequipItem(slotEl.dataset.slot);
    });
  }
  document.querySelectorAll('[data-back]').forEach((btn) => {
    btn.addEventListener('click', () => showScreen(el.hub));
  });
}

function ensureInit() {
  if (el.game) return;
  awaitSaveOwner();
  cacheDom();
  Object.assign(hooks, {
    after: () => { heroHp = Math.min(heroHp, heroMaxHp()); save(); render(); },
    clampHp: () => { heroHp = Math.min(heroHp, heroMaxHp()); },
    save,
    render,
  });
  bindEvents();
  initItems({ clampHp: () => { heroHp = Math.min(heroHp, heroMaxHp()); }, save, render });
  buildSkillTree();
  buildZoneList();
  buildCraftSlots();
  applySkillView();
  loadSettings();
  applySettings();
  setInterval(idleTick, STATS_SYNC_INTERVAL_MS);
  setInterval(hubTick, TICK_MS);
  // Sprachwechsel: statische Texte übernimmt applyStaticI18n (settings.js),
  // hier laufen die dynamischen Ansichten neu — Gebiete-Zeilen sind beim Bau
  // übersetzt, Gear-Tooltips tragen übersetzte Werte im Markup.
  onLangChange(() => {
    rebuildZoneList();
    refreshSkillLabels();
    markGearDirty();
    render();
  });
}

const isUnborn = () => !state.hints['hint-intro'] && state.heroName === 'Held' && state.kills === 0 && state.prestigeRuns === 0;

// Der Spielstand wird erst nach der Anmeldung geladen: Er liegt je Konto
// getrennt (saveslot.js), vor der Bestätigung ist noch kein Konto bekannt.
// Die Einstellungen (Optionen im Menü) brauchen ihn nicht.
let progressLoaded = false;
function loadProgress() {
  if (progressLoaded) return;
  progressLoaded = true;
  setSaveOwner(playerId());
  hasSave = loadSave();
  if (hasSave) {
    // Persistierte Lebenskraft übernehmen — 0 heißt voll (Alter Bestand).
    heroHp = state.hp > 0 ? Math.min(state.hp, heroMaxHp()) : heroMaxHp();
    applyOfflineProgress();
  }
}

export function startGame() {
  ensureInit();
  loadProgress();
  showScreen(el.hub);
  render();
  if (!visited) {
    visited = true;
    // Der 3-Sekunden-Tick speichert schon während des Intros — ob es noch
    // aussteht, entscheidet darum der unberührte Held, nicht der Spielstand.
    if (!hasSave || isUnborn()) {
      paused = true;
      playIntro();
    } else {
      // Rettungs-Meldung schlägt Offline-Zusammenfassung — letztere bleibt
      // für den nächsten Start liegen, bis sie drankommt.
      const notice = consumeSaveNotice();
      if (notice) showDismissibleOverlay(notice, 5000);
      else {
        const summary = consumeOfflineSummary();
        if (summary && settings.offlineSummary) showDismissibleOverlay(summary, Math.max(4500, summary.length * 45));
      }
    }
  }
}

export function openOptions(from) {
  ensureInit();
  // Vor dem Erwachen gibt es noch niemanden umzubenennen.
  el.renameButton.disabled = isUnborn();
  optionsReturnScreen = from === 'menu' ? el.menu : el.hub;
  showScreen(el.sceneOptions);
  render();
}
