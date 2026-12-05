// Smoke-Checks für die in Node importierbaren Spielmodule (kein DOM nötig):
// Errungenschaften/Ruhm-Wirtschaft, Kauf-Effekte aus state.js und die
// Pfad-Bindung im Fertigkeitenbaum. Ein fehlgeschlagener Check setzt Exit 1.
//
//   node tools/smoke.mjs

import { register } from 'node:module';

// Asset-Importe (SVG/PNG/CSS/JSON) auf Stubs mappen — offline.js zieht
// items.js mit Icon-Importen; derselbe Hook wie im i18n-Runtime-Check.
register('./i18n-runtime-loader.mjs', import.meta.url);

let failed = 0;

const assert = (cond, label) => {
  if (cond) {
    console.log(`✓ ${label}`);
  } else {
    console.error(`✗ ${label}`);
    failed += 1;
  }
};

// ——— Errungenschaften & Ruhm ———
const A = await import('../src/achievements.js');
const D = await import('../src/data.js');

assert(A.ACHIEVEMENTS.length === 31, `31 Errungenschaften definiert (${A.ACHIEVEMENTS.length})`);
assert(A.ACHIEVEMENTS.every((a) => typeof a.check === 'function' && typeof a.progress === 'function'), 'jede Errungenschaft hat check + progress');
const ruhmTotal = A.ACHIEVEMENTS.reduce((sum, a) => sum + a.ruhm, 0);
assert(ruhmTotal === 82, `Gesamt-Ruhm 82 (${ruhmTotal})`);
const shopCost = Object.values(A.RUHM_SHOP).reduce((sum, def) => sum + def.levels.reduce((s, level) => s + level, 0), 0);
assert(shopCost === 168, `Ruhm-Laden kostet 168 (${shopCost}) — bewusst mehr als der Ertrag`);
assert(Object.keys(A.RUHM_SHOP).length === 10, `10 Ruhm-Käufe definiert (${Object.keys(A.RUHM_SHOP).length})`);

// checks feuern auf synthetischem Maximal-Zustand (inkl. vollem Bestiarium
// und 2.000+ Beutestücken, damit auch die Stufen-Errungenschaften feuern):
const bestiary = {};
for (const zone of D.ZONE_ENEMIES) {
  for (const type of ['normal', 'elite', 'boss']) bestiary[zone[type].name] = 1;
}
const fake = { kills: 60000, deaths: 300, playtimeMs: 400000e3, drops: { gewoehnlich: 1900, magisch: 40, selten: 40, episch: 19, 'legendär': 60 }, cleared: 120, bestiary, achievements: [], echo: { defeated: true }, equipment: { waffe: { memory: { schatten: 300 } } }, inventory: [] };
const fresh = A.evaluateAchievements(fake);
assert(fresh.length === A.ACHIEVEMENTS.length, `alle Errungenschaften feuern auf Maximal-Zustand (${fresh.length}/${A.ACHIEVEMENTS.length})`);
// Ruhm erst beim Abholen: Erfülltes wartet im Abhol-Regal, der Claim bucht.
assert(A.ruhmEarned(fake) === 0 && A.ruhmPending(fake) === 82, `ungeholt: Ruhm 0, 82 im Regal (${A.ruhmEarned(fake)}/${A.ruhmPending(fake)})`);
for (const id of fresh) A.claimAchievement(fake, id);
assert(A.ruhmEarned(fake) === 82 && A.ruhmPending(fake) === 0 && A.evaluateAchievements(fake).length === 0, `nach Abholen: 82 gebucht, Regal leer, kein zweites Feuern (${A.ruhmEarned(fake)}/${A.ruhmPending(fake)})`);

// ——— Härtung: vervielfachter Ruhm durch wiederholte IDs (sanitizeAchievements) ———
// Bearbeitete Stände dürfen Ruhm weder stapeln noch doppelt buchen.
const canon = A.sanitizeAchievements(['ernte-1', 'ernte-1', 'unbekannt', 'sturz-1'], ['ernte-1', 'ernte-1', 'zeit-1', 'auch-unbekannt']);
assert(canon.claimed.join(',') === 'ernte-1,sturz-1', `Annalen kanonisch: Duplikate/Unbekanntes raus (${canon.claimed.join(',')})`);
assert(canon.pending.join(',') === 'zeit-1', `Regal kanonisch: Duplikate/Unbekanntes raus, Eingesammeltes entfernt (${canon.pending.join(',')})`);
assert(A.ruhmEarned({ achievements: canon.claimed }) === 2 && A.ruhmPending({ achievementsPending: canon.pending }) === 1, `Ruhm aus kanonischen Mengen: gebucht 1+1=2, Regal 1 (${A.ruhmEarned({ achievements: canon.claimed })}/${A.ruhmPending({ achievementsPending: canon.pending })})`);

// ——— Härtung: Kaufstufen & Ruhm-Buchhaltung (sanitizeShopPurchases) ———
// Negative/gebrochene Stufen verfälschen die Wirtschaft; Käufe ohne Ruhm-
// Kosten werden über die Ausgaben nachberechnet.
const shop = A.sanitizeShopPurchases({ beutelschein: 9, zollerlass: -2, aschesegen: 2.5 }, 5);
assert(shop.purchases.beutelschein === 3 && shop.purchases.zollerlass === 0 && shop.purchases.aschesegen === 2, `Kaufstufen ganzzahlig 0..Max: 9→3, −2→0, 2.5→2 (${shop.purchases.beutelschein}/${shop.purchases.zollerlass}/${shop.purchases.aschesegen})`);
assert(shop.ruhmAusgegeben === 27, `Buchhaltung nachberechnet: Einkauf 18+9=27, Reroll-Rest 0 (${shop.ruhmAusgegeben})`);
const rerolls = A.sanitizeShopPurchases({ beutelschein: 2 }, 20);
assert(rerolls.ruhmAusgegeben === 20, `legitime Buchhaltung unverändert: 9 Einkauf + 11 Rerolls (${rerolls.ruhmAusgegeben})`);
const frei = A.sanitizeShopPurchases({ kriegerherz: 3 }, 0);
assert(frei.ruhmAusgegeben === 21, `Kauf ohne Ruhm wird nachberechnet: 0 → 21 (${frei.ruhmAusgegeben})`);

// Fortschritt der Tiefen-Errungenschaften zählt ab null (nicht negativ):
const tiefe1 = A.ACHIEVEMENTS.find((a) => a.id === 'tiefe-1');
const [cur] = tiefe1.progress({ cleared: 20 });
assert(cur === 0, `Tiefen-Fortschritt vor Zone 50 zeigt 0 (${cur})`);

// ——— Kauf-Effekte (state.js) ———
const S = await import('../src/state.js');
const STATS = await import('../src/stats.js');
S.state.shopPurchases = { beutelschein: 3, zollerlass: 4, aschesegen: 3, tiefenkunde: 3, werkstatthandwerk: 3 };
assert(S.inventoryCap() === 64, `Beutelschein 3 → Inventar 64 (${S.inventoryCap()})`);
assert(S.deathPenalty() === 0.03, `Zollerlass 4 → Todeszoll 3 % (${S.deathPenalty()})`);
assert(S.ashGainFactor() === 1.3, `Aschesegen 3 → ×1,3 Asche (${S.ashGainFactor()})`);
assert(S.offlineCapMs() === 20 * 60 * 60 * 1000, `Tiefenkunde 3 → 20 h Offline-Cap (${S.offlineCapMs() / 3600000} h)`);
assert(S.craftCostFactor() === 0.85, `Werkstatthandwerk 3 → 85 % Werkstatt-Kosten (${S.craftCostFactor()})`);
S.state.shopPurchases = { beutelschein: 0, zollerlass: 0, aschesegen: 0, tiefenkunde: 0, werkstatthandwerk: 0 };
assert(S.inventoryCap() === 40 && S.offlineCapMs() === 8 * 60 * 60 * 1000, 'ohne Käufe: Basis 40 Plätze / 8 h');
S.state.ash = 1e15 - 5;
S.addAsh(10);
assert(S.state.ash === 1e15, 'Aschegewinn sättigt zur Laufzeit an der Save-Wertgrenze');
S.addAsh(Infinity);
assert(S.state.ash === 1e15, 'nicht endlicher Aschegewinn kann die Obergrenze nicht umgehen');
S.state.ash = 0;
const critScoreBase = { damage: 0, hp: 0, armor: 0, critChance: 0, critDmg: 0, damagePct: 0, hpPct: 0, armorPct: 0, lifeleech: 0, lifeleechFlat: 0 };
const critScoreItem = { ...critScoreBase, critChance: 10 };
assert(D.itemScore(critScoreItem, 0) === D.itemScore(critScoreBase, 0), 'Krit-Affix zählt beim Anlegen nicht über die verbleibende Kritchance hinaus');
assert(D.itemScore(critScoreItem, 10) > D.itemScore(critScoreBase, 10), 'Krit-Affix behält seinen Wert unterhalb des Kritlimits');
// Neue Käufe (0.18.1+): die fünf Faktoren greifen an ihren Hebeln.
S.state.shopPurchases.kriegerherz = 3;
S.state.shopPurchases.wuchtschlag = 3;
S.state.shopPurchases.altelehre = 3;
S.state.shopPurchases.schreinatem = 3;
S.state.shopPurchases.aschwille = 3;
assert(Math.abs(S.heroHpFactor() - 1.15) < 1e-9, `Kriegerherz 3 → ×1,15 Lebenskraft (${S.heroHpFactor()})`);
assert(Math.round(STATS.heroMaxHp()) === Math.round(S.state.maxHp * 1.15), `heroMaxHp multipliziert Kriegerherz ein (${STATS.heroMaxHp()})`);
assert(S.critDmgBonusPct() === 30 && Math.abs(STATS.critMultiplier() - 2.3) < 1e-9, `Wuchtschlag 3 → Krit ×2,3 (${STATS.critMultiplier()})`);
assert(Math.abs(S.hubRegenFactor() - 1.75) < 1e-9, `Schrein-Atem 3 → ×1,75 Regen (${S.hubRegenFactor()})`);
assert(Math.abs(S.deathReviveShare() - 0.4) < 1e-9, `Aschewille 3 → Auferstehung 40 % (${S.deathReviveShare()})`);
assert(Math.abs(S.xpGainFactor() - 1.15) < 1e-9, `Alte Lehre 3 → ×1,15 XP (${S.xpGainFactor()})`);
S.state.shopPurchases = { beutelschein: 0, zollerlass: 0, aschesegen: 0, tiefenkunde: 0, werkstatthandwerk: 0, kriegerherz: 0, wuchtschlag: 0, altelehre: 0, schreinatem: 0, aschwille: 0 };
assert(S.xpGainFactor() === 1 && Math.abs(S.deathReviveShare() - 0.25) < 1e-9 && STATS.heroMaxHp() === S.state.maxHp, 'ohne Käufe: XP/Revive/HP auf Basis');

// ——— Pfad-Bindung (skilltree.js über attemptAllocate) ———
const T = await import('../src/skilltree.js');
// Ertrags-Obergrenze: Zwei vollständige Pfade à 51 Knoten — mehr gibt es nie.
assert(T.MAX_SKILL_POINTS === 102, `Maximal 102 Runenpunkte (2×51) (${T.MAX_SKILL_POINTS})`);
const st = S.state;
st.level = 30;
st.skillPoints = 10;
st.skills = ['start', 'kr0'];
T.attemptAllocate('hr0', { after: () => {} });
assert(st.skills.includes('hr0'), 'zweite Farbe (Haut) lässt sich skillen');
const sizeAfterTwo = st.skills.length;
T.attemptAllocate('ar0', { after: () => {} });
assert(st.skills.length === sizeAfterTwo, 'dritte Farbe (Asche) ist versiegelt');
T.attemptAllocate('gr0', { after: () => {} });
assert(st.skills.length === sizeAfterTwo, 'vierte Farbe (Geist) ist versiegelt');
T.attemptAllocate('kr1', { after: () => {} });
assert(st.skills.includes('kr1'), 'eigene Farbe bleibt offen (Nachbarschaft start→kr1)');
st.skills = ['start'];
T.attemptAllocate('ar0', { after: () => {} });
assert(st.skills.includes('ar0'), 'nach Respec ist jede Farbe wieder offen');
st.skills = ['start'];
st.skillPoints = 0;

// ——— Härtung: Doppelte Runen im Spielstand (sanitizeSkills) ———
// Bearbeitete/beschädigte Stände dürfen Runen nicht mehrfach zählen.
const kr0 = D.SKILL_NODES_BY_ID['kr0'];
const deduped = T.sanitizeSkills(['start', 'kr0', 'kr0', 'gr0', 'unbekannt', 'ar0', 'ar0']);
assert(deduped.join(',') === 'start,kr0,gr0', `Duplikate/Unbekanntes raus, dritte Farbe gekappt (${deduped.join(',')})`);
assert(T.sanitizeSkills(['kr0', 'kr0']).join(',') === 'start,kr0', 'fehlender Start wird genau einmal ergänzt');
st.skills = T.sanitizeSkills(['start', 'kr0', 'kr0', 'kr0']);
assert(T.skillBonus(kr0.effects[0].stat) === kr0.effects[0].value, `skillBonus zählt jede Rune genau einmal (${T.skillBonus(kr0.effects[0].stat)})`);
st.skills = ['start'];

// ——— Werkstatt-Kosten beachten den Rabatt (crafting.js) ———
const C = await import('../src/crafting.js');
assert(typeof C.renderCrafting === 'function', 'crafting.js lädt isoliert in Node');
const itemAnchorIndex = D.LAST_ZONE_INDEX;
const itemDepthIndex = itemAnchorIndex + 30;
const anchorZone = D.zoneDef(itemAnchorIndex);
const depthZone = D.zoneDef(itemDepthIndex);
const anchorEnemy = D.enemyDef(itemAnchorIndex).normal;
const depthEnemy = D.enemyDef(itemDepthIndex).normal;
const weaponSlot = D.GEAR_SLOTS.find((slot) => slot.key === 'waffe');
const chestSlot = D.GEAR_SLOTS.find((slot) => slot.key === 'brust');
const tierFiveWeapon = weaponSlot.bases.find((base) => base.tier === 5);
const tierFiveChest = chestSlot.bases.find((base) => base.tier === 5);
const savedRandom = Math.random;
let anchorWeapon, depthWeapon, anchorChest, depthChest, newlyUnlockedBase, lateBase;
try {
  Math.random = () => 0.5;
  anchorWeapon = D.rollItemValues(weaponSlot, D.rarityOf('legendär'), anchorZone.ilvl, tierFiveWeapon, itemAnchorIndex);
  depthWeapon = D.rollItemValues(weaponSlot, D.rarityOf('legendär'), depthZone.ilvl, tierFiveWeapon, itemDepthIndex);
  anchorChest = D.rollItemValues(chestSlot, D.rarityOf('legendär'), anchorZone.ilvl, tierFiveChest, itemAnchorIndex);
  depthChest = D.rollItemValues(chestSlot, D.rarityOf('legendär'), depthZone.ilvl, tierFiveChest, itemDepthIndex);
  newlyUnlockedBase = D.pickBase(weaponSlot, D.zoneDef(22).ilvl);
  lateBase = D.pickBase(weaponSlot, anchorZone.ilvl);
} finally {
  Math.random = savedRandom;
}
const weaponAnchorRatio = anchorWeapon.damage / anchorEnemy.hp;
const weaponDepthRatio = depthWeapon.damage / depthEnemy.hp;
const chestAnchorRatio = anchorChest.hp / anchorEnemy.damage;
const chestDepthRatio = depthChest.hp / depthEnemy.damage;
assert(Math.abs(weaponDepthRatio / weaponAnchorRatio - 1) < 0.005, `Waffenstärke bleibt relativ zum Gegnerleben bis Tiefe 30 stabil (${(weaponAnchorRatio * 100).toFixed(3)} % → ${(weaponDepthRatio * 100).toFixed(3)} %)`);
assert(Math.abs(chestDepthRatio / chestAnchorRatio - 1) < 0.005, `Rüstungsleben bleibt relativ zum Gegnerschaden bis Tiefe 30 stabil (${(chestAnchorRatio * 100).toFixed(1)} % → ${(chestDepthRatio * 100).toFixed(1)} %)`);
assert(newlyUnlockedBase.tier < 4 && lateBase.tier === 4, `späte Waffenbasiswahl bevorzugt die stärkere Prägung statt blind nur die höchste Stufe (${newlyUnlockedBase.tier} → ${lateBase.tier})`);
const anchorEnhance = D.enhanceBonusFor({ slot: 'waffe', rarity: 'selten', ilvl: anchorZone.ilvl }, 1).damage;
const depthEnhance = D.enhanceBonusFor({ slot: 'waffe', rarity: 'selten', ilvl: depthZone.ilvl }, 1).damage;
const enemyHpGrowth = depthEnemy.hp / anchorEnemy.hp;
assert(Math.abs((depthEnhance / anchorEnhance) / enemyHpGrowth - 1) < 0.01, `Tiefen-Verstärkung folgt dem Itemlevel und der Gegnerkurve (${(depthEnhance / anchorEnhance).toFixed(1)}× / ${enemyHpGrowth.toFixed(1)}×)`);

const legendaryKills = [0, 9, 24, 49].map((cleared) => Math.round(D.reforgePrice(3, cleared) / D.enemyDef(cleared).normal.ash));
assert(new Set(legendaryKills).size === 1 && legendaryKills[0] >= 300, `Umschmieden kostet überall gleich viel Kampf (${legendaryKills.join('/')} Beutezüge)`);
const oldItem = { slot: 'waffe', rarity: 'legendär', ilvl: 1000, enhance: 17, enhanceBonus: { damage: 3700, hp: 0, armor: 0 } };
D.convertEnhance(oldItem);
assert(oldItem.enhance > 1 && oldItem.enhance < 17 && oldItem.enhanceBonus.damage === 3700, `alte Verstärkung: Bonus bleibt, Stufe zählt neu (+${oldItem.enhance})`);

// ——— Prestige: Kronenasche & Vermächtnis (prestige.js) ———
const P = await import('../src/prestige.js');
assert(P.kronenascheReward(50) === 1 && P.kronenascheReward(54) === 1, `Krone zahlt 1 (50/54: ${P.kronenascheReward(50)}/${P.kronenascheReward(54)})`);
assert(P.kronenascheReward(55) === 2 && P.kronenascheReward(70) === 5, `Tiefen-Bonus: 55→2, 70→5 (${P.kronenascheReward(55)}/${P.kronenascheReward(70)})`);
const titleCosts = Object.values(P.LEGACY_TITLES).reduce((sum, def) => sum + def.levels.reduce((s, l) => s + l, 0), 0);
assert(Object.keys(P.LEGACY_TITLES).length === 6 && titleCosts === 36, `6 Titel, 36 Kronenasche Gesamtkosten (${Object.keys(P.LEGACY_TITLES).length}/${titleCosts})`);
const ps = { kronenascheEarned: 3, kronenascheAusgegeben: 1, legacy: { beutelspaehler: 2, 'zweiter-atem': 3, unbekannt: 9 } };
assert(P.kronenascheAvailable(ps) === 2, `verfügbare Kronenasche 3−1=2 (${P.kronenascheAvailable(ps)})`);
assert(P.legacyLevel(ps, 'beutelspaehler') === 2 && P.legacyLevel(ps, 'unbekannt') === 0, `legacyLevel liest bekannte Titel, unbekannte = 0`);
assert(P.legacyLevel(ps, 'zweiter-atem') === 3, `Zweiter Atem liest Stufe 3`);
const blessing3 = 0.4 * 3 ** 0.10;
assert(Math.abs(P.ashLegacyFactor(ps) - (1.1 + blessing3)) < 1e-9, `Asche-Faktor: 1 + 0,4×3^0,10 + 0,05×2 (${P.ashLegacyFactor(ps)})`);
assert(Math.abs(P.xpLegacyFactor(ps) - (1 + blessing3)) < 1e-9, `XP-Faktor ohne Aschengeist = 1 + 0,4×3^0,10 (${P.xpLegacyFactor(ps)})`);
assert(P.kronenascheBaseFactor({ kronenascheEarned: 1 }) === 0.4 && P.kronenascheBaseFactor({}) === 0, 'Segen: erste Kronenasche +40 %, ohne keine');
const pfresh = {};
assert(P.legacyLevel(pfresh, 'aschengeist') === 0 && P.kronenascheAvailable(pfresh) === 0, 'frischer Spielstand: alles bei null');

// ——— state.js: XP-Faktor folgt dem Vermächtnis ———
S.state.kronenascheEarned = 5;
S.state.legacy = { aschengeist: 2 };
assert(Math.abs(S.xpGainFactor() - (1.1 + 0.4 * 5 ** 0.10)) < 1e-9, `xpGainFactor: 1 + 0,4×5^0,10 + 0,05×2 (${S.xpGainFactor()})`);
S.state.kronenascheEarned = 0;
S.state.legacy = {};

// ——— Gedächtnis der Ausrüstung (data.js/stats.js) ———
const memItem = { memory: null };
assert(D.growMemory(memItem, 'Knochenkriecher') === null && memItem.memory.kriecher === 1, 'Gedächtnis: erster Kill zählt, überschreitet keine Schwelle');
memItem.memory.kriecher = 99;
const crossed = D.growMemory(memItem, 'Knochenkriecher');
assert(crossed && crossed.family === 'kriecher' && crossed.tier === 1, `Gedächtnis: 100. Beutezug überquert Schwelle 1 (${JSON.stringify(crossed)})`);
assert(D.growMemory(memItem, 'Knochenkriecher') === null, 'Gedächtnis: 101. Beutezug bleibt stumm');
memItem.memory.kriecher = D.MEMORY_MAX_KILLS;
assert(D.growMemory(memItem, 'Knochenkriecher') === null && memItem.memory.kriecher === D.MEMORY_MAX_KILLS, `Gedächtnis: Deckel ${D.MEMORY_MAX_KILLS} hält (${memItem.memory.kriecher})`);
assert(D.memoryTier(299) === 2 && D.memoryTier(300) === 3 && D.memoryTier(654) === 3, `Gedächtnis-Stufen: 299→2, 300→3, 654→3 geklemmt (${D.memoryTier(299)}/${D.memoryTier(300)}/${D.memoryTier(654)})`);
const cleanedMemory = D.sanitizeMemory({ schatten: 999, unsinn: 5, ritter: -3, koloss: 12.7 });
assert(cleanedMemory && cleanedMemory.schatten === 300 && cleanedMemory.koloss === 12 && !('unsinn' in cleanedMemory) && !('ritter' in cleanedMemory), `sanitizeMemory: unbekannte Familien raus, Werte geklemmt (${JSON.stringify(cleanedMemory)})`);
assert(D.sanitizeMemory(null) === null && D.sanitizeMemory([1]) === null && D.sanitizeMemory({ ritter: 0 }) === null, 'sanitizeMemory: kein/bummelndes Gedächtnis → null');
S.state.equipment.waffe = { memory: { ritter: 250 } };
S.state.equipment.brust = { memory: { ritter: 120 } };
assert(STATS.heroMemoryBonus('ritter') === 3 && STATS.heroMemoryBonus('schatten') === 0, `heroMemoryBonus summiert getragene Stücke: 2+1=3 (${STATS.heroMemoryBonus('ritter')})`);
S.state.equipment.waffe = null;
S.state.equipment.brust = null;

// ——— Der Asche-Nachhall (echo.js) ———
const E = await import('../src/echo.js');
const snap = E.buildEchoSnapshot({ cleared: 57, heroName: 'Aldric', level: 60, kills: 1234, equipment: { waffe: { base: 'Sense', memory: { schatten: 210 } } } }, { attackSpeed: 1.8 });
assert(snap.zone === 56 && snap.name === 'Aldric' && snap.level === 60 && snap.kills === 1234, `Nachhall-Snapshot: Grenzzone cleared−1, Name/Stufe/Kills (${snap.zone}/${snap.level}/${snap.kills})`);
assert(snap.weaponBase === 'Sense' && snap.weaponMemory.schatten === 210 && snap.defeated === false, 'Nachhall-Snapshot: Klinge + Gedächtnis wandern mit, ungebrochen');
const echoFight = E.echoEnemy({ speed: 1.8 }, 49);
const boss49 = D.enemyDef(49).boss;
assert(echoFight.hp === Math.round(boss49.hp * 0.8) && echoFight.damage === Math.round(boss49.damage * 0.8), `Nachhall-Kampf: 80 % der Boss-Werte der Zone (${echoFight.hp} LP / ${echoFight.damage} Schaden)`);
assert(echoFight.attackIntervalMs === 1100, `Nachhall-Tempo geklemmt: 1,8/s → 1500/1,8=833 → 1100 ms (${echoFight.attackIntervalMs})`);
assert(E.echoEnemy({ speed: 0.8 }, 49).attackIntervalMs === 1875, `langsames Ich bleibt unklemmt: 1500/0,8=1875 ms (${E.echoEnemy({ speed: 0.8 }, 49).attackIntervalMs})`);
assert(E.echoManifests({ echo: { zone: 49, defeated: false }, zone: 49, zoneKills: 8, cleared: 48 }) === true, 'Nachhall manifestiert ab dem 8. Sieg in seiner Zone');
assert(E.echoManifests({ echo: { zone: 49, defeated: false }, zone: 49, zoneKills: 7, cleared: 48 }) === false, 'vor der Schwelle manifestiert er nicht');
assert(E.echoManifests({ echo: { zone: 49, defeated: false }, zone: 48, zoneKills: 8, cleared: 48 }) === false, 'nur in seiner eigenen Zone');
assert(E.echoManifests({ echo: { zone: 49, defeated: true }, zone: 49, zoneKills: 8, cleared: 48 }) === false, 'gebrochen ist gebrochen');
assert(E.echoManifests({ echo: { zone: 49, defeated: false }, zone: 49, zoneKills: 30, cleared: 48 }) === false, 'Boss-Wand hat Vorrang bei 30 Siegen');
assert(E.echoManifests({ echo: { zone: 49, defeated: false }, zone: 49, zoneKills: 30, cleared: 50 }) === true, 'in freigegebener Zone manifestiert er auch spät (Offline-Ausweichfall)');
const hardEcho = E.sanitizeEcho({ zone: -5, level: 0, kills: -1, speed: 99, name: '   ', weaponBase: 5, weaponMemory: { unsinn: 3 } });
assert(hardEcho.zone === 0 && hardEcho.level === 1 && hardEcho.kills === 0 && hardEcho.speed === 1 && hardEcho.name === 'Held' && hardEcho.weaponBase === null && hardEcho.weaponMemory === null, `sanitizeEcho härtet kaputte Snapshots (${JSON.stringify(hardEcho)})`);
assert(E.sanitizeEcho(null) === null && E.sanitizeEcho('x') === null, 'sanitizeEcho: kein Snapshot → null');

// ——— Nachhallrelikt (items.js) ———
const IT = await import('../src/items.js');
const relict = IT.buildEchoRelic({ zone: 49, weaponBase: 'Sense', weaponMemory: { schatten: 250, ritter: 90 } });
assert(relict.slot === 'waffe' && relict.rarity === 'legendär' && relict.base === 'Sense', `Nachhallrelikt: Legendäre Waffe auf alter Basis (${relict.rarity}/${relict.base})`);
assert(relict.name === `Nachhallrelikt: Sense ${D.rarityOf('legendär').suffix}`, `Nachhallrelikt-Name mit Präfix (${relict.name})`);
assert(relict.memory && relict.memory.schatten === 250 && relict.memory.ritter === 90, 'Nachhallrelikt trägt das Gedächtnis des alten Ichs');
assert(relict.lifeleech > 0 || relict.lifeleechFlat > 0, 'Nachhallrelikt mit gesicherter Lifeleech');
assert(relict.mastery && typeof relict.mastery.stat === 'string', 'Nachhallrelikt mit einer Meisterschaft');
assert(relict.ilvl === D.zoneDef(49).ilvl, `Nachhallrelikt auf Zonen-ilvl (${relict.ilvl})`);
assert(IT.itemNameOf(relict).startsWith('Nachhallrelikt: '), `itemNameOf erkennt das Präfix (${IT.itemNameOf(relict)})`);

// ——— Offline: Abschluss wird immer persistiert (offline.js) ———
// Randfall: Die Offline-Zeit reicht für keinen kompletten Kampf (0 Kills,
// kein Tod) — trotzdem müssen inField=false und der neue lastSeen stehen,
// sonst zöge ein erneuter Start dieselbe Zeitspanne erneut zur Simulation.
const BUS = await import('../src/bus.js');
const backing = new Map();
const mainSaveWrites = [];
globalThis.localStorage = {
  getItem: (k) => (backing.has(k) ? backing.get(k) : null),
  setItem: (k, v) => {
    backing.set(k, String(v));
    if (k === S.SAVE_KEY) mainSaveWrites.push(JSON.parse(String(v)));
  },
  removeItem: (k) => backing.delete(k),
};
globalThis.document = { getElementById: () => null };
globalThis.window = {};
BUS.provide('heroHp', { get: () => st.hp, set: (v) => { st.hp = v; } });
BUS.provide('gainXp', (xp) => { st.xp += xp; });
BUS.provide('takeDeathToll', () => 0);
const OFF = await import('../src/offline.js');
assert(OFF.offlineDurationMs(100000, 70000, 8 * 60 * 60 * 1000) === 30000, 'Offline-Dauer: gültige Zeitdifferenz wird unverändert übernommen');
assert(OFF.offlineDurationMs(100000, 200000, 8 * 60 * 60 * 1000) === 0, 'Offline-Dauer: rückwärts gestellte Uhr erzeugt keinen Fortschritt');
assert(OFF.offlineDurationMs(100000, 0, 8 * 60 * 60 * 1000) === 0, 'Offline-Dauer: fehlender Zeitstempel erzeugt keine Gutschrift');
assert(OFF.offlineDurationMs(40 * 60 * 60 * 1000, 0.5 * 60 * 60 * 1000, 8 * 60 * 60 * 1000) === 8 * 60 * 60 * 1000, 'Offline-Dauer: großer Uhrsprung bleibt auf dem Offline-Cap begrenzt');
S.settings.offlineProgress = true;
st.inField = true;
st.zone = 40; // tiefe Zone gegen Schaden 1: Der nächste Kampf dauert Jahrzehnte
st.zoneKills = 0;
st.damage = 1;
st.maxHp = 1e15; // überlebt die 31 s
st.hp = 1e15;
st.lastSeen = Date.now() - (D.OFFLINE_MIN_GAP_MS + 1000); // 31 s offline — zu kurz für den Kill
mainSaveWrites.length = 0;
OFF.applyOfflineProgress();
const persisted = backing.has(S.SAVE_KEY) ? JSON.parse(backing.get(S.SAVE_KEY)) : null;
assert(persisted?.inField === false, `Offline-Abschluss ohne Kill wird gespeichert (inField=${persisted?.inField})`);
assert(persisted?.lastSeen > Date.now() - 60000, 'lastSeen beim Abschluss aktualisiert (keine Doppel-Simulation)');
assert(mainSaveWrites.length === 2 && mainSaveWrites[0].inField === false && mainSaveWrites[0].kills === st.kills, 'Offline-Checkpoint wird vor der Simulation geschrieben');
assert(OFF.consumeOfflineSummary() === null, 'ohne Kill/Tod gibt es keine Zusammenfassung');

// Gegenprobe: killbarer Fall speichert und zeigt die Zusammenfassung.
const killsBefore = st.kills;
st.zone = 0;
st.zoneKills = 0;
st.damage = 1000000;
st.maxHp = 100000;
st.hp = 100000;
st.inField = true;
st.lastSeen = Date.now() - (D.OFFLINE_MIN_GAP_MS + 60000);
backing.clear();
mainSaveWrites.length = 0;
OFF.applyOfflineProgress();
const rich = backing.has(S.SAVE_KEY) ? JSON.parse(backing.get(S.SAVE_KEY)) : null;
assert(rich?.inField === false && (rich?.kills ?? 0) > killsBefore, `killbarer Fall: gespeichert mit Kills (${(rich?.kills ?? 0) - killsBefore} offline)`);
assert(mainSaveWrites.length === 2 && mainSaveWrites[0].kills === killsBefore && mainSaveWrites[1].kills > killsBefore, 'Crash-Checkpoint verhindert erneute Gutschrift derselben Offline-Zeit');
assert(typeof OFF.consumeOfflineSummary() === 'string', 'killbarer Fall: Zusammenfassung steht bereit');
st.inField = false;
st.damage = 2;

// ——— Offline-Tode: Rast, Rückzug, ein Zoll, ein gezählter Tod ———
let tolls = 0;
BUS.provide('takeDeathToll', () => { tolls += 1; return 7; });
const offlineRun = (over, hours = 8) => {
  Object.assign(st, { kills: 0, deaths: 0, zoneKills: 0, level: 1, xp: 0, inventory: [], overflow: [], echo: null, comeback: null, recovering: false, ...over });
  for (const slot of D.GEAR_SLOTS) st.equipment[slot.key] = null;
  st.hp = over.hp ?? STATS.heroMaxHp();
  st.inField = !st.recovering;
  st.lastSeen = Date.now() - hours * 3600000;
  tolls = 0;
  OFF.applyOfflineProgress();
  return OFF.consumeOfflineSummary();
};
let story = offlineRun({ zone: 12, cleared: 13, damage: 40, maxHp: 400 });
assert(st.zone < 12 && st.kills > 100, `zu hartes Gebiet: Rückzug und weiterkämpfen (Gebiet ${st.zone + 1}, ${st.kills} Siege)`);
assert(tolls === 1 && st.deaths === 1, `viele Offline-Tode: ein Zoll, ein gezählter Tod (${tolls}/${st.deaths})`);
assert(story.includes('gefallen') && story.includes('zurückgezogen'), 'Zusammenfassung nennt Tode und Rückzug');
// Zoll größer als die Beute: Gemeldet wird die erbeutete Asche, nie „+-“.
BUS.provide('takeDeathToll', () => { tolls += 1; st.ash -= 1e6; return 1e6; });
st.ash = 2e6;
story = offlineRun({ zone: 12, cleared: 13, damage: 40, maxHp: 400 });
assert(!story.includes('+-') && story.includes('1M'), `Zoll über der Beute: kein negativer Ertrag (${story.slice(0, 90)})`);
BUS.provide('takeDeathToll', () => { tolls += 1; return 7; });
offlineRun({ zone: 0, cleared: 0, damage: 2, maxHp: 35 });
assert(st.zone === 0 && st.kills > 30, `frischer Held: kein Stillstand am ersten Boss (${st.kills} Siege)`);
assert(st.hp > 0 && st.hp <= STATS.heroMaxHp(), 'Lebenskraft nach Offline-Toden im gültigen Bereich');
offlineRun({ zone: 12, cleared: 13, damage: 40, maxHp: 400 });
assert(st.comeback?.zone === 12 && st.comeback.level === 3, `Offline-Rückzug merkt die alte Stelle vor (${JSON.stringify(st.comeback)})`);
offlineRun({ zone: 3, cleared: 4, damage: 1e6, maxHp: 1e6, recovering: true, hp: 250000 });
assert(st.kills > 100 && st.recovering === false, `Schließen während der Rast zählt als im Feld (${st.kills} Siege)`);
offlineRun({ zone: 3, cleared: 4, damage: 1e6, maxHp: 1e6, recovering: true, hp: 250000 }, 20 / 3600);
assert(st.kills === 0 && st.recovering === true && st.hp > 250000, 'kurzes Schließen: Rast läuft weiter, kein Kampf');
// ——— Hintergrund: liegen gebliebene Kampfzeit ———
const backlogRun = (over, ms) => {
  Object.assign(st, { kills: 0, deaths: 0, zoneKills: 0, level: 1, xp: 0, inventory: [], overflow: [], echo: null, comeback: null, recovering: false, inField: true, backlogMs: 0, ...over });
  st.hp = STATS.heroMaxHp();
  OFF.addBacklog(ms);
  return OFF.settleBacklog();
};
assert(backlogRun({ zone: 3, cleared: 4, damage: 1e6, maxHp: 1e6 }, 20000) === null && st.backlogMs === 20000, 'kurzer Rückstand bleibt vorgemerkt');
let back = backlogRun({ zone: 3, cleared: 4, damage: 1e6, maxHp: 1e6 }, 3600000);
assert(back.kills > 1000 && st.backlogMs === 0 && st.inField === true && OFF.settleBacklog() === null, `Hintergrundzeit wird genau einmal gutgeschrieben (${back.kills} Siege)`);
back = backlogRun({ zone: 4, cleared: 4, damage: 1e6, maxHp: 1e6 }, 3600000);
assert(st.zone === 4 && st.zoneKills === D.BOSS_AFTER_KILLS && st.cleared === 4 && st.comeback === null, `Boss wartet nach der Rückkehr (Gebiet ${st.zone + 1}, ${st.zoneKills})`);
backlogRun({ zone: 12, cleared: 13, damage: 40, maxHp: 400 }, 3600000);
assert(st.zone < 12 && st.comeback?.zone === 12 && st.deaths === 1, 'Hintergrund: zu hartes Gebiet führt zum Rückzug mit Rückkehr');
OFF.addBacklog(1e12);
assert(st.backlogMs === S.offlineCapMs(), 'Rückstand bleibt auf dem Offline-Cap begrenzt');
offlineRun({ zone: 3, cleared: 4, damage: 1e6, maxHp: 1e6, backlogMs: 3600000 }, 0);
assert(st.kills > 1000 && st.backlogMs === 0, 'Schließen im Hintergrund: Rückstand zählt beim nächsten Start');
S.settings.offlineProgress = false;
assert(backlogRun({ zone: 3, cleared: 4, damage: 1e6, maxHp: 1e6 }, 3600000) === null && st.kills === 0 && st.backlogMs === 0, 'ohne Offline-Fortschritt keine Gutschrift');
S.settings.offlineProgress = true;
S.settings.autoDescend = false;
offlineRun({ zone: 3, cleared: 4, damage: 1e6, maxHp: 1e6, recovering: true, hp: 250000 });
assert(st.kills === 0, 'ohne Auto-Abstieg bleibt der Held am Schrein');
S.settings.autoDescend = true;
BUS.provide('takeDeathToll', () => 0);
st.damage = 2;

// ——— Rückzug und Rückkehr (retreat.js) ———
const RT = await import('../src/retreat.js');
Object.assign(st, { zone: 5, cleared: 5, zoneKills: 30, level: 20, comeback: null, recovering: false });
assert(RT.retreatAfterDeath('boss', 99) && st.zone === 4 && st.zoneKills === 0, 'Boss-Wand: immer ein Gebiet zurück');
assert(!RT.takeComeback() && st.zone === 4, 'vor der Frist bleibt der Held im Rückzugsgebiet');
assert(RT.retreatAfterDeath('normal', 3) && st.zone === 3 && st.comeback.zone === 5, 'zweiter Rückzug behält das höhere Ziel');
assert(!RT.retreatAfterDeath('normal', 10) && st.zone === 3, 'genug Siege: kein Rückzug');
st.level = 22;
assert(RT.takeComeback() && st.zone === 5 && st.zoneKills === 30 && st.comeback === null, 'zwei Stufen später wartet wieder der Boss');
Object.assign(st, { zone: 0, cleared: 0, zoneKills: 30 });
assert(RT.retreatAfterDeath('boss', 0) && st.zone === 0 && st.zoneKills === 0 && st.comeback === null, 'erstes Gebiet: Zählwerk von vorn');

// ——— Schrein heilt auch bei geschlossenem Spiel ———
st.maxHp = 1000;
const restMax = STATS.heroMaxHp();
st.hp = 0.1 * restMax;
st.lastSeen = Date.now() - 10000;
OFF.applyOfflineProgress();
assert(Math.abs(st.hp / restMax - 0.3) < 0.005, `Schrein: 10 s Rast heilen 20 % (${(st.hp / restMax * 100).toFixed(1)} %)`);
st.lastSeen = Date.now() - 3600000;
OFF.applyOfflineProgress();
assert(st.hp === restMax, 'Schrein: lange Rast heilt voll, nie darüber');

// ——— Beuteschutz: Legendäres verdrängt, Gesperrtes bleibt ———
const loot = (id, rarity, extra = {}) => D.sanitizeItem({ id, slot: 'helm', rarity, ilvl: 10, armor: 5, ...extra });
const cap = S.inventoryCap();
st.inventory = Array.from({ length: cap }, (_, i) => loot(1000 + i, i === 0 || i === 1 ? 'gewoehnlich' : 'selten', { locked: i === 0 }));
const ashBeforeRoom = st.ash;
IT.grantItem(loot(5000, 'legendär'));
assert(st.inventory.length === cap && st.inventory.some((i) => i.id === 5000) && !st.inventory.some((i) => i.id === 1001), 'volles Inventar: Legendäres verdrängt das billigste ungesperrte Stück');
assert(st.inventory.some((i) => i.id === 1000) && st.ash > ashBeforeRoom, 'gesperrtes Stück bleibt, das verdrängte zahlt Asche');
st.inventory = Array.from({ length: cap }, (_, i) => loot(2000 + i, 'legendär'));
st.overflow = [];
IT.grantItem(loot(5001, 'legendär'));
assert(st.inventory.length === cap && st.overflow.length === 1, 'nur Legendäres im Inventar: Überlauf statt Verkauf');
IT.grantItem(loot(5002, 'legendär', { ilvl: 1 }));
for (let i = 0; i < D.OVERFLOW_CAP; i += 1) IT.grantItem(loot(5100 + i, 'legendär'));
assert(st.overflow.length === D.OVERFLOW_CAP && !st.overflow.some((i) => i.id === 5002), `Überlauf endet bei ${D.OVERFLOW_CAP}, das billigste Stück weicht`);
st.overflow = [];
assert(loot(1, 'selten', { locked: 'ja' }).locked === false && loot(1, 'selten').locked === false, 'Sperre gehärtet: nur true gilt, Altbestand ist offen');
st.inventory = [];

// ——— Spielstand-Härtung: endliche Extremwerte werden spielbar geklemmt ———
const SV = await import('../src/saveio.js');
backing.set(S.SAVE_KEY, JSON.stringify({
  level: 1e308,
  ash: 1e308,
  xp: 1e308,
  maxHp: 1e308,
  damage: 1e308,
  equipment: { waffe: { slot: 'waffe', rarity: 'legendär', damage: 1e308, critDmg: 1e308 } },
}));
assert(SV.loadSave(), 'extreme aber endliche Spielstandwerte lassen sich kontrolliert laden');
assert(st.level === 100000 && st.xp < D.xpNeeded(st.level), `Level und Rest-EP bleiben begrenzt (${st.level}/${st.xp})`);
assert(st.ash === 1e15 && st.damage === 1e15 && st.maxHp === 1e15, 'Kernwerte werden auf die Spielwert-Obergrenze geklemmt');
assert(st.equipment.waffe.damage === 1e15 && st.equipment.waffe.critDmg === 1e15, 'Itemwerte werden auf die Spielwert-Obergrenze geklemmt');

// Umstellung v10: Verteiltes bleibt, einmal umverteilen ist frei — nur für Altbestand.
for (const [version, free] of [[9, true], [S.SAVE_VERSION, false]]) {
  backing.set(S.SAVE_KEY, JSON.stringify({ saveVersion: version, level: 50, ash: 0, xp: 0, equipment: {}, damage: 42, maxHp: 235, armorBase: 10, critBonus: 8 }));
  SV.loadSave();
  assert(st.damage === 42 && st.critBonus === 8 && st.freeRespecs.stats === free && st.freeRespecs.skills === free && (T.respecCost() === 0) === free, `Spielstand v${version}: kostenlose Neuverteilung ${free ? 'gutgeschrieben' : 'nur einmal'}`);
}
assert(STATS.heroDamage() === Math.round(42 * 1.2) && STATS.heroMaxHp() === Math.round(235 * 1.2) && STATS.heroArmor() === 11 && STATS.heroCritChance() === 9, 'Statpunkte wirken flach und anteilig');
assert(D.armorReduction(1e12, 1) === 0.75 && D.armorReduction(40, 1) === 0.5, 'Rüstung: schwindende Zuwächse bis 75 %');

// Späte Tiefen: Elite-/Boss-Multiplikatoren und neue Gegenstände dürfen die
// gemeinsame Werteobergrenze auch vor einem Save/Load nicht überschreiten.
const finalDepthEnemies = D.enemyDef(D.MAX_ZONE);
const finalDepthValues = Object.values(finalDepthEnemies).flatMap((enemy) => ['hp', 'damage', 'ash', 'xp'].map((key) => enemy[key]));
assert(finalDepthValues.every((value) => Number.isFinite(value) && value <= 1e15 && Number.isSafeInteger(Math.round(value))), 'Zone 9999: Gegnerwerte bleiben endlich, gedeckelt und präzise');
const maxTierArmorSlot = D.GEAR_SLOTS.find((slot) => slot.key === 'brust');
const maxTierArmor = maxTierArmorSlot.bases.find((base) => base.tier === 5);
const lateRelicRoll = D.rollItemValues(maxTierArmorSlot, D.rarityOf('legendär'), D.zoneDef(D.MAX_ZONE).ilvl, maxTierArmor);
assert(Object.values(lateRelicRoll).every((value) => Number.isFinite(value) && value <= 1e15 && Number.isSafeInteger(Math.round(value))), 'Zone 9999: Legendärwerte überschreiten weder Zahlen- noch Save-Grenze');

// ——— Anzeige und „Bestes anlegen" ———
assert(D.formatNum(999999) === '1M' && D.formatNum(999499) === '999k', `Einheitenwechsel beim Runden (${D.formatNum(999999)})`);
const gear = (id, slot, values) => ({ id, slot, base: D.gearSlotOf(slot).bases[0].name, name: 'x', rarity: 'selten', ilvl: 10, enhance: 0, mastery: null, damage: 0, hp: 0, armor: 0, critChance: 0, critDmg: 0, damagePct: 0, hpPct: 0, armorPct: 0, lifeleech: 0, lifeleechFlat: 0, ...values });
Object.assign(st, { level: 20, damage: 10, maxHp: 200, armorBase: 0, critBonus: 0, skills: ['start'], zone: 5, cleared: 6, overflow: [] });
for (const key of Object.keys(st.equipment)) st.equipment[key] = null;
globalThis.window.addEventListener ??= () => {};
IT.initItems({ clampHp() {}, save() {}, render() {} });
st.equipment.waffe = gear(1, 'waffe', { damage: 100 });
st.equipment['hand-links'] = gear(2, 'hand-links', { hp: 50 });
st.inventory = [gear(3, 'waffe', { damage: 96, damagePct: 40 }), gear(4, 'hand-rechts', { hp: 400 }), gear(5, 'hand-links', { hp: 300 }), gear(6, 'brust', { hp: 80 }), gear(8, 'waffe', { damage: 5 })];
IT.equipBest();
const wornIds = Object.values(st.equipment).filter(Boolean).map((item) => item.id).sort().join();
assert(wornIds === '3,4,5,6', `„Bestes anlegen" wählt nach Kampfkraft (${wornIds})`);
assert(st.inventory.map((item) => item.id).sort().join() === '1,2,8', 'Abgelegtes und Übriges liegt genau einmal im Inventar');
st.inventory.push({ ...st.equipment.waffe, id: 7 });
IT.equipBest();
assert(st.equipment.waffe.id === 3, 'Gleichstand: das Getragene bleibt');

console.log(failed ? `\n${failed} Check(s) fehlgeschlagen.` : '\nAlle Smoke-Checks bestanden.');
process.exit(failed ? 1 : 0);
