// Der Thron: Kronenasche, das Vermächtnis und „Erneut erwachen". Die Prestige-
// Szene — erst nach dem ersten Kronensieg über die Hub-Kachel erreichbar.
// Rendering und Kauf der Titel leben hier; der eigentliche Lauf-Reset als
// abgeschlossener Akt ebenfalls — die Kern-Werte (Szene öffnen, rendern,
// Lebenskraft) zieht er sich vom Bus.
import { state } from './state.js';
import { MAIN_ZONE_COUNT, GEAR_SLOTS, formatNum, zoneDef } from './data.js';
import { t, lname } from './i18n.js';
import { heroMaxHp, heroAttackSpeed } from './stats.js';
import { LEGACY_TITLES, kronenascheAvailable, kronenascheBaseFactor, kronenascheEarnedOf, kronenascheReward, legacyLevel } from './prestige.js';
import { buildEchoSnapshot } from './echo.js';
import { el } from './dom.js';
import { pulseClass, syncRows, syncHtml } from './domfx.js';
import { sfx, setCombatIntensity } from './audio.js';
import { toast } from './feedback.js';
import { resetGearForPrestige } from './items.js';
import { save } from './saveio.js';
import { showDismissibleOverlay } from './overlay.js';
import { use } from './bus.js';

function renderThrone() {
  if (el.sceneThrone.hidden) return;
  el.throneSummary.textContent = t('{a} Kronenasche verfügbar · {b} erworben · {c} hinter dir', {
    a: formatNum(kronenascheAvailable(state)),
    b: formatNum(kronenascheEarnedOf(state)),
    c: `${formatNum(state.prestigeRuns)} ${state.prestigeRuns === 1 ? t('Lauf') : t('Läufe')}`,
  }) + (kronenascheEarnedOf(state) > 0 ? ` · ${t('Segen +{a} % Asche & Erfahrung', { a: Math.round(kronenascheBaseFactor(state) * 100) })}` : '');
  const rows = [];
  const head = document.createElement('h3');
  head.textContent = t('Das Vermächtnis');
  rows.push(head);
  const available = kronenascheAvailable(state);
  for (const [title, def] of Object.entries(LEGACY_TITLES)) {
    const level = legacyLevel(state, title);
    const maxed = level >= def.levels.length;
    const cost = maxed ? 0 : def.levels[level];
    // Kronen-Akzent: Der Thron-Laden spricht eine andere Währung als der
    // Ruhm-Laden — das soll man den Zeilen ansehen.
    const row = document.createElement('div');
    row.className = 'chronicle-entry chronicle-entry-legacy';
    const who = document.createElement('div');
    who.className = 'chronicle-who';
    who.textContent = maxed
      ? t('{name} — vollständig', { name: t(def.name) })
      : t('{name} · Stufe {a}/{b}', { name: t(def.name), a: level + 1, b: def.levels.length });
    const text = document.createElement('div');
    text.className = 'chronicle-text';
    text.textContent = t(def.desc) + (level > 0 ? t(' (Aktuell: Stufe {n})', { n: level }) : '');
    const buy = document.createElement('button');
    buy.className = 'btn-small';
    buy.dataset.legacy = title;
    if (maxed) {
      buy.textContent = t('Ausgeschöpft');
      buy.disabled = true;
    } else {
      buy.textContent = t('Kaufen · {n} Kronenasche', { n: cost });
      buy.disabled = available < cost;
    }
    row.append(who, text, buy);
    rows.push(row);
  }
  syncRows(el.legacyShop, rows);
  const ready = state.cleared >= MAIN_ZONE_COUNT;
  const reward = kronenascheReward(state.cleared);
  // Vorschau als Zwei-Spalten: Was verfällt, was bleibt — der größte Moment
  // des Spiels verdient eine klare Abbildung statt Fließtext.
  syncHtml(el.prestigePreview, ready
    ? `<div class="prestige-reward">${t('Der Lauf zahlt <strong>{n} Kronenasche</strong>.', { n: reward })}</div>
      <div class="prestige-columns">
        <div class="prestige-col"><h4>${t('Verfällt')}</h4><ul><li>${t('Zone & Gebiete')}</li><li>${t('Held — Stufe, EP, Punkte')}</li><li>${t('Asche')}</li><li>${t('Ausrüstung & Inventar')}</li><li>${t('Runen & Pfad-Bindung')}</li></ul></div>
        <div class="prestige-col prestige-col-kept"><h4>${t('Bleibt')}</h4><ul><li>${t('Ruhm — Errungenschaften & Laden')}</li><li>${t('Kronenasche & Vermächtnis')}</li><li>${t('Bestiarium')}</li><li>${t('Chronik & Statistik')}</li></ul></div>
      </div>`
    : t('Der Thron verlangt die Krone dieses Laufs — hebe sie zuerst erneut.'));
  el.prestigeButton.disabled = !ready;
  el.prestigeButton.classList.toggle('armed', prestigeArmed);
  el.prestigeButton.textContent = prestigeArmed
    ? t('Wirklich? Erwache erneut.')
    : ready ? t('Erneut erwachen · {n} Kronenasche', { n: reward }) : t('Die Krone dieses Laufs fehlt');
}

function buyLegacy(title) {
  const def = LEGACY_TITLES[title];
  const level = legacyLevel(state, title);
  if (!def || level >= def.levels.length) return;
  const cost = def.levels[level];
  if (kronenascheAvailable(state) < cost) return;
  state.kronenascheAusgegeben += cost;
  state.legacy[title] = level + 1;
  toast(t('{name} — Stufe {n}.', { name: t(def.name), n: level + 1 }), '#c1663a');
  sfx.unlock();
  save();
  renderThrone();
  use('render')();
}

let prestigeArmed = false;

let prestigeArmTimer = null;

function attemptPrestige() {
  if (state.cleared < MAIN_ZONE_COUNT) return;
  if (!prestigeArmed) {
    prestigeArmed = true;
    el.prestigeButton.classList.add('armed');
    clearTimeout(prestigeArmTimer);
    prestigeArmTimer = setTimeout(() => {
      prestigeArmed = false;
      prestigeArmTimer = null;
      renderThrone();
    }, 4000);
    renderThrone();
    return;
  }
  clearTimeout(prestigeArmTimer);
  prestigeArmTimer = null;
  prestigeArmed = false;
  const reward = kronenascheReward(state.cleared);
  // Der Nachhall: Die Asche formt aus dem ENDENDEN Lauf ein Abbild — Name,
  // Stufe, Tempo und die Klinge samt Gedächtnis — bevor der Reset alles
  // verwirft. Der Snapshot wandert in die Grenzzone des alten Laufs (siehe
  // echo.js) und wartet dort auf den nächsten Aufstieg.
  const echo = buildEchoSnapshot(state, { attackSpeed: heroAttackSpeed() });
  state.kronenascheEarned += reward;
  state.prestigeRuns += 1;
  // Der Lauf verfällt — alles Run-Bezogene kehrt zum Erwachen zurück. Die
  // Start-Werte kommen aus den Titel-Definitionen (perLevel), nie aus Kopien.
  state.ash = LEGACY_TITLES['der-vorbereitete'].perLevel * legacyLevel(state, 'der-vorbereitete');
  state.xp = 0;
  state.level = 1;
  state.maxHp = 35;
  state.damage = 2;
  state.armorBase = 0;
  state.critBonus = 0;
  state.statPoints = LEGACY_TITLES['alter-pfad'].perLevel * legacyLevel(state, 'alter-pfad');
  state.skillPoints = 0;
  state.skills = ['start'];
  state.inventory = [];
  state.overflow = [];
  for (const slot of GEAR_SLOTS) state.equipment[slot.key] = null;
  // „Ausrüstung & Inventar verfällt" gilt auch fürs Panel — ohne den Reset
  // zeigt es den alten Stand weiter (gearDirty bliebe false).
  resetGearForPrestige();
  state.zone = 0;
  state.cleared = 0;
  state.zoneKills = 0;
  state.safedropZones = {};
  state.echo = echo;
  // Die Annalen erneut: Der zweite Lauf liest dieselbe Geschichte neu.
  state.seenContinents = [];
  state.inField = false;
  state.recovering = false;
  state.comeback = null;
  state.backlogMs = 0;
  use('heroHp').set(heroMaxHp());
  setCombatIntensity(false);
  sfx.victory();
  save();
  use('showScreen')(el.hub);
  // Asche-Wiedergeburt: Der Hub atmet einmal kronengolden, während der
  // neue Lauf beginnt.
  pulseClass(el.hub, 'ash-rebirth', 1800);
  use('render')();
  showDismissibleOverlay(
    t('Du erwachst erneut — der Lauf zahlt <strong>{n} Kronenasche</strong>. Die Asche erinnert sich an alles andere.', { n: reward })
    + ' '
    + t('Und sie formt schon etwas: Ein Nachhall deiner selbst wartet in {zone} — mit allem, was du warst.', { zone: lname(zoneDef(echo.zone).name) }),
    6500,
    true,
  );
}

export { renderThrone, buyLegacy, attemptPrestige };
