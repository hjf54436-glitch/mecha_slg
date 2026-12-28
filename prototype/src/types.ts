export type EnvironmentType = 'mars' | 'orbit' | 'asteroid';
export type TerrainGrade = 'S' | 'A' | 'B' | 'C';
export type MarsRegionId =
  | 'red_ridge'
  | 'gray_valley'
  | 'dawn_basin'
  | 'north_mining'
  | 'tarsis_gate'
  | 'polar_ice'
  | 'west_wind'
  | 'eastern_salt';
export type SurfaceTerrain = 'plain' | 'canyon' | 'basin' | 'volcanic' | 'ice' | 'salt' | 'crater' | 'highland';
export type FactionStrategy = 'expand' | 'mine' | 'raid' | 'fortify' | 'trade';
export type DamageType = 'kinetic' | 'blunt' | 'pierce' | 'beam';
export type AimMode = 'normal' | 'limb' | 'emp' | 'overkill';
export type PilotSkillId =
  | 'sk_lockon'
  | 'sk_valor'
  | 'sk_accel'
  | 'sk_ironwall'
  | 'sk_snipe'
  | 'sk_salvage'
  | 'sk_command'
  | 'sk_asura';

export interface FrameDef {
  id: string;
  name: string;
  tier: 1 | 2 | 3 | 4;
  factionStyle: string;
  baseHp: number;
  maxOutput: number;
  maxWeight: number;
  chipSlots: number;
  maxNeuralTier: 0 | 1 | 2 | 3;
  costCredits: number;
  costAlloy: number;
  upkeep: number;
  traitName: string;
  traitDesc: string;
  massProducible: boolean;
  unlockByDefault?: boolean;
}

export interface ArmorDef {
  id: string;
  name: string;
  hpBonus: number;
  armor: number;
  nla: number; // 0-75 percentage
  weight: number;
  costCredits: number;
  costAlloy: number;
  special?: string;
}

export interface ThrusterDef {
  id: string;
  name: string;
  move: number;
  evade: number;
  fuel: number;
  outputCost: number;
  weight: number;
  grades: Record<EnvironmentType, TerrainGrade>;
  costCredits: number;
  costAlloy: number;
  special?: string;
}

export interface WeaponDef {
  id: string;
  name: string;
  slot: 'main' | 'sub' | 'shoulder';
  damageType: DamageType;
  rangeMin: number;
  rangeMax: number;
  power: number;
  accuracy: number;
  pierce: number; // 0-0.8
  nlaStrip: number; // strips target NLA% on hit
  knockback?: number;
  ammo: number; // 0 means infinite
  outputCost: number;
  weight: number;
  costCredits: number;
  costAlloy: number;
  armorBonus?: number; // for shields
  nlaBonus?: number;
  partBreakBonus?: number;
  captureBonus?: number;
  isForbidden?: boolean;
  special?: string;
}

export interface ChipDef {
  id: string;
  name: string;
  outputCost: number;
  costCredits: number;
  desc: string;
  effectKey:
    | 'overclock'
    | 'salvage'
    | 'adapter'
    | 'coolant'
    | 'link'
    | 'repair'
    | 'jam'
    | 'thruster'
    | 'cockpit'
    | 'aura';
}

export interface WarshipClassDef {
  id: string;
  name: string;
  mechCap: number;
  maxHp: number;
  armor: number;
  move: number;
  cmdRadius: number;
  cannonPower: number;
  cannonRangeMin: number;
  cannonRangeMax: number;
  costCredits: number;
  costAlloy: number;
  upkeep: number;
  hasRam?: boolean;
  hasSalvageClaw?: boolean;
  hasCatapult?: boolean;
}

export interface Pilot {
  id: string;
  name: string;
  factionId: string;
  role: 'commander' | 'ace' | 'tech' | 'officer' | 'grunt';
  level: number;
  xp: number;
  melee: number;
  ranged: number;
  reflex: number;
  command: number;
  tech: number;
  charm: number;
  neuralTier: 0 | 1 | 2 | 3;
  neuralFatigue: number; // 0-100
  loyalty: number; // 0-100
  traitName: string;
  traitDesc: string;
  skills?: PilotSkillId[];
  salary: number;
  injuredTurns: number;
  isDisabled?: boolean;
  isPrisonerOf?: string;
}

export interface MechLoadout {
  frameId: string;
  armorId: string;
  thrusterId: string;
  mainWeaponId: string;
  subWeaponId: string;
  shoulderWeaponId: string;
  chipIds: string[];
}

export interface MechUnit {
  id: string;
  name: string;
  factionId: string;
  isTemplateCopy: boolean;
  loadout: MechLoadout;
  pilotId?: string;
  currentHp: number;
  maxHp: number;
  nlaIntegrity: number; // 100 at start of battle
}

export interface MechTemplate {
  id: string;
  name: string;
  loadout: MechLoadout;
}

export interface WarshipUnit {
  id: string;
  name: string;
  classId: string;
  factionId: string;
  captainId?: string;
  currentHp: number;
  maxHp: number;
  modules: {
    hasRam: boolean;
    hasCatapult: boolean;
    hasSalvageClaw: boolean;
    hasAtmoDrop: boolean;
  };
}

export interface CargoLoot {
  credits: number;
  alloy: number;
  parts: SalvagedPart[];
}

export interface SalvagedPart {
  uid: string;
  partType: 'frame' | 'armor' | 'thruster' | 'weapon' | 'chip';
  partId: string;
  name: string;
  condition: 'intact' | 'damaged';
  repairCost: number;
}

export interface Fleet {
  id: string;
  name: string;
  factionId: string;
  nodeId: string;
  warship: WarshipUnit;
  mechIds: string[];
  supply: number; // 0-100
  cargo: CargoLoot;
  movedThisTurn: boolean;
  workingPoiId?: string;
  workTurnsLeft?: number;
}

export interface EnemyFleet {
  id: string;
  name: string;
  factionId: string;
  nodeId: string;
  power: number;
  stance: 'advance' | 'raid' | 'siege';
  targetNodeId?: string;
}

export interface FactionPact {
  firstFactionId: string;
  secondFactionId: string;
  type: 'trade' | 'military' | 'war';
  formedTurn: number;
  expiresTurn: number;
}

export interface StarNode {
  id: string;
  name: string;
  env: EnvironmentType;
  x: number; // 0-1000 SVG coord
  y: number; // 0-560 SVG coord
  ownerId: string | 'neutral';
  neighbors: string[];
  commerceLv: number;
  miningLv: number;
  industryLv: number;
  morale: number; // 0-100
  tariffRate: 0 | 15 | 30;
  facility?: string;
  garrisonPower: number;
  garrisonMechIds?: string[];
  buildings?: string[]; // up to 4 constructed base facilities
  turretUpgrades?: number; // max 3 turret reinforcements
  exploredThisTurn?: boolean;
  recruitedThisTurn?: boolean;
  conscriptCountThisTurn?: number;
  exploreCountThisTurn?: number;
  /** 三国志式地图层级，用来区分城市、关隘、遗迹与可争夺的小据点。 */
  nodeKind?: 'city' | 'fortress' | 'ruins' | 'outpost' | 'resource';
  /** 宏观战区归属，用于地图筛选、区域事件和势力 AI。 */
  regionId?: MarsRegionId;
  terrain?: SurfaceTerrain;
  strategicValue?: number;
  siegeTurns?: number;
  /** 无主据点驻扎的中立部队，击败后即可夺取节点。 */
  neutralUnit?: {
    name: string;
    power: number;
    badge: string;
  };
}

export type WildPoiType = 'salvage' | 'vein' | 'vault' | 'drop' | 'wreckage';

export interface WildPoi {
  id: string;
  name: string;
  type: WildPoiType;
  nodeId: string;
  turnsLeft: number;
  workRequired: number;
  guarded: boolean;
  guardPower: number;
  rewardCredits: number;
  rewardAlloy: number;
  rewardPartHint: string;
}

export interface Convoy {
  id: string;
  name: string;
  ownerId: string;
  route: string[];
  routeIndex: number;
  cargoCredits: number;
  cargoAlloy: number;
  escortPower: number;
}

export interface Faction {
  id: string;
  name: string;
  shortName: string;
  type: 'player' | 'pmc' | 'rebel' | 'syndicate' | 'corp' | 'directorate';
  color: string;
  credits: number;
  alloy: number;
  relation: number; // -100 to +100 with player
  isAllied: boolean;
  isVassal: boolean;
  vassalTurns: number;
  debtToPlayer: number;
  debtDefaults: number;
  aiStyle: string;
  strategyGoal?: FactionStrategy;
  strategyTargetNodeId?: string;
  strategyUpdatedTurn?: number;
  diplomaticStatus?: 'neutral' | 'truce' | 'war' | 'allied' | 'vassal';
  eliminated?: boolean;
  schemeCooldownUntil?: number;
}

export interface MercContract {
  id: string;
  employerId: string;
  title: string;
  desc: string;
  targetNodeId: string;
  targetFactionId: string;
  rewardCredits: number;
  rewardRenown: number;
  turnsLeft: number;
  accepted: boolean;
  chainId?: string;
  chainStep?: number;
}

export interface GameEventOption {
  label: string;
  hint: string;
  effectId: string;
}

export interface GameEvent {
  id: string;
  title: string;
  body: string;
  options: GameEventOption[];
}

export type BattleObjective = 'assault' | 'defense' | 'intercept' | 'salvage' | 'capture' | 'escort';

export interface AutoTactics {
  stance: 'cautious' | 'balanced' | 'aggressive';
  priority: 'flagship' | 'protect_ace' | 'salvage';
}

export interface BattleContext {
  id: string;
  title: string;
  env: EnvironmentType;
  surfaceTerrain?: SurfaceTerrain;
  nodeId: string;
  kind: 'node_assault' | 'wild_poi' | 'convoy_raid' | 'convoy_escort' | 'defense';
  objective?: BattleObjective;
  playerFleetId: string;
  enemyFactionId: string;
  enemyName: string;
  enemyWarship?: WarshipUnit;
  enemyMechs: MechUnit[];
  enemyPilots: Pilot[];
  poiId?: string;
  convoyId?: string;
  rewardCredits: number;
  rewardAlloy: number;
}

export interface BattleResult {
  victory: boolean;
  method: 'manual' | 'auto';
  title: string;
  logs: string[];
  playerMechSnapshots: Array<{ id: string; name: string; hpBefore: number; hpAfter: number; maxHp: number }>;
  playerShipHpAfter: number;
  repairCreditsCost: number;
  lootCredits: number;
  lootAlloy: number;
  salvagedParts: SalvagedPart[];
  capturedPilots: string[];
  capturedPilotObjs?: Pilot[];
  capturedNodeId?: string;
  capturedWarshipName?: string;
}

export interface GameState {
  year: number;
  month: number;
  xun: 1 | 2 | 3; // 上/中/下旬
  turn: number;
  chapterId?: string;
  chapterProgress?: number;
  chapterFlags?: string[];
  lastExpansionFactionId?: string;
  credits: number;
  alloy: number;
  supply: number;
  renown: number;
  infamy: number;
  debtToCorp: number;
  debtDueTurn: number;
  marketAlloyPrice: number; // dynamic credits per 1 alloy (80 - 210)
  marketTrend: 'surge' | 'normal' | 'crash';
  policyPoints: number;
  /** 每旬刷新，用于限制不消耗资源的运营指令。 */
  operationPoints?: number;
  operationPointsMax?: number;
  enactedPolicyIds: string[];
  recruitPool: Pilot[];
  factions: Faction[];
  factionRelations?: Record<string, Record<string, number>>;
  factionPacts?: FactionPact[];
  nodes: StarNode[];
  fleets: Fleet[];
  enemyFleets?: EnemyFleet[];
  mechs: MechUnit[];
  pilots: Pilot[];
  /** 驾驶员之间的战场羁绊，key 为排序后的 pilotId 组合，数值 0-5。 */
  pilotBonds?: Record<string, number>;
  templates: MechTemplate[];
  inventoryParts: SalvagedPart[];
  unlockedFrameIds: string[];
  wildPois: WildPoi[];
  convoys: Convoy[];
  contracts: MercContract[];
  logs: string[];
  activeEvent: GameEvent | null;
  triggeredEventIds: string[];
  pendingEncounter: {
    poi: WildPoi;
    rivalFactionId: string;
    playerFleetId: string;
  } | null;
  pendingBattle: BattleContext | null;
  lastBattleResult: BattleResult | null;
  bankruptcyMonths?: number;
  campaignOutcome?: {
    status: 'victory' | 'defeat';
    endingType: 'mars_unity' | 'council_fall' | 'trade_hegemony' | 'bankrupt' | 'eliminated';
    title: string;
    summary: string;
  } | null;
  lastTurnBrief?: {
    turn: number;
    dateStr: string;
    isMonthly: boolean;
    netCredits?: number;
    incomeAlloy?: number;
    highlights: string[];
  } | null;
}
