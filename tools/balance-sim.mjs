// Balance-Simulator für Ashen Crown.
//
// Spielt das Spiel mit den echten Formeln durch und misst pro Zone:
// Kill-Zeit, Tode, Überfarm-Aufwand. Sämtliche Spielkonstanten und die
// komplette Loot-Arithmetik (Seltenheitswürfe, Basen & Tiers, Affixe,
// Lifeleech, Meisterschaft, Werkstatt-Kosten) kommen direkt aus der echten
// src/data.js — der Sim kann neben der Balance nicht mehr altern. Moduliert
// wird nur die Spieler-Politik (Skill-Verteilung, Werkstatt-Käufe,
// Rast-Verhalten) und — im Preset-Modus — die Wachstumskurven selbst.
//
//   node tools/balance-sim.mjs            → Preset-Kandidaten durchrechnen
//   node tools/balance-sim.mjs --verify   → gegen die echte src/data.js spielen
//   node tools/balance-sim.mjs --depths   → Tiefen (Zone 51+) mitprüfen
//   node tools/balance-sim.mjs --verify --depths --gate → Tiefen als CI-Gate
//   node tools/balance-sim.mjs --sweep    → Kurvensuche über hp/dmg-Wachstum
//   node tools/balance-sim.mjs --prestige → Run 2 der Prestige-Balance messen
//     (gepaart über 120 Seeds, ~20 s; --seeds N ändert die Anzahl,
//      --gate prüft das Sättigungs-Szenario — gefülltes Vermächtnis —
//      gegen den Zielkorridor 60–75 %, Entscheidung 2026-10-16)
//   node tools/balance-sim.mjs --verify --builds → vier erreichbare Runen-Builds vergleichen
//   node tools/balance-sim.mjs --targets  → Zielwerte der Gesamtbalance mit
//     geübtem und gelegentlichem Spieler messen (100 Seeds; --seeds N, --gate als Prüfung)
//
// Determinismus: Math.random wird auf den Seeded-RNG (mulberry32) umgebogen,
// damit auch die echten data.js-Würfe (Loot, Lifeleech-Chance) Runs mit
// gleichem Seed vergleichbar machen (--seed N, Default 1234).

const D = await import('../src/data.js');

// Prestige-Konstanten (Kronenasche-Fundament, Titel-Satz) ebenfalls echt —
// Tuning in src/prestige.js schlägt damit automatisch im Sim durch.
const P = await import('../src/prestige.js');

// Der Simulator baut Runen aus dem echten Graphen auf. Dadurch bleiben
// erreichbare Knoten, Effekte, Pfadbindung und die Punktobergrenze an die
// Spieldaten gekoppelt statt durch eine Level-Bonuskurve ersetzt zu werden.
const SKILL_NODES = D.SKILL_NODES;
const SKILL_EDGES = D.SKILL_EDGES;
const SKILL_BY_ID = D.SKILL_NODES_BY_ID;
const SKILL_BRANCHES = [...new Set(SKILL_NODES.map((node) => node.branch))]
  .filter((branch) => branch !== 'start' && branch !== 'bruecke');
const skillBranchSizes = SKILL_BRANCHES
  .map((branch) => SKILL_NODES.filter((node) => node.branch === branch).length)
  .sort((a, b) => b - a);
const MAX_SKILL_POINTS = skillBranchSizes[0] + skillBranchSizes[1];
const BUILD_WEIGHTS = {
  balanced: { offense: 1.3, defense: 0.9, economy: 0.7 },
  damage: { offense: 1.5, defense: 0.45, economy: 0.45 },
  // Defensive and economic profiles still reserve enough weight for damage:
  // late-depth enemies cannot be cleared by survivability or income alone.
  survival: { offense: 1.2, defense: 1.05, economy: 0.2 },
  economy: { offense: 1.5, defense: 0.45, economy: 0.65 },
};

// ——— Welten ———

// WICHTIG: Gegner-Schaden bleibt wie in src/data.js Float (sig3) und wird
// erst beim Zuschlagen gerundet — hier nie vorzeitig Math.round().
const round3 = (v) => Number(v.toPrecision(3));

function worldFromParams(p, depthZones = 0) {
  const zones = [];
  const enemies = [];
  let normal = { ...p.baseNormal };
  for (let n = 0; n < D.MAIN_ZONE_COUNT; n += 1) {
    if (n > 0) {
      normal = {
        hp: round3(normal.hp * p.growth.hp),
        damage: Math.max(1, round3(normal.damage * p.growth.damage)),
        ash: round3(normal.ash * p.growth.ash),
        xp: round3(normal.xp * p.growth.xp),
      };
      // Kontinent-Bump — spiegelt CONTINENT_BUMP in src/data.js (1.12/1.08).
      if (n % 10 === 0) {
        normal = {
          hp: round3(normal.hp * 1.12),
          damage: Math.max(1, round3(normal.damage * 1.08)),
          ash: normal.ash,
          xp: normal.xp,
        };
      }
    }
    // Startzonen-Fundament — spiegelt src/data.js (+12 LP, schwindet bis Zone 10).
    const zoneNormal = n < (p.earlyHpBonusZones ?? 10)
      ? { ...normal, hp: round3(normal.hp + (p.earlyHpBonus ?? 12) * (1 - n / (p.earlyHpBonusZones ?? 10))) }
      : normal;
    const ilvl = Math.max(1, Math.round(p.ilvlBase * p.ilvlGrowth ** n * (n > 0 && n % 10 === 0 ? 1.15 : 1)));
    zones.push({ name: `Zone ${n + 1}`, ilvl });
    enemies.push({
      normal: zoneNormal,
      elite: {
        name: `Elite ${n + 1}`,
        hp: zoneNormal.hp * p.elite.hpMult,
        damage: Math.max(1, round3(zoneNormal.damage * p.elite.dmgMult)),
        ash: Math.round(zoneNormal.ash * p.elite.ashMult),
        xp: Math.round(zoneNormal.xp * p.elite.xpMult),
      },
      boss: {
        name: `Boss ${n + 1}`,
        hp: zoneNormal.hp * p.boss.hpMult,
        damage: Math.max(1, round3(zoneNormal.damage * p.boss.dmgMult)),
        ash: zoneNormal.ash * p.boss.ashMult,
        xp: zoneNormal.xp * p.boss.xpMult,
        boss: true,
      },
    });
  }
  const last = enemies[D.MAIN_ZONE_COUNT - 1];
  const depthGrowth = p.depth ?? p.growth;
  let prevNormal = last.normal;
  for (let d = 1; d <= depthZones; d += 1) {
    const nextNormal = {
      hp: round3(prevNormal.hp * depthGrowth.hp),
      damage: Math.max(1, round3(prevNormal.damage * depthGrowth.damage)),
      ash: round3(prevNormal.ash * depthGrowth.ash),
      xp: round3(prevNormal.xp * depthGrowth.xp),
    };
    prevNormal = nextNormal;
    const ilvl = Math.max(1, Math.round(zones[D.MAIN_ZONE_COUNT - 1].ilvl * p.ilvlGrowth ** d));
    zones.push({ name: `Tiefe ${d}`, ilvl });
    enemies.push({
      normal: nextNormal,
      elite: { name: `Tiefen-Elite ${d}`, hp: nextNormal.hp * p.elite.hpMult, damage: Math.max(1, round3(nextNormal.damage * p.elite.dmgMult)), ash: Math.round(nextNormal.ash * p.elite.ashMult), xp: Math.round(nextNormal.xp * p.elite.xpMult) },
      boss: { name: `Tiefen-Boss ${d}`, hp: nextNormal.hp * p.boss.hpMult, damage: Math.max(1, round3(nextNormal.damage * p.boss.dmgMult)), ash: nextNormal.ash * p.boss.ashMult, xp: nextNormal.xp * p.boss.xpMult, boss: true },
    });
  }
  return { zones, enemies };
}

// Echte Welt: Zonen, Gegner — und auf Wunsch die Tiefen (Zone 51+) über
// zoneDef/enemyDef, damit --verify --depths wirklich die Tiefen spielt.
function worldFromRealData(depthZones = 0) {
  const zones = [...D.ZONES];
  const enemies = [...D.ZONE_ENEMIES];
  for (let i = D.MAIN_ZONE_COUNT; i < D.MAIN_ZONE_COUNT + depthZones; i += 1) {
    zones.push(D.zoneDef(i));
    enemies.push(D.enemyDef(i));
  }
  return { zones, enemies };
}

// Deterministischer Zufall (mulberry32): Runs mit gleichem Seed sind
// vergleichbar — ohne Seedentscheidung war jede Abstimmung Glückssache.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SEED = (() => {
  const flag = process.argv.indexOf('--seed');
  return flag > -1 ? Number(process.argv[flag + 1]) || 1234 : 1234;
})();

let rng = mulberry32(SEED);

function seedRandom(seed = SEED) {
  rng = mulberry32(seed);
  Math.random = rng; // data.js würfelt über Math.random — umlenken, nicht kopieren
}

// ——— Loot: unverfälscht aus der echten data.js ———

const SLOT_DEFS = Object.fromEntries(D.GEAR_SLOTS.map((slot) => [slot.key, slot]));
const SLOT_KEYS = Object.keys(SLOT_DEFS);

// Baut ein Item exakt wie items.js generateItem: Basis per ilvl würfeln,
// Seltenheit würfeln, Meisterschaft nur auf Legendär, Werte via
// rollItemValues (Affix-Pools, Tier-Multiplikatoren, Basis-Prägungen).
function makeItem(slotKey, ilvl, zoneIndex) {
  const slot = SLOT_DEFS[slotKey];
  const rarity = D.rollRarity();
  const baseItem = D.pickBase(slot, ilvl);
  return {
    id: 0,
    slot: slotKey,
    base: baseItem.name,
    name: `${baseItem.name} ${rarity.suffix}`,
    rarity: rarity.key,
    ilvl,
    enhance: 0,
    mastery: rarity.key === 'legendär' ? D.rollMastery(slot.stat) : null,
    ...D.rollItemValues(slot, rarity, ilvl, baseItem, zoneIndex),
  };
}

// ——— Spieler-Politik ———

// Statpunkte werden im Sim weiter 1 Schaden : 1 Lebenskraft verteilt. Runen
// dagegen werden ausschließlich aus erreichbaren Knoten des echten Graphen
// gewählt; die vier Profile gewichten dieselben echten Effekte unterschiedlich.

function simulate(world, { depthTarget = 0, kronenascheEarned = 0, legacy = {}, build = 'balanced', seed = SEED, policy = 'classic' } = {}) {
  const smart = policy === 'smart';
  const casual = policy === 'casual';
  if (!BUILD_WEIGHTS[build]) throw new Error(`Unbekanntes Build-Profil: ${build}`);
  seedRandom(seed); // jeder Run deterministisch, Runs vergleichbar
  const totalZones = world.zones.length;
  // Prestige-Vermächtnis (Run 2+): „Zweiter Atem" stärkt den Helden-Grundwert
  // (vor Gear und Prozenten — genau wie legacyBaseMult in src/stats.js),
  // „Alter Pfad" erwacht mit freien Statpunkten (Sim: 1:1 Schaden/Leben wie
  // pro Stufe), „Der Vorbereitete" mit Start-Asche.
  const legacyLevelOf = (title) => legacy[title] ?? 0;
  const baseMult = 1 + P.LEGACY_TITLES['zweiter-atem'].perLevel * legacyLevelOf('zweiter-atem');
  const startPts = 2 * legacyLevelOf('alter-pfad');
  const hero = {
    level: 1, xp: 0, maxHpBase: 35 * baseMult, damageBase: 2 * baseMult, armorBase: 0,
    hp: 35 * baseMult, ash: 25 * legacyLevelOf('der-vorbereitete'),
    gear: Object.fromEntries(SLOT_KEYS.map((k) => [k, null])),
  };
  const addHeroAsh = (amount) => {
    const gain = Number.isFinite(amount) ? Math.max(0, amount) : amount === Infinity ? 1e15 : 0;
    hero.ash = Math.min(1e15, Math.max(0, hero.ash) + gain);
  };

  const statPts = { damage: startPts / 2, hp: startPts / 2, armor: 0, crit: 0 };
  const skillIds = ['start'];
  let freeSkillPoints = 0;
  let skillPointsEarned = 0;

  const gearStats = () => {
    const acc = { damage: 0, hp: 0, armor: 0, critChance: 0, critDmg: 0, damagePct: 0, hpPct: 0, armorPct: 0, lifeleech: 0, lifeleechFlat: 0 };
    for (const key of SLOT_KEYS) {
      const item = hero.gear[key];
      if (!item) continue;
      acc.damage += item.damage;
      acc.hp += item.hp;
      acc.armor += item.armor;
      acc.critChance += item.critChance;
      acc.critDmg += item.critDmg;
      acc.damagePct += item.damagePct;
      acc.hpPct += item.hpPct;
      acc.armorPct += item.armorPct;
      acc.lifeleech += item.lifeleech;
      acc.lifeleechFlat += item.lifeleechFlat;
      if (item.enhanceBonus) {
        acc.damage += item.enhanceBonus.damage ?? 0;
        acc.hp += item.enhanceBonus.hp ?? 0;
        acc.armor += item.enhanceBonus.armor ?? 0;
      }
    }
    return acc;
  };

  // Meisterschaften fließen wie in src/stats.js in dieselben Boni-Pfade.
  const masteryOf = () => {
    const m = {};
    for (const key of SLOT_KEYS) {
      const item = hero.gear[key];
      if (item?.mastery) m[item.mastery.stat] = (m[item.mastery.stat] ?? 0) + item.mastery.value;
    }
    return m;
  };

  const bonuses = () => {
    const sk = Object.fromEntries(['damage', 'damagePct', 'hp', 'hpPct', 'armor', 'armorPct', 'crit', 'critDmg', 'speed', 'ash', 'xp'].map((stat) => [stat, 0]));
    for (const id of skillIds) {
      for (const effect of SKILL_BY_ID[id].effects) sk[effect.stat] = (sk[effect.stat] ?? 0) + effect.value;
    }
    const m = masteryOf();
    return {
      damageFlat: (sk.damage ?? 0) + (m.damage ?? 0),
      hpFlat: (sk.hp ?? 0) + (m.hp ?? 0),
      armorFlat: (sk.armor ?? 0) + (m.armor ?? 0),
      crit: (sk.crit ?? 0) + (m.crit ?? 0),
      critDmg: (sk.critDmg ?? 0) + (m.critDmg ?? 0),
      speed: (sk.speed ?? 0) + (m.speed ?? 0),
      ash: (sk.ash ?? 0) + (m.ash ?? 0),
      xp: (sk.xp ?? 0) + (m.xp ?? 0),
      damagePct: (sk.damagePct ?? 0) + (m.damagePct ?? 0),
      hpPct: (sk.hpPct ?? 0) + (m.hpPct ?? 0),
      armorPct: (sk.armorPct ?? 0) + (m.armorPct ?? 0),
    };
  };

  // Kronenasche-Fundament + Vermächtnis-Titel — spiegeln die Faktoren aus
  // src/state.js (ashGainFactor/xpLegacyFactor ohne den Ruhm-Laden, den der
  // Sim für keinen Lauf modelt und der beide Läufe gleich stärkt).
  const ashFactor = () => 1 + P.kronenascheBaseFactor({ kronenascheEarned })
    + P.LEGACY_TITLES.beutelspaehler.perLevel * legacyLevelOf('beutelspaehler');
  const xpFactor = () => 1 + P.kronenascheBaseFactor({ kronenascheEarned })
    + P.LEGACY_TITLES.aschengeist.perLevel * legacyLevelOf('aschengeist');

  const craftIlvl = () => world.zones[Math.min(cleared, D.MAIN_ZONE_COUNT - 1)].ilvl;

  let cleared = 0;
  let zone = 0;
  let zoneKills = 0;
  let kills = 0;
  // Ertrag aus Kämpfen (ohne Verkäufe) — Vergleichsbasis für den Offline-Ertrag.
  const earned = { ash: 0, xp: 0 };
  let deaths = 0;
  let maxTracked = 0;
  let enhanceSpent = 0;
  const safedrops = new Set();

  const heroDamage = () => {
    const s = gearStats();
    const b = bonuses();
    return Math.round((hero.damageBase + s.damage + statPts.damage + b.damageFlat) * (1 + (b.damagePct + s.damagePct) / 100) * D.pointFactor('damage', statPts.damage + b.damageFlat));
  };
  const heroMaxHp = () => {
    const s = gearStats();
    const b = bonuses();
    return Math.round((hero.maxHpBase + s.hp + statPts.hp * D.STAT_POINT.hp + b.hpFlat) * (1 + (b.hpPct + s.hpPct) / 100) * D.pointFactor('hp', statPts.hp + b.hpFlat / D.STAT_POINT.hp));
  };
  const heroArmor = () => {
    const s = gearStats();
    const b = bonuses();
    return Math.round((hero.armorBase + s.armor + statPts.armor + b.armorFlat) * (1 + (b.armorPct + s.armorPct) / 100) * D.pointFactor('armor', statPts.armor + b.armorFlat));
  };
  const critChanceRaw = () => D.BASE_CRIT_CHANCE + statPts.crit * D.STAT_POINT.crit + gearStats().critChance + bonuses().crit;
  const critChance = () => Math.min(D.CRIT_CHANCE_CAP, critChanceRaw());
  const attackSpeed = () => D.BASE_ATTACK_SPEED + bonuses().speed / 100;
  const critMultiplier = () => D.CRIT_MULTIPLIER + (bonuses().critDmg + gearStats().critDmg) / 100;
  const avgHit = () => {
    return heroDamage() * (1 + (critChance() / 100) * (critMultiplier() - 1));
  };
  const heroLeech = () => {
    const s = gearStats();
    return { pct: s.lifeleech, flat: s.lifeleechFlat };
  };

  // Kampfkraft wie loadoutPower in src/items.js: erwarteter Schaden mal
  // Haltbarkeit im aktuellen Gebiet. Nach ihr entscheidet der kluge Spieler
  // über Beute, Werkstatt und Statpunkte.
  const power = () => {
    const foe = world.enemies[Math.min(zone, world.enemies.length - 1)].normal;
    const prof = D.profileOf(zone, 'normal');
    const armor = heroArmor();
    const taken = Math.max(1, foe.damage * prof.damage * (1 - D.armorReduction(armor, foe.damage * prof.damage)));
    const hit = avgHit();
    const leech = heroLeech();
    const healed = ((leech.flat + hit * leech.pct / 100) * attackSpeed()) / (taken / prof.interval);
    return hit * attackSpeed() * (heroMaxHp() / taken) * (1 + Math.min(1, healed));
  };

  // Relativer Zuwachs durch Statpunkte einer Sorte; zehn auf einmal, damit die
  // Rundung kleiner Werte den Vergleich nicht verzerrt.
  const pointGain = (stat, measure, points = 10) => {
    const before = measure();
    statPts[stat] += points;
    const gain = measure() / before - 1;
    statPts[stat] -= points;
    return (gain / points) * 100;
  };
  const spendPoints = (count) => {
    for (let spent = 0; spent < count; spent += 1) {
      const best = Object.keys(statPts)
        .filter((stat) => stat !== 'crit' || critChanceRaw() < D.CRIT_CHANCE_CAP)
        .map((stat) => ({ stat, gain: pointGain(stat, power) }))
        .sort((a, b) => b.gain - a.gain)[0];
      statPts[best.stat] += 1;
    }
  };

  const skillBranchesActive = () => new Set(skillIds
    .map((id) => SKILL_BY_ID[id].branch)
    .filter((branch) => SKILL_BRANCHES.includes(branch)));
  const skillScore = (node) => {
    const weights = BUILD_WEIGHTS[build];
    let score = 0;
    for (const { stat, value } of node.effects) {
      let impact = value;
      if (stat === 'damage') impact = (value / Math.max(1, heroDamage())) * 100;
      else if (stat === 'hp') impact = (value / Math.max(1, heroMaxHp())) * 100;
      else if (stat === 'armor') impact = (value / Math.max(12, heroArmor() + 12)) * 100;
      else if (stat === 'crit') impact = value * Math.max(0, critMultiplier() - 1);
      else if (stat === 'critDmg') impact = value * critChance() / 100;

      const category = ['damage', 'damagePct', 'speed', 'crit', 'critDmg'].includes(stat)
        ? 'offense'
        : ['hp', 'hpPct', 'armor', 'armorPct'].includes(stat) ? 'defense' : 'economy';
      score += impact * weights[category];
    }
    return score;
  };
  const allocateSkillPoints = () => {
    while (freeSkillPoints > 0 && skillIds.length - 1 < MAX_SKILL_POINTS) {
      const activeBranches = skillBranchesActive();
      const candidates = SKILL_NODES.filter((node) => {
        if (skillIds.includes(node.id)) return false;
        if (SKILL_BRANCHES.includes(node.branch) && activeBranches.size >= 2 && !activeBranches.has(node.branch)) return false;
        return SKILL_EDGES.some(([a, b]) => (a === node.id && skillIds.includes(b)) || (b === node.id && skillIds.includes(a)));
      });
      if (!candidates.length) break;
      const ranked = candidates.map((node, order) => ({ node, order, score: skillScore(node) }))
        .sort((a, b) => b.score - a.score || a.order - b.order);
      skillIds.push(ranked[0].node.id);
      freeSkillPoints -= 1;
    }
  };

  const gainXp = (raw) => {
    const amount = Math.round(raw * (1 + bonuses().xp / 100) * xpFactor());
    earned.xp += amount;
    hero.xp += amount;
    let levelsGained = 0;
    let guard = 0;
    while (hero.xp >= D.xpNeeded(hero.level) && guard < 100000) {
      hero.xp -= D.xpNeeded(hero.level);
      hero.level += 1;
      levelsGained += 1;
      guard += 1;
      if (hero.level >= D.SKILL_TREE_UNLOCK_LEVEL
        && (hero.level - D.SKILL_TREE_UNLOCK_LEVEL) % 2 === 0
        && skillIds.length - 1 + freeSkillPoints < MAX_SKILL_POINTS) {
        freeSkillPoints += 1;
        skillPointsEarned += 1;
        allocateSkillPoints();
      }
    }
    if (guard >= 100000 && hero.xp >= D.xpNeeded(hero.level)) {
      throw new Error(`Level-Aufstiegslimit erreicht bei Level ${hero.level}; XP wurden nicht vollständig verarbeitet.`);
    }
    if (levelsGained > 0) {
      hero.hp = heroMaxHp();
      // 2 Punkte pro Stufe: 1 Schaden, 1 Lebenskraft.
      if (smart) spendPoints(2 * levelsGained);
      else if (casual) {
        // Reihum: von allem etwas, solange Krit noch etwas bringt.
        for (let i = 0; i < 2 * levelsGained; i += 1) {
          const order = ['damage', 'hp', 'armor', 'crit'].filter((stat) => stat !== 'crit' || critChanceRaw() < D.CRIT_CHANCE_CAP);
          statPts[order.sort((a, b) => statPts[a] - statPts[b])[0]] += 1;
        }
      }
      else {
        statPts.damage += levelsGained;
        statPts.hp += levelsGained;
      }
    }
  };

  // Der denkende Spieler legt das Beste an (echte itemScore-Heuristik) und
  // verkauft den Rest sofort — Inventar-Logistik modelliert der Sim nicht.
  // Verkaufswert spiegelt src/items.js: Seltenheit × (4 + Stufe) × ilvl-Anteil.
  const sellValue = (item) => Math.round(D.rarityOf(item.rarity).mult * (4 + hero.level) * (1 + 0.25 * D.itemIlvl(item)));
  const equipSmart = (item) => {
    // Handschuhe passen an beide Hände — jeder Platz wird probiert.
    const slots = item.slot.startsWith('hand-') ? ['hand-links', 'hand-rechts'] : [item.slot];
    let best = { slot: null, value: power() * (1 + 1e-9) };
    for (const slot of slots) {
      const worn = hero.gear[slot];
      hero.gear[slot] = item;
      const value = power();
      hero.gear[slot] = worn;
      if (value > best.value) best = { slot, value };
    }
    const sold = best.slot ? hero.gear[best.slot] : item;
    if (best.slot) hero.gear[best.slot] = item;
    if (sold) addHeroAsh(sellValue(sold));
    hero.hp = Math.min(hero.hp, heroMaxHp());
  };
  const equip = (item) => {
    if (smart || casual) {
      equipSmart(item);
      return;
    }
    const current = hero.gear[item.slot];
    const headroom = Math.max(0, D.CRIT_CHANCE_CAP - (critChanceRaw() - (current?.critChance ?? 0)));
    if (!current || D.itemScore(item, headroom) > D.itemScore(current, headroom)) {
      hero.gear[item.slot] = item;
      if (current) addHeroAsh(sellValue(current));
      hero.hp = Math.min(hero.hp, heroMaxHp());
    } else {
      addHeroAsh(sellValue(item));
    }
  };

  const onDrop = (type, ilvl, guaranteed = false, zoneIndex) => {
    // „Tiefenwissen": absolute %-Punkte auf die Elite-/Boss-Fundchance
    // (spiegelt rollDrop in src/items.js; Normale profitieren nicht).
    const chance = Math.min(1, (D.DROP_CHANCES[type] ?? 0)
      + (type === 'normal' ? 0 : P.LEGACY_TITLES.tiefenwissen.perLevel * legacyLevelOf('tiefenwissen')));
    if (rng() >= (guaranteed ? 1 : chance)) return;
    const slotKey = SLOT_KEYS[Math.floor(rng() * SLOT_KEYS.length)];
    equip(makeItem(slotKey, ilvl, zoneIndex));
  };

  // Umschmieden — spiegelt craftReforge in src/crafting.js: Basis bleibt,
  // das Ilvl zieht auf die Werkstatt-Stufe (senkt nie), Werte rollen auf der
  // Sockel-Höhe neu, Legendär rollt die Meisterschaft.
  const doReforge = (slotKey) => {
    const item = hero.gear[slotKey];
    const slot = SLOT_DEFS[slotKey];
    const next = D.RARITIES[D.RARITIES.findIndex((r) => r.key === item.rarity) + 1];
    if (!next) return;
    const baseItem = D.baseOf(slot, item.base);
    const reforgeIlvl = Math.max(D.itemIlvl(item), craftIlvl());
    item.rarity = next.key;
    item.ilvl = reforgeIlvl;
    item.name = `${baseItem.name} ${next.suffix}`;
    Object.assign(item, D.rollItemValues(slot, next, reforgeIlvl, baseItem, D.zoneIndexForIlvl(reforgeIlvl)));
    if (next.key === 'legendär') item.mastery = D.rollMastery(slot.stat);
    if (item.enhance > 0) item.enhanceBonus = D.enhanceBonusFor(item, item.enhance);
  };

  const enhanceCostOf = (item) => D.enhancePrice(item.enhance, cleared);
  const reforgeCostOf = (item) => {
    const index = D.RARITIES.findIndex((r) => r.key === item.rarity);
    return index < D.RARITIES.length - 1 ? D.reforgePrice(index, cleared) : Infinity;
  };

  // Der kluge Spieler schmiedet jedes Stück und kauft, was je Asche am meisten
  // Kampfkraft bringt. Lohnt sich Sparen auf bis zu 100 Gegner, wartet er.
  const buySmart = () => {
    const income = 100 * world.enemies[zone].normal.ash * (1 + bonuses().ash / 100) * ashFactor();
    const cheapest = Math.min(...SLOT_KEYS.filter((key) => hero.gear[key]).map((key) => Math.min(enhanceCostOf(hero.gear[key]), reforgeCostOf(hero.gear[key]))));
    if (hero.ash < cheapest) return;
    for (let guard = 0; guard < 200; guard += 1) {
      const before = power();
      let best = null;
      const consider = (slotKey, kind, cost, upgraded) => {
        if (cost > hero.ash + income) return;
        const worn = hero.gear[slotKey];
        hero.gear[slotKey] = upgraded;
        const value = Math.log(power() / before) / cost;
        hero.gear[slotKey] = worn;
        if (value > 0 && (!best || value > best.value)) best = { slotKey, kind, cost, value };
      };
      for (const slotKey of SLOT_KEYS) {
        const item = hero.gear[slotKey];
        if (!item) continue;
        consider(slotKey, 'enhance', enhanceCostOf(item), { ...item, enhanceBonus: D.enhanceBonusFor(item, item.enhance + 1) });
        const next = D.RARITIES[D.RARITIES.findIndex((r) => r.key === item.rarity) + 1];
        if (!next) continue;
        // Erwartung statt Würfelwurf: Grundwerte wachsen mit Seltenheit und Ilvl.
        const ilvl = Math.max(D.itemIlvl(item), craftIlvl());
        const growth = (next.mult / D.rarityOf(item.rarity).mult)
          * (D.itemStatBase(SLOT_DEFS[slotKey], ilvl) / D.itemStatBase(SLOT_DEFS[slotKey], D.itemIlvl(item)));
        consider(slotKey, 'reforge', reforgeCostOf(item), { ...item, damage: item.damage * growth, hp: item.hp * growth, armor: item.armor * growth, lifeleechFlat: item.lifeleechFlat * growth, enhanceBonus: item.enhance > 0 ? D.enhanceBonusFor({ ...item, rarity: next.key, ilvl }, item.enhance) : null });
      }
      if (!best || best.cost > hero.ash) return;
      hero.ash -= best.cost;
      if (best.kind === 'reforge') doReforge(best.slotKey);
      else {
        const item = hero.gear[best.slotKey];
        item.enhance += 1;
        item.enhanceBonus = D.enhanceBonusFor(item, item.enhance);
        enhanceSpent += best.cost;
      }
    }
  };

  // Der Gelegenheitsspieler schaut nur alle 100 Siege in die Werkstatt und
  // nimmt dort stets das Billigste.
  const buyCasual = () => {
    if (kills % 100) return;
    for (let guard = 0; guard < 200; guard += 1) {
      const best = SLOT_KEYS.filter((key) => hero.gear[key])
        .flatMap((key) => [{ key, enhance: true, cost: enhanceCostOf(hero.gear[key]) }, { key, enhance: false, cost: reforgeCostOf(hero.gear[key]) }])
        .sort((a, b) => a.cost - b.cost)[0];
      if (!best || best.cost > hero.ash) return;
      hero.ash -= best.cost;
      if (!best.enhance) doReforge(best.key);
      else {
        const item = hero.gear[best.key];
        item.enhance += 1;
        item.enhanceBonus = D.enhanceBonusFor(item, item.enhance);
      }
    }
  };

  const buyUpgrades = () => {
    if (smart) {
      buySmart();
      return;
    }
    if (casual) {
      buyCasual();
      return;
    }
    // Asche fließt nur in die Werkstatt — der denkende Spieler schmiedet die
    // Waffe nach oben (Verstärken und Umschmieden nach Grenznutzen).
    const weapon = hero.gear.waffe;
    if (!weapon) return;
    for (let guard = 0; guard < 200; guard += 1) {
      const enhanceCost = enhanceCostOf(weapon);
      const nextEnhanceBonus = D.enhanceBonusFor(weapon, weapon.enhance + 1).damage;
      const currentEnhanceBonus = weapon.enhanceBonus?.damage ?? 0;
      const reforgeCost = reforgeCostOf(weapon);
      const options = [
        { kind: 'enh', cost: enhanceCost, value: Math.max(0, nextEnhanceBonus - currentEnhanceBonus) / Math.max(1, heroDamage()) / Math.max(1, enhanceCost) },
        { kind: 'reforge', cost: reforgeCost, value: Number.isFinite(reforgeCost) ? (0.55 * craftIlvl()) / Math.max(1, reforgeCost) : 0 },
      ].filter((o) => o.cost <= hero.ash);
      if (!options.length) return;
      options.sort((a, b) => b.value - a.value);
      const best = options[0];
      hero.ash -= best.cost;
      if (best.kind === 'enh') {
        // Spiegelt craftEnhance: Absoluter Bonus je Stufe, Werkstatt-Skala.
        weapon.enhance += 1;
        weapon.enhanceBonus = D.enhanceBonusFor(weapon, weapon.enhance);
        enhanceSpent += best.cost;
      } else {
        doReforge('waffe');
      }
    }
  };

  const fight = (type) => {
    // Der denkende Spieler geht bei zaghafter Lebenskraft kurz zum Schrein:
    // Rückweg + Rast + Rückkehr kostet ~30 s, heilt aber gratis voll.
    if (hero.hp < heroMaxHp() * 0.4) {
      totalSeconds += 30;
      hero.hp = heroMaxHp();
    }
    const base = world.enemies[Math.min(zone, world.enemies.length - 1)][type];
    const prof = D.profileOf(zone, type);
    const def = {
      ...base,
      hp: Math.max(1, Math.round(base.hp * prof.hp)),
      damage: Math.max(1, Math.round(base.damage * prof.damage)),
    };
    maxTracked = Math.max(maxTracked, def.hp, def.ash, def.xp);
    // Erwartete Treffer: HERO_MISS_CHANCE der eigenen Schläge geht daneben.
    const hits = Math.max(1, Math.ceil(def.hp / avgHit())) / (1 - D.HERO_MISS_CHANCE);
    const seconds = hits * (D.ATTACK_INTERVAL_MS / 1000) / attackSpeed();
    if (!Number.isFinite(seconds) && !debugged) {
      debugged = true;
      console.error(`⚠ NaN bei Zone ${zone + 1} (${type}): def.hp=${def.hp} avgHit=${avgHit()} heroDamage=${heroDamage()} speed=${attackSpeed()} ash=${hero.ash} level=${hero.level} craftIlvl=${craftIlvl()}`);
    }
    const intervalS = (D.ATTACK_INTERVAL_MS / 1000) * prof.interval;
    let swings = Math.max(0, Math.floor(seconds / intervalS) - 1);
    // Enrage: im letzten HP-Drittel greift der Boss schneller an.
    if (def.boss) swings = Math.round(swings * (1 - D.ENRAGE_THRESHOLD + D.ENRAGE_THRESHOLD / D.ENRAGE_INTERVAL_MULT));
    const armor = heroArmor();
    const reduction = D.armorReduction(armor, def.damage);
    const taken = Math.max(1, Math.round(def.damage * (1 - reduction)));
    // Erwartungswert: ENEMY_MISS_CHANCE der Gegner-Schläge geht daneben.
    const dmgTaken = swings * taken * (1 - D.ENEMY_MISS_CHANCE);
    // Lifeleech: Prozent des verursachten Schadens (≈ Gegner-Leben) plus
    // fester Anteil pro eigenem Treffer.
    const healed = Math.round(def.hp * (heroLeech().pct / 100)) + heroLeech().flat * hits;
    if (process.env.SIM_DEBUG && zone >= 30) {
      console.error(`Z${zone + 1} ${type}: hp=${(hero.hp / 1e6).toFixed(2)}M/${(heroMaxHp() / 1e6).toFixed(2)}M swings=${swings} taken=${(taken / 1e3).toFixed(0)}k dmgTaken=${(dmgTaken / 1e6).toFixed(2)}M healed=${(healed / 1e6).toFixed(2)}M leech=${heroLeech().pct.toFixed(1)}%+${heroLeech().flat.toFixed(0)} armor=${(armor / 1e3).toFixed(0)}k red=${(reduction * 100).toFixed(1)}%`);
    }
    maxTracked = Math.max(maxTracked, hero.ash + def.ash, hero.xp + def.xp);
    if (dmgTaken - healed >= hero.hp) {
      deaths += 1;
      if (process.env.SIM_DEBUG && deaths <= 3) {
        console.error(`☠ Tod ${deaths} @ Zone ${zone + 1} ${type}: heldHp=${hero.hp.toFixed(1)} maxHp=${heroMaxHp()} dmg=${heroDamage()} avgHit=${avgHit().toFixed(2)} defHp=${def.hp} defDmg=${def.damage} swings=${swings} taken=${taken} dmgTaken=${dmgTaken.toFixed(1)} healed=${healed} level=${hero.level} speed=${attackSpeed().toFixed(2)}`);
      }
      hero.ash -= Math.min(hero.ash, Math.round(hero.ash * D.DEATH_ASH_PENALTY));
      // Politik: geduldiger Held — erwacht mit DEATH_REVIVE_SHARE am Schrein
      // und wartet auf voll (HUB_REGEN 2 %/s), bevor der nächste Kampf beginnt.
      hero.hp = heroMaxHp();
      return { killed: false, seconds: seconds + 2 + (1 - D.DEATH_REVIVE_SHARE) / D.HUB_REGEN_PER_SECOND };
    }
    hero.hp = Math.min(heroMaxHp(), hero.hp - dmgTaken + healed);
    kills += 1;
    zoneKills += 1;
    earned.ash += Math.round(def.ash * (1 + bonuses().ash / 100) * ashFactor());
    addHeroAsh(Math.round(def.ash * (1 + bonuses().ash / 100) * ashFactor()));
    // Gegner unter dem Helden-Niveau tragen weniger bis keine Erfahrung bei —
    // Stufen steigen 3 pro Gebiet: Normal 3N−2, Elite +2, Boss +4.
    const enemyLevel = zone * 3 + 1 + (type === 'boss' ? 4 : type === 'elite' ? 2 : 0);
    gainXp(def.xp * D.enemyXpMultiplier(enemyLevel, hero.level));
    // Safedrop: erster Elite-Kill eines Gebiets garantiert (spiegelt src/game.js).
    const eliteSafedrop = type === 'elite' && !safedrops.has(zone);
    if (eliteSafedrop) safedrops.add(zone);
    onDrop(type, world.zones[Math.min(zone, world.zones.length - 1)].ilvl, eliteSafedrop, zone);
    buyUpgrades();
    if (def.boss) cleared = Math.max(cleared, zone + 1);
    return { killed: true, seconds: seconds + D.ENEMY_RESPAWN_S };
  };

  // Eine Stunde Abwesenheit nach src/offline.js: Der Held farmt das zuletzt
  // errungene Gebiet ohne Boss, ohne Ausrüstung zu wechseln, ohne Rast am
  // Schrein; ein Tod kostet die volle Rast. Stufen steigen mit (weniger EP von
  // schwächeren Gegnern). Rückgabe: Asche und EP über die ganze Abwesenheit.
  const offlineRun = (farmZone, hours) => {
    const maxHp = heroMaxHp();
    const speed = attackSpeed();
    const leech = heroLeech();
    const restS = (1 - D.DEATH_REVIVE_SHARE) / D.HUB_REGEN_PER_SECOND;
    let hp = maxHp;
    let seconds = 0;
    let ash = 0;
    let xp = 0;
    let level = hero.level;
    let pool = hero.xp;
    for (let i = 1; seconds < hours * 3600 && i < 2000000; i += 1) {
      const type = i % D.ELITE_EVERY_KILLS === 0 ? 'elite' : 'normal';
      const base = world.enemies[farmZone][type];
      const prof = D.profileOf(farmZone, type);
      const defHp = Math.max(1, Math.round(base.hp * prof.hp));
      const defDamage = Math.max(1, Math.round(base.damage * prof.damage));
      const hits = Math.max(1, Math.ceil(defHp / avgHit())) / (1 - D.HERO_MISS_CHANCE);
      const fightS = hits * (D.ATTACK_INTERVAL_MS / 1000) / speed;
      const swings = Math.max(0, Math.floor(fightS / ((D.ATTACK_INTERVAL_MS / 1000) * prof.interval)) - 1);
      const taken = Math.max(1, Math.round(defDamage * (1 - D.armorReduction(heroArmor(), defDamage))));
      const loss = swings * taken * (1 - D.ENEMY_MISS_CHANCE) - (Math.round(defHp * leech.pct / 100) + leech.flat * hits);
      if (loss >= hp) {
        seconds += fightS * (hp / loss) + restS;
        hp = maxHp;
        continue;
      }
      hp = Math.min(maxHp, hp - loss);
      seconds += fightS + D.ENEMY_RESPAWN_S;
      const enemyLevel = farmZone * 3 + 1 + (type === 'elite' ? 2 : 0);
      ash += Math.round(base.ash * (1 + bonuses().ash / 100) * ashFactor() * D.OFFLINE_YIELD);
      const gain = Math.round(base.xp * D.OFFLINE_YIELD * D.enemyXpMultiplier(enemyLevel, level) * (1 + bonuses().xp / 100) * xpFactor());
      xp += gain;
      pool += gain;
      while (pool >= D.xpNeeded(level)) {
        pool -= D.xpNeeded(level);
        level += 1;
      }
    }
    const scale = hours * 3600 / seconds;
    return { ash: ash * scale, xp: xp * scale };
  };

  const report = [];
  let totalSeconds = 0;
  let debugged = false;
  const zoneDeaths = { count: 0, total: 0 };
  let lastGuardFarmAt = 0;
  let stalledAt = null;

  for (zone = 0; zone < totalZones; zone += 1) {
    zoneKills = 0;
    zoneDeaths.count = 0;
    zoneDeaths.total = 0;
    lastGuardFarmAt = 0;
    const zoneStart = totalSeconds;
    const killsBefore = kills;
    const earnedBefore = { ...earned };
    hero.hp = heroMaxHp();
    let farmKills = 0;
    let farmDeaths = 0;

    let guard = 0;
    while (cleared <= zone && guard < 20000) {
      guard += 1;
      // Ein nachvollziehbarer Spieler zieht nach drei Boss-Toden zum letzten
      // offenen Gebiet zurück. Die Sicherung greift höchstens alle 8.000
      // Begegnungen, damit ein numerischer Grenzfall nicht endlos rotiert.
      const stuck = zoneDeaths.count >= 3 || guard - lastGuardFarmAt > 8000;
      if (stuck && zone > 0) {
        // Überfarmen: in der letzten freigespielten Zone Grinder, dann zurück.
        const returnZone = zone;
        zone = zone - 1;
        zoneKills = 0;
        for (let i = 0; i < 50; i += 1) {
          const farmType = i > 0 && i % D.ELITE_EVERY_KILLS === 0 ? 'elite' : 'normal';
          const farmResult = fight(farmType);
          totalSeconds += farmResult.seconds;
          if (farmResult.killed) farmKills += 1;
          else {
            farmDeaths += 1;
            zoneDeaths.total += 1;
          }
        }
        zone = returnZone;
        zoneKills = 0;
        zoneDeaths.count = Math.max(0, zoneDeaths.count - 5);
        if (guard - lastGuardFarmAt > 8000) lastGuardFarmAt = guard;
        continue;
      }
      const type = zoneKills >= D.BOSS_AFTER_KILLS ? 'boss' : (zoneKills > 0 && zoneKills % D.ELITE_EVERY_KILLS === 0 ? 'elite' : 'normal');
      const result = fight(type);
      totalSeconds += result.seconds;
      if (!result.killed) {
        zoneDeaths.count += 1;
        zoneDeaths.total += 1;
      }
    }

    const stalled = cleared <= zone; // Gebiet trotz Überfarm-Logik nicht gebrochen
    if (stalled) stalledAt = { zone: zone + 1, name: world.zones[zone].name };
    report.push({
      zone: zone + 1,
      name: world.zones[zone].name,
      kills: kills - killsBefore,
      deaths: zoneDeaths.total,
      farmKills,
      farmDeaths,
      minutes: (totalSeconds - zoneStart) / 60,
      ilvl: world.zones[zone].ilvl,
      level: hero.level,
      points: smart ? {
        damage: pointGain('damage', avgHit),
        hp: pointGain('hp', heroMaxHp),
        armor: pointGain('armor', () => power() / avgHit()),
        // Ein Kritpunkt auf halbem Weg zur Grenze — am Deckel wäre er immer 0.
        crit: (D.STAT_POINT.crit * (critMultiplier() - 1)) / (1 + 0.4 * (critMultiplier() - 1)),
      } : null,
      stalled,
      active: { ash: (earned.ash - earnedBefore.ash) * 60 / Math.max(1e-9, (totalSeconds - zoneStart) / 60), xp: (earned.xp - earnedBefore.xp) * 60 / Math.max(1e-9, (totalSeconds - zoneStart) / 60) },
      offline: smart ? { 1: offlineRun(zone, 1), 8: offlineRun(zone, 8) } : null,
      killTimeNormal: (() => {
        const def = world.enemies[zone].normal;
        const prof = D.profileOf(zone, 'normal');
        return Math.max(1, Math.ceil(def.hp * prof.hp / avgHit())) * 1.5 / attackSpeed() / (1 - D.HERO_MISS_CHANCE);
      })(),
    });
    if (zone + 1 === D.MAIN_ZONE_COUNT && depthTarget === 0) break;
    // Endlos-Wand erreicht: Weitere Tiefen wären nur noch Guard-Müll
    // (Millionen-Minuten, Phantom-Tode) — sauber abbrechen und melden.
    if (stalled && zone >= D.MAIN_ZONE_COUNT) break;
    if (stalled) console.error(`⚠ Zone ${zone + 1} (${world.zones[zone].name}) nicht gebrochen — Balancing prüfen!`);
  }

  const activeSkillBranches = new Set(skillIds.map((id) => SKILL_BY_ID[id].branch).filter((branch) => SKILL_BRANCHES.includes(branch)));
  const skillOrderValid = skillIds[0] === 'start'
    && new Set(skillIds).size === skillIds.length
    && skillIds.slice(1).every((id, index) => SKILL_EDGES.some(([a, b]) => (a === id && skillIds.slice(0, index + 1).includes(b)) || (b === id && skillIds.slice(0, index + 1).includes(a))));
  const skillValid = skillOrderValid && activeSkillBranches.size <= 2
    && skillIds.length - 1 <= MAX_SKILL_POINTS
    && skillIds.length - 1 <= skillPointsEarned;
  if (!skillValid) throw new Error(`Ungültiger Runen-Build (${build}): ${skillIds.length - 1} Knoten, ${activeSkillBranches.size} Pfade, ${skillPointsEarned} Punkte`);

  return {
    report,
    stalledAt,
    totals: {
      hours: totalSeconds / 3600,
      kills,
      deaths,
      level: hero.level,
      ash: Math.round(hero.ash),
      maxTracked,
      precisionSafe: maxTracked < Number.MAX_SAFE_INTEGER,
      enhanceSpent: Math.round(enhanceSpent),
      damage: heroDamage(),
      maxHp: heroMaxHp(),
      armor: heroArmor(),
      skillPointsEarned,
      skillPointsAllocated: skillIds.length - 1,
      skillBranches: [...activeSkillBranches],
    },
  };
}

const fmt = (v) => {
  if (!Number.isFinite(v)) return '∞';
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}k`;
  return `${Math.round(v)}`;
};

function printResult(label, result, { verbose = false } = {}) {
  const { report, totals } = result;
  console.log(`\n=== ${label} ===`);
  if (verbose) {
    console.log('Zone | Kill(s) | Zeit | Tod | FarmK/FarmT | ilvl | Lvl | Killzeit normal');
    for (const r of report) {
      console.log(
        `${String(r.zone).padStart(4)} | ${String(r.kills).padStart(6)} | ${r.minutes.toFixed(1).padStart(5)} min | ${String(r.deaths).padStart(3)} | ${String(r.farmKills).padStart(4)}/${String(r.farmDeaths).padEnd(3)} | ${fmt(r.ilvl).padStart(6)} | ${fmt(r.level).padStart(5)} | ${r.killTimeNormal.toFixed(1)}s`
      );
    }
  }
  const slowest = Math.max(...report.map((r) => r.killTimeNormal));
  const overfarm = report.reduce((s, r) => s + Math.max(0, r.kills - 34), 0);
  const wall = [...report].reverse().find((r) => r.stalled);
  console.log(
    `→ ${totals.hours.toFixed(1)} h ${wall ? 'bis zur Wand' : 'bis Ziel'} · ${totals.deaths} Tode · langsamste Killzeit ${slowest.toFixed(1)}s · Farm-Kills ${report.reduce((sum, row) => sum + row.farmKills, 0)} · Überfarm-Kills ${overfarm} · Level ${fmt(totals.level)} · Schaden ${fmt(totals.damage)} · Runen ${totals.skillPointsAllocated}/${totals.skillPointsEarned} · Pfade ${totals.skillBranches.join('+') || '—'} · ${totals.precisionSafe ? 'Zahlen präzise ✓' : '⚠ 2^53 überschritten'}`
  );
  if (wall) console.log(`  Endlos-Wand bei ${wall.name} (Zone ${wall.zone}) — Ziel nicht erreicht.`);
  if (!totals.precisionSafe) console.log(`  (größter Wert ${totals.maxTracked.toExponential(2)})`);
}

const args = process.argv.slice(2);
const verbose = args.includes('-v') || args.includes('--verbose');
const verify = args.includes('--verify');
const depths = args.includes('--depths');
const sweep = args.includes('--sweep');
const prestige = args.includes('--prestige');
const gate = args.includes('--gate');
const targets = args.includes('--targets');
const allBuilds = args.includes('--builds');
const buildArg = args.indexOf('--build');
const selectedBuild = buildArg >= 0 ? args[buildArg + 1] : 'balanced';
const buildList = allBuilds ? Object.keys(BUILD_WEIGHTS) : [selectedBuild];
if (buildList.some((build) => !BUILD_WEIGHTS[build])) throw new Error(`Build muss eines von ${Object.keys(BUILD_WEIGHTS).join(', ')} sein`);
const countArg = args.indexOf('--seeds');
const sampleCount = countArg >= 0 ? Math.max(1, Math.min(10000, Number(args[countArg + 1]) || 1)) : 1;

const PRESET_SHAPE = {
  baseNormal: { hp: 10, damage: 1, ash: 4, xp: 10 },
  elite: { hpMult: 2.4, dmgMult: 1.25, ashMult: 3.5, xpMult: 2.8 },
  boss: { hpMult: 4.2, dmgMult: 1.55, ashMult: 10, xpMult: 8 },
  ilvlBase: 2, ilvlGrowth: 1.29,
};

if (targets) {
  // ——— Zielwerte der Gesamtbalance (Entscheidung 2026-12-04) ———
  // Gemessen wird ein klug spielender Held mit Schadens-Runen.
  const runsCount = countArg >= 0 ? sampleCount : 100;
  const world = worldFromRealData(0);
  const play = (options = {}) => Array.from({ length: runsCount }, (_, i) => simulate(world, { policy: 'smart', build: buildArg >= 0 ? selectedBuild : 'damage', seed: SEED + i, ...options }));
  const at = (values, p) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))];
  const first = play();
  const hours = first.map((run) => run.totals.hours);
  const casual = play({ policy: 'casual', build: 'balanced' });
  const casualHours = casual.map((run) => run.totals.hours);
  const ratioTo = (runs) => at(runs.map((run, i) => run.totals.hours / hours[i]), 0.5) * 100;
  const full = Object.fromEntries(Object.keys(P.LEGACY_TITLES).map((title) => [title, P.LEGACY_MAX_LEVEL]));
  const second = ratioTo(play({ kronenascheEarned: 1, legacy: { aschengeist: 1 } }));
  const last = ratioTo(play({ kronenascheEarned: 36, legacy: full }));
  const stuck = world.zones.map((_, i) => at(first.map((run) => run.report[i].minutes), 0.9));
  const deepWorld = worldFromRealData(30);
  const deep = Array.from({ length: runsCount }, (_, i) => simulate(deepWorld, { policy: 'smart', build: 'damage', seed: SEED + i, depthTarget: 30 }));
  const depthHours = (from, to) => at(deep.map((run) => run.report.slice(from, to).reduce((sum, r) => sum + r.minutes, 0) / 60), 0.5);
  const depthStuck = Math.max(...deepWorld.zones.slice(D.MAIN_ZONE_COUNT).map((_, i) => at(deep.map((run) => run.report[D.MAIN_ZONE_COUNT + i]?.minutes ?? Infinity), 0.9)));
  const worst = stuck.indexOf(Math.max(...stuck));
  const pointAt = (z, stat) => at(first.map((run) => run.report[z - 1].points[stat]), 0.5);
  const late = [20, 30, 40, 50];
  const critRatio = Math.max(...late.map((z) => pointAt(z, 'crit') / Math.max(pointAt(z, 'damage'), pointAt(z, 'hp'))));
  const reforgeKills = [10, ...late].map((z) => D.reforgePrice(3, z - 1) / world.enemies[z - 1].normal.ash);
  const one = (v) => v.toFixed(1);
  // Offline nach Gebiet z gegen das, was der Held in denselben Stunden aktiv
  // verdient (er zieht dabei weiter). Gebiete, nach denen weniger als die
  // Abwesenheit an Spielzeit bleibt, zählen nicht. Median der Seeds je Gebiet.
  const activeAfter = (run, z, key, hours) => {
    let left = hours * 60;
    let sum = 0;
    for (const row of run.report.slice(z + 1)) {
      const part = Math.min(1, left / Math.max(1e-9, row.minutes));
      sum += row.active[key] * (row.minutes / 60) * part;
      left -= row.minutes * part;
      if (left <= 0) return sum;
    }
    return NaN;
  };
  const offlineRatio = (key, hours) => world.zones.slice(0, -1).map((_, z) => {
    const ratios = first.map((run) => run.report[z].offline[hours][key] / activeAfter(run, z, key, hours)).filter(Number.isFinite);
    return ratios.length >= first.length / 2 ? at(ratios, 0.5) : 0;
  });
  const offline = [1, 8].map((hours) => ({ hours, ash: offlineRatio('ash', hours), xp: offlineRatio('xp', hours) }));
  const worstOf = (values) => `${Math.round(Math.max(...values) * 100)} % (Gebiet ${values.indexOf(Math.max(...values)) + 1})`;
  if (process.env.OFFDBG) for (const o of offline) console.log(o.hours, o.ash.map((r, z) => `${z + 1}:${Math.round(r * 100)}/${Math.round(o.xp[z] * 100)}`).join(' '));
  const rows = [
    ['Krone, geübt', `${one(at(hours, 0.5))} h`, '12–15 h', at(hours, 0.5) >= 12 && at(hours, 0.5) <= 15],
    ['Krone, Gelegenheitsspieler', `${one(at(casualHours, 0.5))} h (P90 ${one(at(casualHours, 0.9))} h)`, '20–25 h', at(casualHours, 0.5) >= 20 && at(casualHours, 0.5) <= 25],
    ['Pech zu Glück (P90/P10)', `${one(at(hours, 0.9) / at(hours, 0.1))}× (${one(at(hours, 0.1))}–${one(at(hours, 0.9))} h)`, '≤ 2×', at(hours, 0.9) / at(hours, 0.1) <= 2],
    ['Längstes Gebiet (P90)', `${one(stuck[worst] / 60)} h (Gebiet ${worst + 1})`, '≤ 1,5 h', stuck[worst] <= 90],
    ['Statpunkt an der Krone', `Schaden ${pointAt(50, 'damage').toFixed(2)} % · Leben ${pointAt(50, 'hp').toFixed(2)} %`, '≥ 0,25 %', Math.min(pointAt(50, 'damage'), pointAt(50, 'hp')) >= 0.25],
    ['Krit gegen besten anderen Punkt', critRatio > 1000 ? '> 1000×' : `${one(critRatio)}×`, '≤ 2×', critRatio <= 2],
    ['Umschmieden zu Legendär', `${reforgeKills.map((k) => Math.round(k)).join(' · ')} Gegner`, '300–600', reforgeKills.every((k) => k >= 300 && k <= 600)],
    ...offline.map((o) => [`Offline ${o.hours} h zu aktiv`, `Asche ${worstOf(o.ash)} · EP ${worstOf(o.xp)}`, '≤ 100 %', Math.max(...o.ash, ...o.xp) <= 1]),
    ['Zweiter Lauf nach der Krone', `${Math.round(second)} %`, '80–85 %', second >= 80 && second <= 85],
    ['Volles Vermächtnis', `${Math.round(last)} %`, '60–75 %', last >= 60 && last <= 75],
  ];
  console.log(`\n=== Zielwerte · geübt und gelegentlich · ${runsCount} Seeds ===`);
  for (const [label, value, goal, ok] of rows) console.log(`${ok ? '✓' : '✗'} ${label.padEnd(32)} ${value.padEnd(38)} Ziel ${goal}`);
  console.log(`  Tode Median geübt/gelegentlich ${at(first.map((run) => run.totals.deaths), 0.5)}/${at(casual.map((run) => run.totals.deaths), 0.5)} · Rüstungspunkt in Gebiet 10/20/30: ${[10, 20, 30].map((z) => pointAt(z, 'armor').toFixed(2)).join(' / ')} %`);
  console.log(`  Tiefen (Median): 1–5 ${one(depthHours(50, 55))} h · 6–10 ${one(depthHours(55, 60))} h · 11–20 ${one(depthHours(60, 70))} h · 21–30 ${one(depthHours(70, 80))} h · längste Tiefe P90 ${one(depthStuck / 60)} h · erreicht ${deep.filter((run) => !run.stalledAt).length}/${runsCount}`);
  console.log(`  Stunden je 10 Gebiete (Median): ${[0, 10, 20, 30, 40].map((a) => one(at(first.map((run) => run.report.slice(a, a + 10).reduce((sum, r) => sum + r.minutes, 0) / 60), 0.5))).join(' · ')}`);
  if (gate && rows.some((row) => !row[3])) process.exitCode = 1;
} else if (prestige) {
  // ——— Prestige-Modus: Run 2 gegen den Zielkorridor (docs/prestige-optionen.md) ———
  // Run 1 = Basiskampagne bis zur Krone. Der Tiefen-Push vor dem Prestige zahlt
  // Kronenasche (kronenascheReward), die Run 2 ins Vermächtnis investiert.
  //
  // WICHTIG — Seed-Chaos: Ein Einzel-Run ist ein Würfelspiel (die Baseline
  // schwankt je Seed um ein Vielfaches, weil Wände früher oder später brechen).
  // Der Modus misst deshalb gepaart über mehrere Seeds: gleicher Seed für
  // Baseline und Szenario (denselbe Beute-Losstraße), berichtet wird das
  // geometrische Mittel der Quotienten. Nur Aussagen über das geo-⌀ sind
  // belastbar — Einzel-Seed-Zeiten sind Rauschen.
  const CORRIDOR = { min: 0.6, max: 0.75 };
  const SEED_COUNT = (() => {
    const flag = args.indexOf('--seeds');
    return flag > -1 ? Math.max(1, Number(args[flag + 1]) || 1) : 120;
  })();
  const seeds = Array.from({ length: SEED_COUNT }, (_, i) => SEED + i);

  const world = worldFromRealData(0);

  // Kaufpolitik des denkenden Spielers: Runde für Runde den günstigsten
  // nächsten Titel in Werte-Ordnung kaufen (Ertrag vor Bequemlichkeit) —
  // erste Stufen aller Titel sind billig und mischen, teure Stufen kommen spät.
  const BUY_ORDER = ['aschengeist', 'zweiter-atem', 'beutelspaehler', 'alter-pfad', 'der-vorbereitete', 'tiefenwissen'];
  const buyLegacy = (budget) => {
    const bought = {};
    let open = true;
    while (open && budget > 0) {
      open = false;
      for (const title of BUY_ORDER) {
        const level = bought[title] ?? 0;
        if (level >= P.LEGACY_MAX_LEVEL) continue;
        const cost = P.LEGACY_TITLES[title].levels[level];
        if (cost <= budget) {
          bought[title] = level + 1;
          budget -= cost;
          open = true;
        }
      }
    }
    return bought;
  };
  const boughtLabel = (b) => Object.keys(P.LEGACY_TITLES)
    .filter((t) => b[t])
    .map((t) => `${P.LEGACY_TITLES[t].name.split(' ')[0]} ${b[t]}`)
    .join(', ') || 'kein Titel';

  // Tiefen-Pushs von Run 1 (Krone allein bis Krone + Tiefe 20) — danach der
  // Sättigungsfall: Vermächtnis über mehrere Läufe gefüllt (24 bzw. alle 36).
  const SCENARIOS = [
    ['Krone', P.kronenascheReward(D.MAIN_ZONE_COUNT)],
    ['Krone + Tiefe 5', P.kronenascheReward(D.MAIN_ZONE_COUNT + 5)],
    ['Krone + Tiefe 10', P.kronenascheReward(D.MAIN_ZONE_COUNT + 10)],
    ['Krone + Tiefe 20', P.kronenascheReward(D.MAIN_ZONE_COUNT + 20)],
    ['Sättigung (24 erhalten)', 24],
    ['Vermächtnis voll (36 erhalten)', 36],
  ];

  const geoMean = (values) => Math.exp(values.reduce((s, v) => s + Math.log(v), 0) / values.length);
  const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };

  const rows = buildList.flatMap((build) => SCENARIOS.map(([label, earned]) => ({
    build, label, earned, bought: buyLegacy(earned), pcts: [], hours: 0, deaths: 0, zone1: [], completePairs: 0, stalledPairs: 0,
  })));
  const baseRunsByBuild = Object.fromEntries(buildList.map((build) => [build, []]));
  for (const seed of seeds) {
    for (const build of buildList) {
      const base = simulate(world, { depthTarget: 0, seed, build });
      baseRunsByBuild[build].push(base);
    }
    for (const row of rows) {
      const run = simulate(world, { depthTarget: 0, seed, kronenascheEarned: row.earned, legacy: row.bought, build: row.build });
      const pairedBase = baseRunsByBuild[row.build].at(-1);
      row.deaths += run.totals.deaths;
      if (!run.stalledAt && !pairedBase.stalledAt) {
        row.pcts.push(run.totals.hours / pairedBase.totals.hours);
        row.hours += run.totals.hours;
        row.completePairs += 1;
        row.zone1.push(run.report[0].killTimeNormal);
      } else row.stalledPairs += 1;
    }
  }

  console.log(`\n=== Run 2 — Zielkorridor ${Math.round(CORRIDOR.min * 100)}–${Math.round(CORRIDOR.max * 100)} % · ${seeds.length} Seeds (${seeds[0]}–${seeds[seeds.length - 1]}) gepaart — geo-⌀ und Median der Quotienten ===`);
  for (const build of buildList) {
    const values = baseRunsByBuild[build].filter((run) => !run.stalledAt).map((run) => run.totals.hours);
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const stalled = baseRunsByBuild[build].filter((run) => run.stalledAt).length;
    console.log(`Basiskampagne ${build}: Ziel ${values.length}/${seeds.length}${values.length ? ` · ⌀ ${mean.toFixed(1)} h (Spanne ${Math.min(...values).toFixed(1)}–${Math.max(...values).toFixed(1)} h)` : ''} · Wände ${stalled}`);
  }
  console.log('Build     | Szenario                  | Ashe | Vermächtnis                          | Run 2   | Paare | geo-⌀ % | Median % | Tode | Zone 1 | Korridor');
  for (const row of rows) {
    const pct = row.pcts.length ? geoMean(row.pcts) : NaN;
    const med = row.pcts.length ? median(row.pcts) : NaN;
    const inCorridor = row.completePairs / seeds.length >= 0.9 && med >= CORRIDOR.min && med <= CORRIDOR.max;
    console.log(
      `${row.build.padEnd(9)} | ${row.label.padEnd(24)} | ${String(row.earned).padStart(2)}   | ${boughtLabel(row.bought).padEnd(36)} | ${(row.completePairs ? row.hours / row.completePairs : 0).toFixed(1).padStart(5)} h | ${String(row.completePairs).padStart(2)}/${seeds.length} | ${(pct * 100).toFixed(0).padStart(6)} % | ${(med * 100).toFixed(0).padStart(6)} % | ${String(Math.round(row.deaths / seeds.length)).padStart(3)}  | ${row.zone1.length ? median(row.zone1).toFixed(1).padStart(5) : '  —  '}s | ${inCorridor ? '✓' : '✗'}`
    );
    row.pct = pct;
    row.med = med;
    row.inCorridor = inCorridor;
  }
  if (gate) {
    // CI-Gate (Entscheidung 2026-10-16 „Korridor als Sättigungsziel“): Das
    // VOLL gefüllte Vermächtnis (36 Kronenasche, Lauf 3+) muss im Median im
    // Korridor liegen — frühe Läufe bleiben bewusst darüber (~90 %), Zone 1
    // darf nie trivial werden. Der Median ist gegenüber Ausreißer-Läufen
    // (Wände, die zufällig brechen oder nicht) robust.
    const canonicals = buildList.map((build) => rows.findLast((row) => row.build === build));
    const failed = canonicals.filter((row) => !row.inCorridor);
    if (failed.length) {
      for (const row of failed) console.error(`✗ Gate verfehlt: ${row.build} · ${row.label}: ${row.completePairs}/${seeds.length} vollständige Seed-Paare, Median ${Number.isFinite(row.med) ? `${(row.med * 100).toFixed(0)} %` : 'nicht messbar'}; benötigt mindestens 90 % im Band ${Math.round(CORRIDOR.min * 100)}–${Math.round(CORRIDOR.max * 100)} %.`);
      process.exitCode = 1;
    } else {
      for (const row of canonicals) console.log(`✓ Gate bestanden: ${row.build} · ${row.label} im Median bei ${(row.med * 100).toFixed(0)} %.`);
    }
  }
} else if (sweep) {
  console.log('hp  | dmg  | Zeit  | maxKill | Tod | Überfarm | Level');
  for (let hp = 1.34; hp <= 1.52 + 1e-9; hp += 0.03) {
    for (let dmg = 1.22; dmg <= 1.34 + 1e-9; dmg += 0.04) {
      const params = {
        ...PRESET_SHAPE,
        growth: { hp, damage: dmg, ash: hp + 0.08, xp: hp - 0.02 },
      };
      const r = simulate(worldFromParams(params));
      const slowest = Math.max(...r.report.map((row) => row.killTimeNormal));
      const overfarm = r.report.reduce((s, row) => s + Math.max(0, row.kills - 34), 0);
      console.log(
        `${hp.toFixed(2)} | ${dmg.toFixed(2)} | ${r.totals.hours.toFixed(1).padStart(4)} h | ${slowest.toFixed(1).padStart(6)}s | ${String(r.totals.deaths).padStart(3)} | ${String(overfarm).padStart(6)} | ${fmt(r.totals.level)}`
      );
    }
  }
} else if (verify) {
  const world = worldFromRealData(depths ? 30 : 0);
  const results = [];
  for (const build of buildList) {
    const runs = Array.from({ length: sampleCount }, (_, i) => simulate(world, { depthTarget: depths ? 30 : 0, build, seed: SEED + i }));
    results.push(...runs.map((result) => ({ build, result })));
    if (sampleCount === 1) {
      printResult(`Echte data.js${depths ? ' inkl. Tiefen-Simulation' : ''} · Build ${build}`, runs[0], { verbose });
    } else {
      const completed = runs.filter((run) => !run.stalledAt);
      const times = completed.map((run) => run.totals.hours).sort((a, b) => a - b);
      const deaths = runs.map((run) => run.totals.deaths).sort((a, b) => a - b);
      const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)];
      const median = (sorted) => sorted.length % 2
        ? sorted[Math.floor(sorted.length / 2)]
        : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
      const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
      const worst = runs.reduce((a, b) => (a.totals.hours > b.totals.hours ? a : b));
      console.log(`\n=== Echte data.js${depths ? ' inkl. Tiefen-Simulation' : ''} · Build ${build} · ${runs.length} Seeds (${SEED}–${SEED + runs.length - 1}) ===`);
      console.log(`Ziel erreicht: ${completed.length}/${runs.length}${completed.length ? ` · Laufzeit Median ${median(times).toFixed(1)} h · P90 ${percentile(times, 0.9).toFixed(1)} h · Mittel ${average(times).toFixed(1)} h · Spanne ${times[0].toFixed(1)}–${times.at(-1).toFixed(1)} h` : ''}`);
      for (const run of runs.filter((entry) => entry.stalledAt)) console.log(`Wand: Seed ${SEED + runs.indexOf(run)} bei ${run.stalledAt.name} (Zone ${run.stalledAt.zone}) nach ${run.totals.hours.toFixed(1)} h.`);
      console.log(`Tode: Median ${median(deaths)} · Mittel ${average(deaths).toFixed(1)} · Schlimmster Seed ${SEED + runs.indexOf(worst)}`);
      if (verbose) printResult(`Langsamster Seed ${SEED + runs.indexOf(worst)}`, worst, { verbose: true });
    }
  }
  if (gate && depths) {
    // Das Tiefen-Gate verwendet einen Seed-Korridor statt eines einzelnen
    // Glückslaufs. Endloswände sind zulässig, solange mindestens 90 % die 30
    // geprüften Tiefen erreichen; Zeit und Killzeit werden nur für den
    // erfolgreichen Teil ausgewertet. Wertpräzision gilt für jeden Seed.
    const HOURS_MIN = 50;
    const HOURS_MAX = 150;
    const KILL_TIME_CAP_S = 2400;
    const checksFor = (build) => {
      const runs = results.filter((entry) => entry.build === build).map((entry) => entry.result);
      const completed = runs.filter((run) => !run.stalledAt);
      const times = completed.map((run) => run.totals.hours).sort((a, b) => a - b);
      const medianHours = times.length ? times.length % 2
        ? times[Math.floor(times.length / 2)]
        : (times[times.length / 2 - 1] + times[times.length / 2]) / 2 : NaN;
      const slowest = Math.max(...completed.flatMap((run) => run.report.map((row) => row.killTimeNormal)));
      const maxTracked = Math.max(...runs.map((run) => run.totals.maxTracked));
      const precisionSafe = runs.every((run) => run.totals.precisionSafe);
      const checks = [
        [`Zielquote mindestens 90 % (${completed.length}/${runs.length})`, completed.length / runs.length >= 0.9, ''],
        [`langsamste Killzeit unter ${KILL_TIME_CAP_S} s`, slowest < KILL_TIME_CAP_S, Number.isFinite(slowest) ? `${slowest.toFixed(0)} s` : 'kein erfolgreicher Seed'],
        ['Zahlen präzise (2^53 nicht berührt)', precisionSafe, `größter Wert ${maxTracked.toExponential(1)}`],
      ];
      // This median band is calibrated on an 80-seed run with the corrected
      // item/enemy scaling. Damage-focused builds should finish faster and
      // must not fail for the balanced pacing check.
      if (build === 'balanced') {
        checks.push([`Median der Zielzeiten ${HOURS_MIN}–${HOURS_MAX} h`, medianHours >= HOURS_MIN && medianHours <= HOURS_MAX,
          Number.isFinite(medianHours) ? `${medianHours.toFixed(1)} h` : 'kein erfolgreicher Seed']);
      }
      for (const [label, ok, detail] of checks) console.log(`${ok ? '✓' : '✗'} ${build} · ${label}${detail ? ` — ${detail}` : ''}`);
      return checks.every(([, ok]) => ok);
    };
    const checked = buildList.map((build) => checksFor(build));
    if (checked.every(Boolean)) console.log('✓ Tiefen-Gate bestanden.');
    else {
      console.error('✗ Tiefen-Gate verfehlt.');
      process.exitCode = 1;
    }
  }
} else {
  const presets = {
    A: {
      ...PRESET_SHAPE,
      baseNormal: { hp: 10, damage: 1, ash: 4, xp: 10 },
      growth: { hp: 1.4, damage: 1.24, ash: 1.48, xp: 1.15 },
      depth: { hp: 1.4, damage: 1.30, ash: 1.48, xp: 1.12 },
    },
    B: {
      ...PRESET_SHAPE,
      baseNormal: { hp: 10, damage: 1, ash: 4, xp: 10 },
      growth: { hp: 1.37, damage: 1.26, ash: 1.44, xp: 1.13 },
    },
    C: {
      ...PRESET_SHAPE,
      baseNormal: { hp: 10, damage: 1, ash: 4, xp: 10 },
      growth: { hp: 1.42, damage: 1.28, ash: 1.52, xp: 1.17 },
    },
  };
  for (const [name, params] of Object.entries(presets)) {
    const world = worldFromParams(params, depths ? 30 : 0);
    printResult(`Kandidat ${name}`, simulate(world, { depthTarget: depths ? 30 : 0 }), { verbose });
  }
}
