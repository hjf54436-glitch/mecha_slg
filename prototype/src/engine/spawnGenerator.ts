import { generateRecruitPool, INITIAL_CONTRACTS, INITIAL_CONVOYS, INITIAL_ENEMY_FLEETS, INITIAL_FACTION_RELATIONS, INITIAL_FACTIONS, INITIAL_MECHS, INITIAL_NODES, INITIAL_PILOTS, INITIAL_POIS, INITIAL_TEMPLATES } from '../data/world';
import { CAMPAIGN_BALANCE } from '../data/campaignBalance';
import { DEFAULT_CAMPAIGN_CHAPTER_ID } from '../data/campaignChapters';
import { calcMechStats, rollRandomSalvagePart } from './mechCalc';
import { EnvironmentType, GameState, MechUnit, SalvagedPart, StarNode } from '../types';

export type SpawnSizeTier = 'S' | 'M' | 'L';

export interface SpawnCandidate {
  id: string;
  seed: number;
  nodeId: string;
  nodeName: string;
  env: EnvironmentType;
  sizeTier: SpawnSizeTier;
  sizeLabel: string;
  archetypeTitle: string;
  archetypeDesc: string;
  // Balanced rolled values
  commerceLv: number;
  miningLv: number;
  industryLv: number;
  startingCredits: number;
  startingAlloy: number;
  startingDebt: number;
  extraNodeIds: string[]; // occasionally L-size or M+ has 2 small nodes, or 1 big rich node
  hasAsuraRelic: boolean;
  startingShipClass: 'shp_cargo' | 'shp_frigate';
  bonusParts: SalvagedPart[];
  bonusGruntCount: number; // extra mass-produced mechs
  // Display scores (0-100) + overall balance budget (92-108)
  economyScore: number;
  resourceScore: number;
  militaryScore: number;
  dangerScore: number;
  balanceBudget: number;
  pros: string[];
  cons: string[];
  previewNodes: StarNode[];
}

// Deterministic simple PRNG so each seed rolls reproducibly
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function rollWorldNodes(rand: () => number): StarNode[] {
  const nodes = structuredClone(INITIAL_NODES);
  for (const n of nodes) {
    // Subtle ±1 randomization to make every map fresh while preserving regional identity
    const dc = rand() < 0.3 ? -1 : rand() > 0.72 ? 1 : 0;
    const dm = rand() < 0.3 ? -1 : rand() > 0.72 ? 1 : 0;
    const di = rand() < 0.25 ? -1 : rand() > 0.75 ? 1 : 0;
    n.commerceLv = clamp(n.commerceLv + dc, 1, 5);
    n.miningLv = clamp(n.miningLv + dm, 1, 5);
    n.industryLv = clamp(n.industryLv + di, 1, 4);
    n.garrisonPower = Math.round(n.garrisonPower * (0.9 + rand() * 0.2));
  }
  return nodes;
}

interface SpawnArchetypeBlueprint {
  nodePool: string[];
  sizeTier: SpawnSizeTier;
  sizeLabel: string;
  archetypeTitle: string;
  archetypeDesc: string;
  targetBudget: number;
}

const ARCHETYPES: SpawnArchetypeBlueprint[] = [
  {
    nodePool: ['N01', 'N06', 'N08'],
    sizeTier: 'S',
    sizeLabel: '微型废矿前哨 (S)',
    archetypeTitle: '废土孤狼 · 双炉奇兵',
    archetypeDesc: '偏远小矿井起步，税收薄弱但手握古董双炉【修罗】与突击护卫舰，债务最轻、适合以战养战。',
    targetBudget: 98,
  },
  {
    nodePool: ['N02', 'N03', 'N04'],
    sizeTier: 'M',
    sizeLabel: '中型矿业重镇 (M)',
    archetypeTitle: '红土武装 · 均衡扩张',
    archetypeDesc: '位于火星核心交通线或富矿区，矿产与工业扎实，攻防均衡，适合稳健经营或接单发育。',
    targetBudget: 100,
  },
  {
    nodePool: ['N05', 'N09', 'N12'],
    sizeTier: 'L',
    sizeLabel: '富饶商业大港 (L)',
    archetypeTitle: '港口豪商 · 资本起家',
    archetypeDesc: '高商业等级大据点、现金流充裕且多编量产中队；但旧债较高且强敌环伺，初期需靠外交与跑商破局。',
    targetBudget: 103,
  },
  {
    nodePool: ['N11', 'N13', 'N14'],
    sizeTier: 'S',
    sizeLabel: '小行星暗港 (S+)',
    archetypeTitle: '碎石拾荒 · 走私海盗',
    archetypeDesc: '扎根小行星带边缘，据点虽小但自带多件稀缺打捞件与充沛现金，极易抢占高价值宇宙残骸与劫道商船。',
    targetBudget: 99,
  },
];

export function generateSpawnCandidates(seed = Math.floor(Math.random() * 999999)): SpawnCandidate[] {
  const rand = mulberry32(seed);
  const baseNodes = rollWorldNodes(rand);
  const usedNodeIds = new Set<string>();

  return ARCHETYPES.map((arch, idx) => {
    const pool = arch.nodePool.filter((id) => !usedNodeIds.has(id));
    const chosenId = pool[Math.floor(rand() * pool.length)] ?? arch.nodePool[0];
    usedNodeIds.add(chosenId);

    const previewNodes = structuredClone(baseNodes);
    const chosenNode = previewNodes.find((n) => n.id === chosenId)!;

    // Shape node stats according to sizeTier + controlled random variance
    let commerceLv = chosenNode.commerceLv;
    let miningLv = chosenNode.miningLv;
    let industryLv = chosenNode.industryLv;
    let startingCredits = 18000;
    let startingAlloy = 100;
    let startingDebt = 45000;
    let hasAsuraRelic = true;
    let startingShipClass: 'shp_cargo' | 'shp_frigate' = 'shp_frigate';
    let bonusGruntCount = 0;
    const bonusParts: SalvagedPart[] = [];
    const pros: string[] = [];
    const cons: string[] = [];

    const jitter = Math.round((rand() - 0.5) * 6); // -3 to +3 budget variance

    if (arch.sizeTier === 'S' && idx === 0) {
      // Small Martian outpost: low eco, high military (Asura + Frigate), light debt
      commerceLv = 1;
      miningLv = clamp(2 + (rand() > 0.6 ? 1 : 0), 1, 3);
      industryLv = 1;
      startingCredits = 19000 + Math.round(rand() * 5000);
      startingAlloy = 110 + Math.round(rand() * 35);
      startingDebt = 34000 + Math.round(rand() * 6000);
      hasAsuraRelic = true;
      startingShipClass = 'shp_frigate';
      bonusParts.push(rollRandomSalvagePart(2, true));
      pros.push('自带古董双炉【修罗】+ 狼牙突击护卫舰', '开局财团旧债较轻，外围防守压力低');
      cons.push('据点商业 Lv.1，前期月现金流偏紧，需靠打仗/打捞周转');
    } else if (arch.sizeTier === 'M') {
      // Balanced medium node
      commerceLv = clamp(2 + (rand() > 0.65 ? 1 : 0), 2, 3);
      miningLv = clamp(3 + (rand() > 0.7 ? 1 : 0), 2, 4);
      industryLv = 2;
      startingCredits = 16500 + Math.round(rand() * 4500);
      startingAlloy = 140 + Math.round(rand() * 40);
      startingDebt = 46000 + Math.round(rand() * 6000);
      hasAsuraRelic = true;
      startingShipClass = 'shp_frigate';
      bonusParts.push(rollRandomSalvagePart(2, false));
      pros.push('矿业与工业等级扎实，自给自足能力强', '位于火星交通枢纽，易抢野生矿脉与收过境税');
      cons.push('周边接壤势力多，开局即面临邻国竞争压力');
    } else if (arch.sizeTier === 'L') {
      // Large rich port: great income & +1 extra mech, but heavy debt & starts with cargo ship + T3/T2 ace instead of free Asura (or lower cash)
      commerceLv = clamp(4 + (rand() > 0.75 ? 1 : 0), 4, 5);
      miningLv = clamp(1 + (rand() > 0.5 ? 1 : 0), 1, 2);
      industryLv = 3;
      startingCredits = 22000 + Math.round(rand() * 6000);
      startingAlloy = 85 + Math.round(rand() * 30);
      startingDebt = 64000 + Math.round(rand() * 8000);
      hasAsuraRelic = false; // Uses custom heavy T3 Ironclad ace + extra grunt instead!
      startingShipClass = 'shp_frigate';
      bonusGruntCount = 1;
      bonusParts.push(rollRandomSalvagePart(2, true));
      pros.push('商业大港自带高额月税，经济底盘最雄厚', '开局多编 1 台量产机，且工业 Lv.3 方便爆兵');
      cons.push('背负高额财团债务，无初始古董双炉（改为重铠王牌机起步）', '身处财阀/执政院核心利益区，外交压力大');
    } else {
      // Asteroid smuggler outpost (S+): small node, huge cash + 2 rare salvage parts + high mobility
      commerceLv = clamp(2 + (rand() > 0.65 ? 1 : 0), 2, 3);
      miningLv = 2;
      industryLv = 1;
      startingCredits = 26000 + Math.round(rand() * 6000);
      startingAlloy = 120 + Math.round(rand() * 35);
      startingDebt = 38000 + Math.round(rand() * 6000);
      hasAsuraRelic = true;
      startingShipClass = 'shp_frigate';
      bonusParts.push(rollRandomSalvagePart(3, true), rollRandomSalvagePart(2, true));
      pros.push('启动资金最充裕，自带 2 件高阶完整打捞零件', '贴近幽灵船坟场与碎石带，抢野生残骸/劫掠商队极快');
      cons.push('地处小行星带，需注意改造机甲的宇宙/碎石适性');
    }

    chosenNode.commerceLv = commerceLv;
    chosenNode.miningLv = miningLv;
    chosenNode.industryLv = industryLv;

    // Compute intuitive 0-100 display ratings & verify overall budget stays within ~94-106
    const economyScore = clamp(Math.round(commerceLv * 18 + (startingCredits / 30000) * 18 - (startingDebt / 80000) * 16), 35, 96);
    const resourceScore = clamp(Math.round(miningLv * 19 + (startingAlloy / 180) * 20 + bonusParts.length * 10), 40, 95);
    const militaryScore = clamp(Math.round((hasAsuraRelic ? 82 : 70) + bonusGruntCount * 11 + industryLv * 4), 55, 95);
    const dangerScore = clamp(Math.round(chosenNode.neighbors.length * 18 + (arch.sizeTier === 'L' ? 18 : 6)), 30, 92);

    const balanceBudget = clamp(
      Math.round((economyScore + resourceScore + militaryScore + (100 - dangerScore) * 0.45) / 3.45 + 24 + jitter),
      93,
      107
    );

    return {
      id: `spawn_${idx}_${chosenId}`,
      seed,
      nodeId: chosenId,
      nodeName: chosenNode.name,
      env: chosenNode.env,
      sizeTier: arch.sizeTier,
      sizeLabel: arch.sizeLabel,
      archetypeTitle: arch.archetypeTitle,
      archetypeDesc: arch.archetypeDesc,
      commerceLv,
      miningLv,
      industryLv,
      startingCredits,
      startingAlloy,
      startingDebt,
      extraNodeIds: [],
      hasAsuraRelic,
      startingShipClass,
      bonusParts,
      bonusGruntCount,
      economyScore,
      resourceScore,
      militaryScore,
      dangerScore,
      balanceBudget,
      pros,
      cons,
      previewNodes,
    };
  });
}

export function createGameStateFromSpawn(candidate: SpawnCandidate): GameState {
  const nodes = structuredClone(candidate.previewNodes);
  const chosenNode = nodes.find((n) => n.id === candidate.nodeId)!;
  const displacedOwner = chosenNode.ownerId;

  // Swap ownership cleanly: old default N01 goes to the displaced faction (or redsand) so every faction stays alive!
  const defaultPlayerNode = nodes.find((n) => n.id === 'N01')!;
  if (candidate.nodeId !== 'N01') {
    defaultPlayerNode.ownerId = displacedOwner === 'neutral' ? 'redsand' : displacedOwner;
    defaultPlayerNode.garrisonPower = 1150;
  }

  chosenNode.ownerId = 'player';
  chosenNode.commerceLv = candidate.commerceLv;
  chosenNode.miningLv = candidate.miningLv;
  chosenNode.industryLv = candidate.industryLv;
  chosenNode.morale = 85;
  chosenNode.garrisonPower = 1000;

  // Prepare starting mechs based on candidate
  const mechs: MechUnit[] = structuredClone(INITIAL_MECHS);
  // Adapt thrusters to starting environment so Asteroid/Orbit spawns don't start crippled!
  const idealThruster =
    candidate.env === 'asteroid'
      ? 'thr_asteroid_rcs'
      : candidate.env === 'orbit'
      ? 'thr_orbital_hi'
      : 'thr_mars_hover';

  if (!candidate.hasAsuraRelic) {
    // Large port starts with a heavy T3 Ironclad Ace instead of Asura relic
    const ace = mechs[0];
    ace.name = '重铠指挥官·改（鸦专机）';
    ace.loadout = {
      frameId: 'frm_ironclad',
      armorId: 'arm_fortress',
      thrusterId: idealThruster,
      mainWeaponId: 'w_smoothbore',
      subWeaponId: 'sub_pilebunker',
      shoulderWeaponId: 'shd_missile_6',
      chipIds: ['chip_auto_repair', 'chip_link_fire'],
    };
    const st = calcMechStats(ace.loadout);
    ace.maxHp = st.maxHp;
    ace.currentHp = st.maxHp;
  } else if (candidate.env !== 'mars') {
    mechs[0].loadout.thrusterId = idealThruster;
    mechs[1].loadout.thrusterId = idealThruster;
  }

  // Add bonus mass-produced mech for L-size start
  for (let i = 0; i < candidate.bonusGruntCount; i++) {
    const tpl = INITIAL_TEMPLATES[0];
    const loadout = { ...structuredClone(tpl.loadout), thrusterId: idealThruster };
    const st = calcMechStats(loadout);
    mechs.push({
      id: `m_bonus_${i + 1}`,
      name: `港口卫戍量产机 #${i + 4}`,
      factionId: 'player',
      isTemplateCopy: true,
      loadout,
      currentHp: st.maxHp,
      maxHp: st.maxHp,
      nlaIntegrity: 100,
    });
  }

  // Build nearby dynamic wild POIs relative to player's starting area
  const pois = structuredClone(INITIAL_POIS);
  if (chosenNode.neighbors[0]) {
    pois[0].nodeId = chosenNode.neighbors[0];
    const nb = nodes.find((n) => n.id === chosenNode.neighbors[0]);
    if (nb) pois[0].name = `${nb.name}·漂流残骸群`;
  }

  // Adjust first contract to target an adjacent non-player node
  const contracts = structuredClone(INITIAL_CONTRACTS);
  const hostileNb = chosenNode.neighbors
    .map((id) => nodes.find((n) => n.id === id))
    .find((n) => n && n.ownerId !== 'player');
  if (hostileNb) {
    contracts[0].targetNodeId = hostileNb.id;
    contracts[0].targetFactionId = hostileNb.ownerId;
    contracts[0].title = `清剿并夺取【${hostileNb.name}】`;
    contracts[0].desc = `周边财团出资雇佣黑铁社夺下 ${hostileNb.name}，打通该星域补给航线。`;
  }

  const unlockedFrames = ['frm_worker', 'frm_spider', 'frm_hound'];
  if (!candidate.hasAsuraRelic) unlockedFrames.push('frm_ironclad');

  return {
    year: 214,
    month: 3,
    xun: 1,
    turn: 1,
    chapterId: DEFAULT_CAMPAIGN_CHAPTER_ID,
    chapterProgress: 0,
    chapterFlags: [],
    credits: candidate.startingCredits,
    alloy: candidate.startingAlloy,
    supply: 100,
    renown: candidate.sizeTier === 'L' ? 22 : 14,
    infamy: candidate.env === 'asteroid' ? 10 : 5,
    debtToCorp: candidate.startingDebt,
    debtDueTurn: 12,
    marketAlloyPrice: candidate.env === 'orbit' ? 165 : candidate.env === 'mars' ? 118 : 140,
    marketTrend: candidate.env === 'orbit' ? 'surge' : 'normal',
    policyPoints: 2,
    operationPoints: CAMPAIGN_BALANCE.operationPointsPerXun,
    operationPointsMax: CAMPAIGN_BALANCE.operationPointsPerXun,
    enactedPolicyIds: [],
    recruitPool: generateRecruitPool(1),
    factions: structuredClone(INITIAL_FACTIONS),
    factionRelations: structuredClone(INITIAL_FACTION_RELATIONS),
    factionPacts: [],
    pilotBonds: {},
    nodes,
    fleets: [
      {
        id: 'flt_player_1',
        name: '黑铁第一突击舰队（渔火号）',
        factionId: 'player',
        nodeId: candidate.nodeId,
        warship: {
          id: 'shp_player_1',
          name: '渔火号（改造突击舰）',
          classId: candidate.startingShipClass,
          factionId: 'player',
          captainId: 'p_khan',
          currentHp: 4200,
          maxHp: 4200,
          modules: {
            hasRam: true,
            hasCatapult: true,
            hasSalvageClaw: true,
            hasAtmoDrop: true,
          },
        },
        mechIds: mechs.map((m) => m.id),
        supply: 100,
        cargo: { credits: 0, alloy: 0, parts: [] },
        movedThisTurn: false,
      },
    ],
    enemyFleets: structuredClone(INITIAL_ENEMY_FLEETS),
    mechs,
    pilots: structuredClone(INITIAL_PILOTS),
    templates: structuredClone(INITIAL_TEMPLATES),
    inventoryParts: candidate.bonusParts,
    unlockedFrameIds: unlockedFrames,
    wildPois: pois,
    convoys: structuredClone(INITIAL_CONVOYS),
    contracts,
    logs: [
      `P.C.214 3月上旬：黑铁佣兵社正式在【${candidate.nodeName}】（${candidate.archetypeTitle}）竖起大旗！`,
      `当前据点规模：${candidate.sizeLabel} | 商业 Lv.${candidate.commerceLv} / 矿业 Lv.${candidate.miningLv} / 工业 Lv.${candidate.industryLv} | 平衡预算评估：${candidate.balanceBudget}分。`,
    ],
    activeEvent: null,
    triggeredEventIds: [],
    pendingEncounter: null,
    pendingBattle: null,
    lastBattleResult: null,
  };
}
