import { getFrame, getWarshipClass, getWeapon } from '../data/parts';
import { getPilotSkill } from '../data/pilotSkills';
import {
  AimMode,
  BattleContext,
  BattleObjective,
  BattleResult,
  EnvironmentType,
  Fleet,
  MechUnit,
  Pilot,
  PilotSkillId,
  SalvagedPart,
  WeaponDef,
} from '../types';
import { calcMechStats, GRADE_MOD, rollRandomSalvagePart } from './mechCalc';

export type HexTerrain = 'plain' | 'high' | 'cover' | 'obstacle';

export interface HexTile {
  col: number;
  row: number;
  terrain: HexTerrain;
}

export interface CombatUnit {
  uid: string;
  sourceId: string;
  name: string;
  side: 'player' | 'enemy';
  isWarship: boolean;
  col: number;
  row: number;
  hp: number;
  maxHp: number;
  armor: number;
  nla: number; // current effective NLA%
  maxNla: number;
  move: number;
  evade: number;
  weight: number;
  will: number; // 50-150
  hasMoved: boolean;
  hasActed: boolean;
  movedDist: number;
  overclocked: boolean;
  usedChanceStep: boolean;
  staggered: boolean;
  crippledWeapon: boolean;
  crippledLegs: boolean;
  pilot?: Pilot;
  frameId?: string;
  weapons: WeaponDef[];
  ammoLeft: Record<string, number>;
  canOverclock: boolean;
  hasSalvageChip: boolean;
  hasRam?: boolean;
  cmdRadius?: number;
  totalCost: number;
  skills: PilotSkillId[];
  skillUsesLeft: Record<string, number>;
  activeSkills: {
    lockon?: boolean;
    valor?: boolean;
    accel?: boolean;
    ironwall?: boolean;
    snipe?: boolean;
    salvage?: boolean;
  };
}

export interface TacticalState {
  cols: number;
  rows: number;
  env: EnvironmentType;
  objective?: BattleObjective;
  turn: number;
  phase: 'player' | 'enemy';
  sandstormActive: boolean;
  tiles: HexTile[];
  units: CombatUnit[];
  selectedUid: string | null;
  selectedWeaponId: string | null;
  aimMode: AimMode;
  logs: string[];
  salvagedParts: SalvagedPart[];
  capturedPilots: string[];
  capturedPilotObjs: Pilot[];
  capturedWarshipName?: string;
  finished: boolean;
  victory: boolean;
}

// Offset (odd-r) to cube coordinates
export function offsetToCube(col: number, row: number) {
  const x = col - ((row - (row & 1)) >> 1);
  const z = row;
  const y = -x - z;
  return { x, y, z };
}

export function hexDistance(c1: number, r1: number, c2: number, r2: number): number {
  const a = offsetToCube(c1, r1);
  const b = offsetToCube(c2, r2);
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.z - b.z));
}

export function getNeighbors(col: number, row: number, cols: number, rows: number) {
  const odd = row & 1;
  const dirs = odd
    ? [
        [1, 0],
        [1, -1],
        [0, -1],
        [-1, 0],
        [0, 1],
        [1, 1],
      ]
    : [
        [1, 0],
        [0, -1],
        [-1, -1],
        [-1, 0],
        [-1, 1],
        [0, 1],
      ];
  return dirs
    .map(([dc, dr]) => ({ col: col + dc, row: row + dr }))
    .filter((p) => p.col >= 0 && p.col < cols && p.row >= 0 && p.row < rows);
}

export function getReachableHexes(state: TacticalState, unit: CombatUnit): Set<string> {
  const maxMove = unit.crippledLegs
    ? 1
    : unit.move + (unit.overclocked ? 2 : 0) + (unit.activeSkills?.accel ? 2 : 0);
  const visited = new Map<string, number>();
  const startKey = `${unit.col},${unit.row}`;
  visited.set(startKey, 0);
  const queue: Array<{ col: number; row: number; dist: number }> = [{ col: unit.col, row: unit.row, dist: 0 }];

  const occupied = new Set(
    state.units.filter((u) => u.hp > 0 && u.uid !== unit.uid).map((u) => `${u.col},${u.row}`)
  );

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr.dist >= maxMove) continue;
    for (const nb of getNeighbors(curr.col, curr.row, state.cols, state.rows)) {
      const k = `${nb.col},${nb.row}`;
      if (occupied.has(k)) continue;
      const tile = state.tiles.find((t) => t.col === nb.col && t.row === nb.row);
      if (!tile || tile.terrain === 'obstacle') continue;
      const stepCost = tile.terrain === 'high' && !unit.isWarship ? 1 : 1;
      const nd = curr.dist + stepCost;
      if (nd <= maxMove && (!visited.has(k) || visited.get(k)! > nd)) {
        visited.set(k, nd);
        queue.push({ col: nb.col, row: nb.row, dist: nd });
      }
    }
  }
  visited.delete(startKey);
  return new Set(visited.keys());
}

function buildMechCombatUnit(
  m: MechUnit,
  pilot: Pilot | undefined,
  side: 'player' | 'enemy',
  col: number,
  row: number,
  env: EnvironmentType
): CombatUnit {
  const stats = calcMechStats(m.loadout);
  const mainW = getWeapon(m.loadout.mainWeaponId);
  const subW = getWeapon(m.loadout.subWeaponId);
  const shdW = getWeapon(m.loadout.shoulderWeaponId);
  const weapons = [mainW, subW, shdW].filter((w) => w.power > 0);
  const ammoLeft: Record<string, number> = {};
  const hasAmmoDrum = m.loadout.shoulderWeaponId === 'shd_ammo_drum';
  for (const w of weapons) {
    ammoLeft[w.id] = w.ammo === 0 ? 99 : Math.round(w.ammo * (hasAmmoDrum ? 1.5 : 1));
  }

  const gradeMod = GRADE_MOD[stats.grades[env]];
  const canOverclock =
    (pilot?.neuralTier ?? 0) >= 2 || m.loadout.chipIds.includes('chip_overclock') || m.loadout.frameId === 'frm_asura';

  const unitSkills: PilotSkillId[] = pilot?.skills ?? ['sk_lockon'];
  const skillUsesLeft: Record<string, number> = {};
  for (const sid of unitSkills) {
    skillUsesLeft[sid] = getPilotSkill(sid)?.usesPerBattle ?? 1;
  }

  return {
    uid: `${side}_${m.id}`,
    sourceId: m.id,
    name: m.name,
    side,
    isWarship: false,
    col,
    row,
    hp: m.currentHp,
    maxHp: m.maxHp,
    armor: Math.round(stats.armor * gradeMod),
    nla: stats.nla,
    maxNla: stats.nla,
    move: stats.move,
    evade: Math.round(stats.evade * gradeMod),
    weight: stats.weight,
    will: 100,
    hasMoved: false,
    hasActed: false,
    movedDist: 0,
    overclocked: false,
    usedChanceStep: false,
    staggered: false,
    crippledWeapon: false,
    crippledLegs: false,
    pilot,
    frameId: m.loadout.frameId,
    weapons,
    ammoLeft,
    canOverclock,
    hasSalvageChip: m.loadout.chipIds.includes('chip_salvage_os'),
    totalCost: stats.totalCreditsCost,
    skills: unitSkills,
    skillUsesLeft,
    activeSkills: {},
  };
}

export function createTacticalBattle(
  ctx: BattleContext,
  playerFleet: Fleet,
  allMechs: MechUnit[],
  allPilots: Pilot[]
): TacticalState {
  const cols = 11;
  const rows = 7;
  const tiles: HexTile[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let terrain: HexTerrain = 'plain';
      const isCenter = c >= 3 && c <= 7;
      if (isCenter) {
        const hash = (c * 17 + r * 31 + ctx.nodeId.charCodeAt(2)) % 11;
        const surface = ctx.surfaceTerrain;
        if (surface === 'canyon' || surface === 'highland' || surface === 'volcanic') {
          if (hash <= 2) terrain = 'obstacle';
          else if (hash <= 5) terrain = 'high';
          else if (hash === 6) terrain = 'cover';
        } else if (surface === 'ice' || surface === 'salt' || surface === 'crater') {
          if (hash <= 1) terrain = 'obstacle';
          else if (hash <= 5) terrain = 'cover';
        } else if (ctx.env === 'asteroid') {
          if (hash <= 2) terrain = 'obstacle';
          else if (hash <= 5) terrain = 'cover';
        } else if (ctx.env === 'mars') {
          if (hash <= 1) terrain = 'obstacle';
          else if (hash <= 3) terrain = 'high';
          else if (hash === 4) terrain = 'cover';
        } else {
          if (hash === 0) terrain = 'obstacle';
          else if (hash <= 2) terrain = 'cover';
        }
      }
      tiles.push({ col: c, row: r, terrain });
    }
  }

  const units: CombatUnit[] = [];

  // Player Warship
  const pShipCls = getWarshipClass(playerFleet.warship.classId);
  const pCaptain = allPilots.find((p) => p.id === playerFleet.warship.captainId);
  const shipCannon: WeaponDef = {
    id: 'w_ship_main',
    name: '旗舰主炮齐射',
    slot: 'main',
    damageType: 'kinetic',
    rangeMin: pShipCls.cannonRangeMin,
    rangeMax: pShipCls.cannonRangeMax,
    power: pShipCls.cannonPower,
    accuracy: 8,
    pierce: 0.45,
    nlaStrip: 25,
    knockback: 0,
    ammo: 8,
    outputCost: 0,
    weight: 0,
    costCredits: 0,
    costAlloy: 0,
  };
  const shipRam: WeaponDef = {
    id: 'w_ship_ram',
    name: '舰首撞角冲撞',
    slot: 'sub',
    damageType: 'blunt',
    rangeMin: 1,
    rangeMax: 1,
    power: 580,
    accuracy: 15,
    pierce: 0.8,
    nlaStrip: 50,
    knockback: 1,
    ammo: 0,
    outputCost: 0,
    weight: 0,
    costCredits: 0,
    costAlloy: 0,
    special: '撞晕敌舰/击退重创',
  };

  units.push({
    uid: `player_${playerFleet.warship.id}`,
    sourceId: playerFleet.warship.id,
    name: playerFleet.warship.name,
    side: 'player',
    isWarship: true,
    col: 0,
    row: 3,
    hp: playerFleet.warship.currentHp,
    maxHp: playerFleet.warship.maxHp,
    armor: pShipCls.armor,
    nla: 35,
    maxNla: 35,
    move: pShipCls.move,
    evade: 0,
    weight: 180,
    will: 105,
    hasMoved: false,
    hasActed: false,
    movedDist: 0,
    overclocked: false,
    usedChanceStep: false,
    staggered: false,
    crippledWeapon: false,
    crippledLegs: false,
    pilot: pCaptain,
    weapons: playerFleet.warship.modules.hasRam ? [shipCannon, shipRam] : [shipCannon],
    ammoLeft: { w_ship_main: 8, w_ship_ram: 99 },
    canOverclock: false,
    hasSalvageChip: playerFleet.warship.modules.hasSalvageClaw,
    hasRam: playerFleet.warship.modules.hasRam,
    cmdRadius: pShipCls.cmdRadius,
    totalCost: pShipCls.costCredits,
    skills: pCaptain?.skills ?? ['sk_command', 'sk_ironwall'],
    skillUsesLeft: Object.fromEntries(
      (pCaptain?.skills ?? ['sk_command', 'sk_ironwall']).map((sid) => [sid, getPilotSkill(sid)?.usesPerBattle ?? 1])
    ),
    activeSkills: {},
  });

  // Player Mechs (12 non-overlapping hexes to support Cruisers & Base Defense garrisons)
  const pMechs = allMechs.filter((m) => playerFleet.mechIds.includes(m.id));
  const pSpots = [
    [2, 2],
    [2, 4],
    [1, 1],
    [1, 5],
    [2, 3],
    [1, 2],
    [1, 4],
    [2, 1],
    [2, 5],
    [0, 1],
    [0, 5],
    [1, 3],
  ];
  const lowSupply = playerFleet.supply < 30;
  pMechs.forEach((m, i) => {
    const [col, row] = pSpots[i % pSpots.length];
    const pilot = allPilots.find((p) => p.id === m.pilotId);
    const unit = buildMechCombatUnit(m, pilot, 'player', col, row, ctx.env);
    if (lowSupply) {
      unit.will = Math.max(75, unit.will - 20);
      Object.keys(unit.ammoLeft).forEach((k) => {
        unit.ammoLeft[k] = Math.max(1, Math.floor(unit.ammoLeft[k] * 0.5));
      });
    }
    units.push(unit);
  });

  // Enemy Warship
  if (ctx.enemyWarship) {
    const eCls = getWarshipClass(ctx.enemyWarship.classId);
    const eCannon: WeaponDef = {
      id: 'w_eship_main',
      name: '敌舰主炮',
      slot: 'main',
      damageType: 'kinetic',
      rangeMin: eCls.cannonRangeMin,
      rangeMax: eCls.cannonRangeMax,
      power: eCls.cannonPower,
      accuracy: 4,
      pierce: 0.4,
      nlaStrip: 20,
      ammo: 8,
      outputCost: 0,
      weight: 0,
      costCredits: 0,
      costAlloy: 0,
    };
    units.push({
      uid: `enemy_${ctx.enemyWarship.id}`,
      sourceId: ctx.enemyWarship.id,
      name: ctx.enemyWarship.name,
      side: 'enemy',
      isWarship: true,
      col: 10,
      row: 3,
      hp: ctx.enemyWarship.currentHp,
      maxHp: ctx.enemyWarship.maxHp,
      armor: eCls.armor,
      nla: 30,
      maxNla: 30,
      move: eCls.move,
      evade: 0,
      weight: 180,
      will: 100,
      hasMoved: false,
      hasActed: false,
      movedDist: 0,
      overclocked: false,
      usedChanceStep: false,
      staggered: false,
      crippledWeapon: false,
      crippledLegs: false,
      weapons: [eCannon],
      ammoLeft: { w_eship_main: 8 },
      canOverclock: false,
      hasSalvageChip: false,
      cmdRadius: eCls.cmdRadius,
      totalCost: eCls.costCredits,
      skills: [],
      skillUsesLeft: {},
      activeSkills: {},
    });
  }

  // Enemy Mechs
  const eSpots = [
    [8, 2],
    [8, 4],
    [9, 1],
    [9, 5],
    [8, 3],
    [9, 2],
    [9, 4],
    [8, 1],
  ];
  ctx.enemyMechs.forEach((m, i) => {
    const [col, row] = eSpots[i % eSpots.length];
    const pilot = ctx.enemyPilots.find((p) => p.id === m.pilotId);
    units.push(buildMechCombatUnit(m, pilot, 'enemy', col, row, ctx.env));
  });

  const firstUnit = units.find((u) => u.side === 'player' && !u.isWarship) ?? units[0];

  return {
    cols,
    rows,
    env: ctx.env,
    objective: ctx.objective,
    turn: 1,
    phase: 'player',
    sandstormActive: false,
    tiles,
    units,
    selectedUid: firstUnit?.uid ?? null,
    selectedWeaponId: firstUnit?.weapons[0]?.id ?? null,
    aimMode: 'normal',
    logs: [
      `⚔️ 战棋部署完毕！环境：${ctx.env === 'mars' ? '火星地表' : ctx.env === 'orbit' ? '轨道真空' : '小行星碎石带'}。`,
      '提示：先用导弹/重锤剥落敌方 NLA 镀层；近战直线冲锋可击退撞墙造成额外伤害！靠近我方母舰可执行【返舰补给】。',
    ],
    salvagedParts: [],
    capturedPilots: [],
    capturedPilotObjs: [],
    finished: false,
    victory: false,
  };
}

export function activatePilotSkill(state: TacticalState, unitUid: string, skillId: PilotSkillId): TacticalState {
  const next = structuredClone(state);
  const unit = next.units.find((u) => u.uid === unitUid && u.hp > 0);
  const def = getPilotSkill(skillId);
  if (!unit || !def) return next;
  if ((unit.skillUsesLeft[skillId] ?? 0) <= 0) return next;

  unit.skillUsesLeft[skillId] = (unit.skillUsesLeft[skillId] ?? 1) - 1;

  switch (skillId) {
    case 'sk_lockon':
      unit.activeSkills.lockon = true;
      break;
    case 'sk_valor':
      unit.activeSkills.valor = true;
      break;
    case 'sk_accel':
      unit.activeSkills.accel = true;
      break;
    case 'sk_ironwall':
      unit.activeSkills.ironwall = true;
      unit.nla = Math.min(unit.maxNla, unit.nla + 20);
      break;
    case 'sk_snipe':
      unit.activeSkills.snipe = true;
      break;
    case 'sk_salvage':
      unit.activeSkills.salvage = true;
      break;
    case 'sk_command':
      next.units
        .filter((u) => u.side === unit.side && u.hp > 0)
        .forEach((u) => {
          u.will = Math.min(150, u.will + 15);
        });
      break;
    case 'sk_asura':
      unit.overclocked = true;
      unit.activeSkills.valor = true;
      unit.activeSkills.accel = true;
      unit.will = Math.min(150, unit.will + 25);
      unit.hp = Math.max(1, unit.hp - Math.round(unit.maxHp * 0.1));
      break;
  }

  next.logs.unshift(`✨ 【机师技能】${unit.pilot?.name ?? unit.name} 发动《${def.icon} ${def.name}》！（${def.shortDesc}）`);
  return next;
}

export interface AttackPreview {
  hitChance: number;
  expectedDamage: number;
  nlaStrip: number;
  flanked: boolean;
  chargeBonusPct: number;
  willKnockback: boolean;
  knockbackSlam: boolean;
  salvageRate: number;
}

export function previewAttack(
  state: TacticalState,
  attacker: CombatUnit,
  target: CombatUnit,
  weapon: WeaponDef,
  aimMode: AimMode
): AttackPreview {
  const atkStat =
    weapon.damageType === 'blunt' || weapon.damageType === 'pierce'
      ? attacker.pilot?.melee ?? 60
      : attacker.pilot?.ranged ?? 60;
  const defReflex = target.pilot?.reflex ?? 55;

  const targetTile = state.tiles.find((t) => t.col === target.col && t.row === target.row);
  const attackerTile = state.tiles.find((t) => t.col === attacker.col && t.row === attacker.row);
  const coverEvade = targetTile?.terrain === 'cover' ? 15 : 0;
  const highBonus = attackerTile?.terrain === 'high' && targetTile?.terrain !== 'high' ? 10 : 0;
  const sandPenalty = state.sandstormActive && weapon.rangeMax >= 2 ? -20 : 0;

  // Command aura from friendly warship
  const friendlyShip = state.units.find((u) => u.side === attacker.side && u.isWarship && u.hp > 0);
  const inAura =
    friendlyShip &&
    hexDistance(attacker.col, attacker.row, friendlyShip.col, friendlyShip.row) <= (friendlyShip.cmdRadius ?? 4);

  // Flanking check (another friendly adjacent to target)
  const flanked = state.units.some(
    (u) =>
      u.side === attacker.side &&
      u.uid !== attacker.uid &&
      u.hp > 0 &&
      hexDistance(u.col, u.row, target.col, target.row) === 1
  );

  const aimPenalty =
    aimMode === 'limb' ? (attacker.hasSalvageChip ? -7 : -15) : aimMode === 'emp' ? -20 : aimMode === 'overkill' ? 5 : 0;
  const crippledPen = attacker.crippledWeapon ? -20 : 0;

  const rawHit =
    78 +
    weapon.accuracy +
    (atkStat - defReflex) * 0.55 -
    (target.staggered ? 0 : target.evade + coverEvade) +
    highBonus +
    sandPenalty +
    (inAura ? 8 : 0) +
    (flanked ? 15 : 0) +
    (attacker.activeSkills?.lockon ? 35 : 0) +
    aimPenalty +
    crippledPen;

  const hitChance = Math.max(12, Math.min(99, Math.round(rawHit)));

  // Momentum charge bonus for melee
  const isMelee = weapon.damageType === 'blunt' || weapon.damageType === 'pierce';
  const chargeBonusPct =
    isMelee && attacker.movedDist >= 2
      ? attacker.movedDist * (attacker.frameId === 'frm_asura' ? 12 : 8)
      : 0;

  const willMod = 1 + ((attacker.will - 100) / 10) * 0.05;
  const overclockMod = attacker.overclocked ? 1.3 : 1.0;
  const valorMod = attacker.activeSkills?.valor ? 1.45 : 1.0;
  const ironwallTargetMod = target.activeSkills?.ironwall ? 0.55 : 1.0;
  const aimDmgMod = aimMode === 'limb' ? 0.85 : aimMode === 'emp' ? 0.72 : aimMode === 'overkill' ? 1.25 : 1.0;
  const crippledDmg = attacker.crippledWeapon ? 0.7 : 1.0;
  const nlaExposedMod = target.nla <= 30 ? 1.2 : 1.0;

  const effAtk =
    weapon.power *
    (1 + atkStat / 165) *
    willMod *
    overclockMod *
    valorMod *
    (1 + chargeBonusPct / 100) *
    aimDmgMod *
    crippledDmg *
    nlaExposedMod;

  let dmg = 20;
  if (weapon.damageType === 'beam') {
    dmg = Math.max(25, effAtk * (1 - target.nla / 100) - target.armor * 0.35);
  } else if (weapon.damageType === 'blunt' || weapon.damageType === 'pierce') {
    const weightBonus = weapon.damageType === 'blunt' ? attacker.weight * 1.1 : 0;
    dmg = Math.max(30, effAtk + weightBonus - target.armor * (1 - weapon.pierce) * 0.72);
  } else {
    dmg = Math.max(20, effAtk - target.armor * (1 - weapon.pierce));
  }
  dmg = Math.max(15, dmg * ironwallTargetMod);

  const willKnockback = Boolean(weapon.knockback && weapon.knockback > 0 && !target.isWarship);
  let knockbackSlam = false;
  if (willKnockback) {
    const pushDest = computeKnockbackTile(state, attacker.col, attacker.row, target.col, target.row);
    knockbackSlam = pushDest.slam;
  }

  const baseSalvage = aimMode === 'emp' ? 70 : aimMode === 'limb' ? 55 : aimMode === 'overkill' ? 0 : 22;
  const salvageRate = Math.min(
    98,
    baseSalvage +
      (weapon.partBreakBonus ?? 0) +
      (weapon.captureBonus ?? 0) +
      (attacker.hasSalvageChip ? 20 : 0) +
      (attacker.activeSkills?.salvage ? 35 : 0)
  );

  return {
    hitChance,
    expectedDamage: Math.round(dmg),
    nlaStrip: weapon.nlaStrip,
    flanked,
    chargeBonusPct,
    willKnockback,
    knockbackSlam,
    salvageRate,
  };
}

function computeKnockbackTile(
  state: TacticalState,
  fromCol: number,
  fromRow: number,
  targetCol: number,
  targetRow: number
): { col: number; row: number; slam: boolean } {
  const nbs = getNeighbors(targetCol, targetRow, state.cols, state.rows);
  let best = { col: targetCol, row: targetRow };
  let maxDist = hexDistance(fromCol, fromRow, targetCol, targetRow);
  for (const nb of nbs) {
    const d = hexDistance(fromCol, fromRow, nb.col, nb.row);
    if (d > maxDist) {
      maxDist = d;
      best = nb;
    }
  }
  if (best.col === targetCol && best.row === targetRow) {
    return { col: targetCol, row: targetRow, slam: true };
  }
  const tile = state.tiles.find((t) => t.col === best.col && t.row === best.row);
  const blocked =
    !tile ||
    tile.terrain === 'obstacle' ||
    state.units.some((u) => u.hp > 0 && u.col === best.col && u.row === best.row);

  if (blocked) {
    return { col: targetCol, row: targetRow, slam: true };
  }
  return { col: best.col, row: best.row, slam: false };
}

export function executeAttack(
  state: TacticalState,
  attackerUid: string,
  targetUid: string,
  weaponId: string,
  aimMode: AimMode
): TacticalState {
  const next = structuredClone(state);
  const attacker = next.units.find((u) => u.uid === attackerUid);
  const target = next.units.find((u) => u.uid === targetUid);
  if (!attacker || !target || attacker.hp <= 0 || target.hp <= 0) return next;
  const weapon = attacker.weapons.find((w) => w.id === weaponId) ?? attacker.weapons[0];
  if (!weapon) return next;

  const prev = previewAttack(next, attacker, target, weapon, aimMode);
  if (weapon.ammo > 0) {
    attacker.ammoLeft[weapon.id] = Math.max(0, (attacker.ammoLeft[weapon.id] ?? 1) - 1);
  }

  const hitRoll = Math.random() * 100;
  if (hitRoll <= prev.hitChance) {
    const critChance = (prev.flanked ? 25 : 10) + (attacker.frameId === 'frm_asura' ? 15 : 0);
    const isCrit = Math.random() * 100 <= critChance;
    let totalDmg = Math.round(prev.expectedDamage * (isCrit ? 1.4 : 1));

    target.nla = Math.max(0, target.nla - prev.nlaStrip);
    target.hp = Math.max(0, target.hp - totalDmg);
    attacker.will = Math.min(150, attacker.will + 5);
    target.will = Math.min(150, target.will + 3);

    let msg = `${attacker.side === 'player' ? '🔥' : '💥'} 【${attacker.name}】使用《${weapon.name}》命中【${
      target.name
    }】造成 ${totalDmg} 伤害${isCrit ? '（暴击！）' : ''}`;
    if (prev.nlaStrip >= 15) msg += `，剥落 ${prev.nlaStrip}% NLA 镀层`;

    // Knockback & slam!
    if (prev.willKnockback && target.hp > 0) {
      const kb = computeKnockbackTile(next, attacker.col, attacker.row, target.col, target.row);
      if (kb.slam) {
        const slamDmg = 145;
        target.hp = Math.max(0, target.hp - slamDmg);
        target.staggered = true;
        msg += `！💥 击退撞墙追加 ${slamDmg} 撞击真伤并陷入【失衡】`;
      } else {
        target.col = kb.col;
        target.row = kb.row;
        msg += `，将其暴力击退 1 格`;
      }
    }

    // Cripple effects
    if (target.hp > 0 && aimMode === 'limb' && Math.random() < 0.65) {
      target.crippledWeapon = true;
      msg += `，敌机【武装损毁】`;
    }
    if (target.hp > 0 && aimMode === 'emp' && Math.random() < 0.7) {
      target.crippledLegs = true;
      target.staggered = true;
      msg += `，敌机【推进瘫痪+震荡】`;
    }

    next.logs.unshift(msg + '！');

    // Kill check + Salvage + Chance Step (再动!)
    if (target.hp <= 0) {
      attacker.will = Math.min(150, attacker.will + 14);
      next.logs.unshift(`☠️ 【${target.name}】被击破！`);
      if (attacker.side === 'player' && !target.isWarship) {
        if (Math.random() * 100 <= prev.salvageRate) {
          const part = rollRandomSalvagePart(2, aimMode === 'emp' || aimMode === 'limb');
          next.salvagedParts.push(part);
          next.logs.unshift(`🔧 战场精准打捞！回收【${part.name}（${part.condition === 'intact' ? '完整' : '受损'}）】！`);
        }
        const capProb =
          (aimMode === 'emp' ? 0.72 : target.pilot?.role === 'ace' ? 0.32 : 0.16) +
          (attacker.activeSkills?.salvage ? 0.25 : 0);
        if (target.pilot && Math.random() < capProb) {
          next.capturedPilots.push(target.pilot.name);
          next.capturedPilotObjs.push(structuredClone(target.pilot));
          next.logs.unshift(`⛓️ 成功活捉敌方机师【${target.pilot.name}】，已押入俘虏营（可招降）！`);
        }
      }

      // Chance step for Asura / Overclocked ace
      if (
        attacker.side === 'player' &&
        !attacker.usedChanceStep &&
        (attacker.frameId === 'frm_asura' || attacker.overclocked)
      ) {
        attacker.usedChanceStep = true;
        attacker.hasMoved = false;
        attacker.hasActed = false;
        next.logs.unshift(`⚡ 【双炉突贯再动】${attacker.name} 击破强敌，获得额外行动机会！`);
        checkBattleEnd(next);
        return next;
      }
    }
  } else {
    next.logs.unshift(`💨 【${attacker.name}】攻击【${target.name}】被极限回避（命中率 ${prev.hitChance}%）！`);
  }

  attacker.hasActed = true;
  attacker.hasMoved = true;
  checkBattleEnd(next);
  return next;
}

export function performDockResupply(state: TacticalState, unitUid: string): TacticalState {
  const next = structuredClone(state);
  const unit = next.units.find((u) => u.uid === unitUid);
  const ship = next.units.find((u) => u.side === 'player' && u.isWarship && u.hp > 0);
  if (!unit || !ship || unit.isWarship) return next;
  if (hexDistance(unit.col, unit.row, ship.col, ship.row) > 1) return next;

  const heal = Math.round(unit.maxHp * 0.4);
  unit.hp = Math.min(unit.maxHp, unit.hp + heal);
  unit.nla = unit.maxNla;
  unit.crippledLegs = false;
  unit.crippledWeapon = false;
  unit.weapons.forEach((w) => {
    unit.ammoLeft[w.id] = w.ammo === 0 ? 99 : w.ammo;
  });
  unit.hasMoved = true;
  unit.hasActed = true;
  next.logs.unshift(`🛠️ 【${unit.name}】返舰紧急焊补！恢复 ${heal} HP，镀层与实弹全部补满。`);
  return next;
}

export function performBoardEnemyShip(state: TacticalState, unitUid: string): TacticalState {
  const next = structuredClone(state);
  const unit = next.units.find((u) => u.uid === unitUid);
  const eShip = next.units.find((u) => u.side === 'enemy' && u.isWarship && u.hp > 0);
  if (!unit || !eShip || hexDistance(unit.col, unit.row, eShip.col, eShip.row) > 1) return next;
  if (eShip.hp > eShip.maxHp * 0.45) return next;

  eShip.hp = 0;
  next.capturedWarshipName = eShip.name;
  next.salvagedParts.push(rollRandomSalvagePart(3, true));
  next.logs.unshift(`🏴‍☠️ 【跳帮夺舰成功！】${unit.name} 强行突入【${eShip.name}】舰桥，敌舰全员投降，缴获整舰物资与 T3 稀缺零件！`);
  unit.hasActed = true;
  unit.hasMoved = true;
  checkBattleEnd(next);
  return next;
}

export function runEnemyPhase(state: TacticalState): TacticalState {
  let next = structuredClone(state);
  if (next.finished) return next;

  const enemies = next.units.filter((u) => u.side === 'enemy' && u.hp > 0);
  for (const enemy of enemies) {
    const liveEnemy = next.units.find((u) => u.uid === enemy.uid);
    if (!liveEnemy || liveEnemy.hp <= 0) continue;

    const players = next.units.filter((u) => u.side === 'player' && u.hp > 0);
    if (players.length === 0) break;

    // Pick closest target
    players.sort(
      (a, b) =>
        hexDistance(liveEnemy.col, liveEnemy.row, a.col, a.row) -
        hexDistance(liveEnemy.col, liveEnemy.row, b.col, b.row)
    );
    const target = players[0];
    const mainW = liveEnemy.weapons[0];
    if (!mainW) continue;

    let dist = hexDistance(liveEnemy.col, liveEnemy.row, target.col, target.row);
    // Move closer if out of range
    if (dist > mainW.rangeMax || dist < mainW.rangeMin) {
      const reach = Array.from(getReachableHexes(next, liveEnemy));
      let bestSpot: { col: number; row: number; score: number } | null = null;
      for (const k of reach) {
        const [c, r] = k.split(',').map(Number);
        const d = hexDistance(c, r, target.col, target.row);
        const ideal = Math.abs(d - mainW.rangeMax);
        const score = -ideal * 10 - d;
        if (!bestSpot || score > bestSpot.score) {
          bestSpot = { col: c, row: r, score };
        }
      }
      if (bestSpot) {
        liveEnemy.movedDist = hexDistance(liveEnemy.col, liveEnemy.row, bestSpot.col, bestSpot.row);
        liveEnemy.col = bestSpot.col;
        liveEnemy.row = bestSpot.row;
      }
    }

    // Try attack with any weapon in range
    const usableW = liveEnemy.weapons.find((w) => {
      const d = hexDistance(liveEnemy.col, liveEnemy.row, target.col, target.row);
      return d >= w.rangeMin && d <= w.rangeMax && (liveEnemy.ammoLeft[w.id] ?? 1) > 0;
    });
    if (usableW) {
      next = executeAttack(next, liveEnemy.uid, target.uid, usableW.id, 'normal');
      if (next.finished) return next;
    }
  }

  // Start next player turn
  next.turn += 1;
  next.phase = 'player';
  next.sandstormActive = next.env === 'mars' && next.turn % 3 === 0;
  if (next.sandstormActive) {
    next.logs.unshift(`🌪️ 【火星沙尘暴】红尘席卷战场！本回合所有远程射击命中 -20%，近战突脸最佳时机！`);
  }

  for (const u of next.units) {
    u.hasMoved = false;
    u.hasActed = false;
    u.movedDist = 0;
    u.usedChanceStep = false;
    u.overclocked = false;
    u.staggered = false;
    u.activeSkills = {};
  }

  checkBattleEnd(next);
  return next;
}

function checkBattleEnd(state: TacticalState) {
  const enemiesAlive = state.units.filter((u) => u.side === 'enemy' && u.hp > 0);
  const playersAlive = state.units.filter((u) => u.side === 'player' && u.hp > 0);
  const enemyWarshipAlive = enemiesAlive.some((u) => u.isWarship);
  if (state.objective === 'defense' && playersAlive.length > 0 && state.turn >= 5) {
    state.finished = true;
    state.victory = true;
    state.logs.unshift(`🛡️ 防守目标达成！我方坚持到第 ${state.turn} 回合，敌军攻势被迫瓦解。`);
  } else if (state.objective === 'escort' && playersAlive.length > 0 && state.turn >= 4) {
    state.finished = true;
    state.victory = true;
    state.logs.unshift(`🚚 护航目标达成！商队已脱离危险区，我方坚持到第 ${state.turn} 回合。`);
  } else if (state.objective === 'capture' && playersAlive.length > 0 && !enemyWarshipAlive && state.turn >= 2) {
    state.finished = true;
    state.victory = true;
    state.logs.unshift('🏴 夺取目标达成！要塞指挥舰失去战斗力，守军接受停火。');
  } else if (state.objective === 'intercept' && !enemyWarshipAlive && enemiesAlive.length > 0) {
    state.finished = true;
    state.victory = true;
    state.logs.unshift('🎯 拦截目标已击破！敌方旗舰失去指挥，残余编队被迫撤退。');
  } else if (enemiesAlive.length === 0) {
    state.finished = true;
    state.victory = true;
    state.logs.unshift(`🏆 战斗大捷！敌方舰队已全灭或投降！`);
  } else if (playersAlive.length === 0) {
    state.finished = true;
    state.victory = false;
    state.logs.unshift(`💀 我方编队失去战斗力，被迫全线撤退……`);
  }
}

export function buildManualBattleResult(
  ctx: BattleContext,
  tState: TacticalState,
  playerFleet: Fleet,
  allMechs: MechUnit[]
): BattleResult {
  const pMechs = allMechs.filter((m) => playerFleet.mechIds.includes(m.id));
  let repairCreditsCost = 0;

  const snapshots = pMechs.map((m) => {
    const cu = tState.units.find((u) => u.sourceId === m.id);
    const hpAfter = cu ? Math.max(Math.round(m.maxHp * 0.1), cu.hp) : Math.round(m.maxHp * 0.1);
    const dmg = Math.max(0, m.currentHp - hpAfter);
    const stats = calcMechStats(m.loadout);
    const frm = getFrame(m.loadout.frameId);
    const discount = frm.id === 'frm_worker' ? 0.6 : 1.0;
    repairCreditsCost += Math.round((dmg / m.maxHp) * stats.totalCreditsCost * 0.16 * discount);
    return {
      id: m.id,
      name: m.name,
      hpBefore: m.currentHp,
      hpAfter,
      maxHp: m.maxHp,
    };
  });

  const pShip = tState.units.find((u) => u.side === 'player' && u.isWarship);
  const playerShipHpAfter = pShip ? Math.max(Math.round(pShip.maxHp * 0.15), pShip.hp) : Math.round(playerFleet.warship.maxHp * 0.2);

  return {
    victory: tState.victory,
    method: 'manual',
    title: ctx.title,
    logs: tState.logs.slice(0, 12),
    playerMechSnapshots: snapshots,
    playerShipHpAfter,
    repairCreditsCost,
    lootCredits: tState.victory ? ctx.rewardCredits + (tState.capturedWarshipName ? 15000 : 0) : 0,
    lootAlloy: tState.victory ? ctx.rewardAlloy + ctx.enemyMechs.length * 14 : 0,
    salvagedParts: tState.victory ? tState.salvagedParts : [],
    capturedPilots: tState.victory ? tState.capturedPilots : [],
    capturedPilotObjs: tState.victory ? tState.capturedPilotObjs : [],
    capturedNodeId: tState.victory && ctx.kind === 'node_assault' ? ctx.nodeId : undefined,
    capturedWarshipName: tState.capturedWarshipName,
  };
}
