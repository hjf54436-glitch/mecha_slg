import { ENEMY_NAMED_ACES } from '../data/pilotSkills';
import {
  ARMORS,
  FRAMES,
  getArmor,
  getChip,
  getFrame,
  getThruster,
  getWarshipClass,
  getWeapon,
  THRUSTERS,
  WEAPONS,
} from '../data/parts';
import {
  EnvironmentType,
  MechLoadout,
  MechUnit,
  Pilot,
  SalvagedPart,
  TerrainGrade,
  WarshipUnit,
} from '../types';

export interface DerivedMechStats {
  maxHp: number;
  armor: number;
  nla: number;
  weight: number;
  maxWeight: number;
  weightRatio: number;
  isLightLoad: boolean;
  isOverweight: boolean;
  isIllegalOverweight: boolean;
  outputUsed: number;
  maxOutput: number;
  isOverOutput: boolean;
  heat: number;
  maxHeat: number;
  isOverheat: boolean;
  ammoCapacity: number;
  finiteAmmoTypes: number;
  rarity: '制式' | '精良' | '稀有' | '史诗';
  setName: string;
  setBonus: number;
  move: number;
  evade: number;
  grades: Record<EnvironmentType, TerrainGrade>;
  totalCreditsCost: number;
  totalAlloyCost: number;
  upkeep: number;
  basePower: number;
}

export const GRADE_MOD: Record<TerrainGrade, number> = {
  S: 1.15,
  A: 1.0,
  B: 0.85,
  C: 0.68,
};

export function calcMechStats(loadout: MechLoadout): DerivedMechStats {
  const frame = getFrame(loadout.frameId);
  const armor = getArmor(loadout.armorId);
  const thruster = getThruster(loadout.thrusterId);
  const mainW = getWeapon(loadout.mainWeaponId);
  const subW = getWeapon(loadout.subWeaponId);
  const shdW = getWeapon(loadout.shoulderWeaponId);
  const chips = loadout.chipIds.map(getChip).filter((c): c is NonNullable<typeof c> => Boolean(c));

  const hasCoolant = chips.some((c) => c.effectKey === 'coolant');
  const hasThrusterChip = chips.some((c) => c.effectKey === 'thruster');
  const hasRepairChip = chips.some((c) => c.effectKey === 'repair');
  const hasAmmoDrum = shdW.id === 'shd_ammo_drum';

  const maxHp = frame.baseHp + armor.hpBonus;
  const totalArmor = armor.armor + (subW.armorBonus ?? 0);
  const totalNla = Math.min(85, armor.nla + (subW.nlaBonus ?? 0));

  const weight = armor.weight + thruster.weight + mainW.weight + subW.weight + shdW.weight;
  const maxWeight = frame.maxWeight;
  const weightRatio = weight / maxWeight;
  const isLightLoad = weightRatio <= 0.75;
  const isOverweight = weightRatio > 1.0;
  const isIllegalOverweight = weightRatio > 1.12;

  const outputUsed =
    thruster.outputCost +
    mainW.outputCost +
    subW.outputCost +
    shdW.outputCost +
    chips.reduce((s, c) => s + c.outputCost, 0);
  const maxOutput = frame.maxOutput + (hasCoolant ? 25 : 0);
  const isOverOutput = outputUsed > maxOutput;
  const heat = Math.round(outputUsed * 2 + mainW.power * 0.025 + shdW.power * 0.018);
  const maxHeat = 100 + (hasCoolant ? 28 : 0);
  const isOverheat = heat > maxHeat;
  const weaponSlots = [mainW, subW, shdW];
  const finiteAmmoTypes = weaponSlots.filter((weapon) => weapon.ammo > 0).length;
  const ammoCapacity = Math.round(
    weaponSlots.reduce((sum, weapon) => sum + (weapon.ammo > 0 ? weapon.ammo : 0), 0) * (hasAmmoDrum ? 1.5 : 1)
  );
  const rarity = frame.tier >= 4 ? '史诗' : frame.tier === 3 ? '稀有' : frame.tier === 2 ? '精良' : '制式';
  const hasOverclock = chips.some((c) => c.effectKey === 'overclock');
  const hasAdapter = chips.some((c) => c.effectKey === 'adapter');
  const hasRepair = chips.some((c) => c.effectKey === 'repair');
  const hasCockpit = chips.some((c) => c.effectKey === 'cockpit');
  const setName = hasAmmoDrum && finiteAmmoTypes > 0
    ? '弹药投射套'
    : hasCoolant && hasOverclock
      ? '热循环套'
      : hasThrusterChip && hasAdapter
        ? '机动突击套'
        : hasRepair && hasCockpit
          ? '生存维护套'
          : '标准混装';
  const setBonus = setName === '标准混装' ? 0 : 0.06;

  let move = thruster.move + (isLightLoad ? 1 : 0) - (isOverweight ? 1 : 0) + (hasThrusterChip ? 1 : 0);
  move = Math.max(2, move);

  let evade = thruster.evade + (isLightLoad ? 10 : 0) - (isOverweight ? 14 : 0) + (hasThrusterChip ? 10 : 0);
  if (armor.id === 'arm_stealth') evade += 12;

  const totalCreditsCost =
    frame.costCredits +
    armor.costCredits +
    thruster.costCredits +
    mainW.costCredits +
    subW.costCredits +
    shdW.costCredits +
    chips.reduce((s, c) => s + c.costCredits, 0);

  const totalAlloyCost =
    frame.costAlloy +
    armor.costAlloy +
    thruster.costAlloy +
    mainW.costAlloy +
    subW.costAlloy +
    shdW.costAlloy;

  const offenseScore =
    mainW.power * (1 + mainW.pierce * 0.45) +
    subW.power * 0.45 +
    shdW.power * 0.45 +
    (hasAmmoDrum ? 35 : 0);
  const defenseScore = maxHp * 0.14 + totalArmor * 1.45 + totalNla * 1.5 + evade * 2.2;
  const bonusScore = (hasRepairChip ? 40 : 0) + frame.tier * 35;

  const basePower = Math.round(
    (offenseScore * 0.62 + defenseScore * 0.55 + bonusScore) *
      (1 + setBonus) *
      (isOverOutput ? 0.8 : 1) *
      (isOverheat ? 0.88 : 1)
  );

  return {
    maxHp,
    armor: totalArmor,
    nla: totalNla,
    weight,
    maxWeight,
    weightRatio,
    isLightLoad,
    isOverweight,
    isIllegalOverweight,
    outputUsed,
    maxOutput,
    isOverOutput,
    heat,
    maxHeat,
    isOverheat,
    ammoCapacity,
    finiteAmmoTypes,
    rarity,
    setName,
    setBonus,
    move,
    evade,
    grades: thruster.grades,
    totalCreditsCost,
    totalAlloyCost,
    upkeep: frame.upkeep,
    basePower,
  };
}

export function calcMechEffectivePower(
  mech: MechUnit,
  pilot: Pilot | undefined,
  env: EnvironmentType
): number {
  const stats = calcMechStats(mech.loadout);
  const hpRatio = Math.max(0.25, mech.currentHp / Math.max(1, mech.maxHp));
  const terrainMod = GRADE_MOD[stats.grades[env]];
  let pilotMod = 0.82;
  if (pilot) {
    const combatAvg = (pilot.melee + pilot.ranged + pilot.reflex) / 3;
    const skillBonus = (pilot.skills?.length ?? 0) * 0.04;
    const pilotAffinity = getPilotMechAffinity(mech.loadout.frameId, pilot);
    pilotMod =
      0.72 + (combatAvg / 100) * 0.65 + pilot.neuralTier * 0.08 + skillBonus - (pilot.neuralFatigue >= 60 ? 0.15 : 0);
    pilotMod *= pilotAffinity;
  }
  return Math.round(stats.basePower * hpRatio * terrainMod * pilotMod);
}

export function getPilotMechAffinity(frameId: string, pilot: Pilot | undefined): number {
  if (!pilot) return 1;
  const frame = getFrame(frameId);
  if (pilot.neuralTier > frame.maxNeuralTier) return 0.86;
  if (pilot.neuralTier === frame.maxNeuralTier) return 1.08;
  return 1.02;
}

export function calcWarshipEffectivePower(ship: WarshipUnit, captain?: Pilot): number {
  const cls = getWarshipClass(ship.classId);
  const hpRatio = Math.max(0.25, ship.currentHp / Math.max(1, ship.maxHp));
  const cmdBonus = captain ? 1 + (captain.command - 50) * 0.004 : 1;
  const base = cls.maxHp * 0.065 + cls.cannonPower * 0.75 + cls.armor * 0.8 + (ship.modules.hasRam ? 55 : 0);
  return Math.round(base * hpRatio * cmdBonus);
}

export function calcFleetCommandMod(captain?: Pilot): number {
  if (!captain) return 1.0;
  return Number((0.92 + (captain.command / 100) * 0.25).toFixed(2));
}

export function generateEnemyForce(
  targetPower: number,
  factionId: string,
  env: EnvironmentType,
  withWarship: boolean,
  excludePilotIds: string[] = []
): { enemyWarship?: WarshipUnit; enemyMechs: MechUnit[]; enemyPilots: Pilot[] } {
  const enemyMechs: MechUnit[] = [];
  const enemyPilots: Pilot[] = [];

  let enemyWarship: WarshipUnit | undefined;
  let remainingPower = targetPower;

  if (withWarship && targetPower >= 1400) {
    const classId = targetPower >= 3200 ? 'shp_cruiser' : targetPower >= 1900 ? 'shp_frigate' : 'shp_cargo';
    const cls = getWarshipClass(classId);
    enemyWarship = {
      id: `eshp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: factionId === 'directorate' ? '执政院轨道护卫舰' : factionId === 'helios' ? '赫利俄斯武装运输舰' : '敌军指挥舰',
      classId,
      factionId,
      currentHp: cls.maxHp,
      maxHp: cls.maxHp,
      modules: {
        hasRam: classId === 'shp_frigate',
        hasCatapult: true,
        hasSalvageClaw: false,
        hasAtmoDrop: true,
      },
    };
    remainingPower -= calcWarshipEffectivePower(enemyWarship);
  }

  const count = Math.max(2, Math.min(5, Math.round(remainingPower / 320)));
  const avgUnitPower = remainingPower / count;

  const factionPresets: Record<string, { frames: string[]; weapons: string[]; armors: string[]; prefix: string }> = {
    redsand: {
      frames: ['frm_worker', 'frm_hound', 'frm_spider'],
      weapons: ['w_shotgun_flak', 'w_pipe_wrench', 'w_rifle_auto'],
      armors: ['arm_scrap', 'arm_std_nla'],
      prefix: '赤砂掠夺机',
    },
    ash: {
      frames: ['frm_spider', 'frm_hound', 'frm_ironclad'],
      weapons: ['w_smoothbore', 'w_mace_hvy', 'w_rifle_auto'],
      armors: ['arm_desert_hvy', 'arm_std_nla'],
      prefix: '灰烬矿工重机',
    },
    libra: {
      frames: ['frm_jackal', 'frm_hound', 'frm_mantis'],
      weapons: ['w_katana_alloy', 'w_shotgun_flak', 'w_rifle_auto'],
      armors: ['arm_light_comp', 'arm_stealth'],
      prefix: '星环游击机',
    },
    helios: {
      frames: ['frm_hound', 'frm_ironclad', 'frm_spider'],
      weapons: ['w_smoothbore', 'w_railgun_sniper', 'w_rifle_auto'],
      armors: ['arm_std_nla', 'arm_fortress'],
      prefix: '财团警备机',
    },
    directorate: {
      frames: ['frm_warden', 'frm_ironclad', 'frm_hound'],
      weapons: ['w_railgun_sniper', 'w_katana_alloy', 'w_smoothbore'],
      armors: ['arm_std_nla', 'arm_fortress'],
      prefix: '执政院正规机',
    },
    neutral: {
      frames: ['frm_worker', 'frm_jackal', 'frm_mantis'],
      weapons: ['w_mace_hvy', 'w_beam_relic', 'w_shotgun_flak'],
      armors: ['arm_scrap', 'arm_relic_nla'],
      prefix: '自律/流寇机',
    },
  };

  const preset = factionPresets[factionId] ?? factionPresets.neutral;

  for (let i = 0; i < count; i++) {
    const isLeader = i === 0;
    const frameId =
      isLeader && avgUnitPower > 480
        ? preset.frames[Math.min(2, preset.frames.length - 1)]
        : avgUnitPower > 350
        ? preset.frames[Math.min(1, preset.frames.length - 1)]
        : preset.frames[0];
    const armorId = isLeader && avgUnitPower > 400 ? preset.armors[preset.armors.length - 1] : preset.armors[0];
    const thrusterId =
      env === 'orbit' ? 'thr_orbital_hi' : env === 'asteroid' ? 'thr_asteroid_rcs' : 'thr_mars_hover';
    const mainWeaponId = preset.weapons[i % preset.weapons.length];
    const subWeaponId = isLeader ? 'sub_pilebunker' : i % 2 === 0 ? 'sub_shield_nla' : 'sub_smg_vulcan';
    const shoulderWeaponId = i % 2 === 0 ? 'shd_missile_6' : 'shd_shoulder_cannon';

    const loadout: MechLoadout = {
      frameId,
      armorId,
      thrusterId,
      mainWeaponId,
      subWeaponId,
      shoulderWeaponId,
      chipIds: isLeader ? ['chip_link_fire'] : [],
    };
    const stats = calcMechStats(loadout);
    const skillBase = Math.min(88, Math.round(48 + avgUnitPower / 18 + (isLeader ? 12 : 0)));
    const namedAce = isLeader ? ENEMY_NAMED_ACES[factionId] : undefined;
    const useNamedAce = namedAce && !excludePilotIds.includes(namedAce.id);

    const pilotObj: Pilot = useNamedAce
      ? structuredClone(namedAce)
      : {
          id: `ep_${i}_${Math.random().toString(36).slice(2, 6)}`,
          name: isLeader ? `${preset.prefix}·队长` : `${preset.prefix}机师 #${i + 1}`,
          factionId,
          role: isLeader ? 'ace' : 'grunt',
          level: Math.max(1, Math.round(avgUnitPower / 110)),
          xp: 0,
          melee: skillBase,
          ranged: skillBase,
          reflex: skillBase - 4,
          command: isLeader ? skillBase + 4 : 45,
          tech: 50,
          charm: 40,
          neuralTier: factionId === 'directorate' ? 0 : isLeader && avgUnitPower > 500 ? 2 : 1,
          neuralFatigue: 0,
          loyalty: 75,
          traitName: isLeader ? '小队长' : '雇佣兵',
          traitDesc: '敌方守备单位',
          skills: isLeader ? ['sk_lockon', 'sk_valor'] : ['sk_lockon'],
          salary: isLeader ? 750 : 480,
          injuredTurns: 0,
        };

    enemyPilots.push(pilotObj);

    enemyMechs.push({
      id: `em_${i}_${Math.random().toString(36).slice(2, 6)}`,
      name: useNamedAce ? `${pilotObj.name}专机` : isLeader ? `${preset.prefix}·队长机` : `${preset.prefix} #${i + 1}`,
      factionId,
      isTemplateCopy: !isLeader,
      pilotId: pilotObj.id,
      loadout,
      currentHp: stats.maxHp,
      maxHp: stats.maxHp,
      nlaIntegrity: 100,
    });
  }

  return { enemyWarship, enemyMechs, enemyPilots };
}

export function rollRandomSalvagePart(minTier: 1 | 2 | 3 = 1, forceIntact = false, allowRelic = false): SalvagedPart {
  const roll = Math.random();
  const uid = `part_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const condition: 'intact' | 'damaged' = forceIntact || Math.random() < 0.4 ? 'intact' : 'damaged';

  if (roll < 0.22) {
    const maxTier = allowRelic ? 4 : 3;
    const pool = FRAMES.filter((f) => f.tier >= minTier && f.tier <= maxTier);
    const f = pool[Math.floor(Math.random() * pool.length)] ?? FRAMES[2];
    return {
      uid,
      partType: 'frame',
      partId: f.id,
      name: `${f.name}（骨架）`,
      condition,
      repairCost: condition === 'intact' ? 0 : Math.round(f.costCredits * 0.25),
    };
  }
  if (roll < 0.45) {
    const a = ARMORS[Math.min(ARMORS.length - 1, minTier + Math.floor(Math.random() * (ARMORS.length - minTier)))];
    return {
      uid,
      partType: 'armor',
      partId: a.id,
      name: a.name,
      condition,
      repairCost: condition === 'intact' ? 0 : Math.round(a.costCredits * 0.25),
    };
  }
  if (roll < 0.65) {
    const t = THRUSTERS[Math.floor(Math.random() * THRUSTERS.length)];
    return {
      uid,
      partType: 'thruster',
      partId: t.id,
      name: t.name,
      condition,
      repairCost: condition === 'intact' ? 0 : Math.round(t.costCredits * 0.25),
    };
  }
  const w = WEAPONS[Math.floor(Math.random() * WEAPONS.length)];
  return {
    uid,
    partType: 'weapon',
    partId: w.id,
    name: w.name,
    condition,
    repairCost: condition === 'intact' ? 0 : Math.round(w.costCredits * 0.25),
  };
}
