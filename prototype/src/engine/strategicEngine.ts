import { getFrame } from '../data/parts';
import { CAMPAIGN_BALANCE } from '../data/campaignBalance';
import { CAMPAIGN_CHAPTERS } from '../data/campaignChapters';
import { WILD_TALENT_POOL } from '../data/pilotSkills';
import { getBuildingDef, getPolicyDef } from '../data/policies';
import { generateRecruitPool, MARS_REGIONS, STORY_EVENTS } from '../data/world';
import {
  BattleContext,
  BattleResult,
  Convoy,
  FactionPact,
  GameState,
  Pilot,
  StarNode,
  WildPoi,
} from '../types';
import {
  calcFleetCommandMod,
  calcMechEffectivePower,
  calcMechStats,
  calcWarshipEffectivePower,
  generateEnemyForce,
  rollRandomSalvagePart,
} from './mechCalc';

const DEV_MULTIPLIER = [0, 1.0, 1.6, 2.4, 3.5, 5.0];
export const DEFAULT_OPERATION_POINTS = CAMPAIGN_BALANCE.operationPointsPerXun;

export function formatDate(state: Pick<GameState, 'year' | 'month' | 'xun'>): string {
  const xunLabel = state.xun === 1 ? '上旬' : state.xun === 2 ? '中旬' : '下旬';
  return `P.C.${state.year} ${state.month}月·${xunLabel}`;
}

export function hasPolicy(state: Pick<GameState, 'enactedPolicyIds'> | undefined, policyId: string): boolean {
  return Boolean(state?.enactedPolicyIds?.includes(policyId));
}

export function getOperationPoints(state: Pick<GameState, 'operationPoints'>): number {
  return Math.max(0, state.operationPoints ?? DEFAULT_OPERATION_POINTS);
}

export function consumeOperationPoint(state: GameState): boolean {
  const available = getOperationPoints(state);
  if (available <= 0) return false;
  state.operationPoints = available - 1;
  state.operationPointsMax = state.operationPointsMax ?? DEFAULT_OPERATION_POINTS;
  return true;
}

export function calcNodeMonthlyYield(n: StarNode, state?: Pick<GameState, 'enactedPolicyIds'>) {
  const popMod = 0.4 + (n.morale / 100) * 0.8;
  const region = n.regionId ? MARS_REGIONS[n.regionId] : undefined;
  const kindCreditMod = n.nodeKind === 'city' ? 1.12 : n.nodeKind === 'outpost' ? 0.9 : n.nodeKind === 'ruins' ? 0.72 : n.nodeKind === 'resource' ? 0.82 : 0.98;
  const kindAlloyMod = n.nodeKind === 'resource' ? 1.2 : n.nodeKind === 'ruins' ? 1.08 : n.nodeKind === 'city' ? 0.94 : 1.0;
  const blds = (n.buildings ?? []).map(getBuildingDef).filter((b): b is NonNullable<typeof b> => Boolean(b));
  const bldCredits = blds.reduce((s, b) => s + (b.monthlyCredits ?? 0), 0);
  const bldAlloy = blds.reduce((s, b) => s + (b.monthlyAlloy ?? 0), 0);

  const creditPolMod = hasPolicy(state, 'pol_freeport') ? 1.25 : 1.0;
  const alloyPolMod = hasPolicy(state, 'pol_mining_union') ? 1.35 : 1.0;

  return {
    credits: Math.round((3000 * DEV_MULTIPLIER[n.commerceLv] * popMod + bldCredits) * creditPolMod * (region?.creditMod ?? 1) * kindCreditMod),
    alloy: Math.round((20 * DEV_MULTIPLIER[n.miningLv] * popMod + bldAlloy) * alloyPolMod * (region?.alloyMod ?? 1) * kindAlloyMod),
  };
}

export function getPlayerMonthlyEconomy(state: GameState) {
  const myNodes = state.nodes.filter((n) => n.ownerId === 'player');
  const nodeTax = myNodes.reduce((sum, n) => sum + calcNodeMonthlyYield(n, state).credits, 0);
  const incomeAlloy = myNodes.reduce((sum, n) => sum + calcNodeMonthlyYield(n, state).alloy, 0);

  const hasMira = state.pilots.some((p) => p.id === 'p_mira' && p.factionId === 'player');
  const upkeepDiscount = (hasMira ? 0.88 : 1.0) * (hasPolicy(state, 'pol_finance_web') ? 0.8 : 1.0);

  const mechUpkeep = Math.round(
    state.mechs
      .filter((m) => m.factionId === 'player')
      .reduce((s, m) => s + calcMechStats(m.loadout).upkeep, 0) * upkeepDiscount
  );
  const shipUpkeep = Math.round(
    state.fleets
      .filter((f) => f.factionId === 'player')
      .reduce((s, f) => s + (f.warship.classId === 'shp_cruiser' ? 9500 : f.warship.classId === 'shp_frigate' ? 4000 : 2200), 0) *
      upkeepDiscount
  );
  const salaries = state.pilots
    .filter((p) => p.factionId === 'player' && !p.isPrisonerOf)
    .reduce((s, p) => s + p.salary, 0);

  const tributePerNode = hasPolicy(state, 'pol_mars_charter') ? 5000 : 2500;
  const vassalTribute = state.factions
    .filter((f) => f.isVassal && !f.eliminated)
    .reduce((s, f) => {
      const cnt = state.nodes.filter((n) => n.ownerId === f.id).length;
      return s + cnt * tributePerNode;
    }, 0);

  const incomeCredits = nodeTax + vassalTribute;
  const totalExpense = mechUpkeep + shipUpkeep + salaries;
  return {
    nodeTax,
    vassalTribute,
    mechUpkeep,
    shipUpkeep,
    salaries,
    incomeCredits,
    incomeAlloy,
    totalExpense,
    netCredits: incomeCredits - totalExpense,
  };
}

export function getPlayerFleetEP(state: GameState, fleetId: string): number {
  const f = state.fleets.find((fl) => fl.id === fleetId);
  if (!f) return 0;
  const captain = state.pilots.find((p) => p.id === f.warship.captainId);
  const mEP = state.mechs
    .filter((m) => f.mechIds.includes(m.id))
    .reduce((ms, m) => ms + calcMechEffectivePower(m, state.pilots.find((p) => p.id === m.pilotId), 'mars'), 0);
  const baseEP = (mEP + calcWarshipEffectivePower(f.warship, captain)) * calcFleetCommandMod(captain);
  const fleetPilotIds = state.mechs.filter((m) => f.mechIds.includes(m.id) && m.pilotId).map((m) => m.pilotId as string);
  return Math.round(baseEP * getPilotBondMultiplier(state, fleetPilotIds));
}

/** 以稳定的 key 存储两名驾驶员之间的羁绊。 */
export function getPilotBondKey(firstPilotId: string, secondPilotId: string): string {
  return [firstPilotId, secondPilotId].sort().join('::');
}

export function getPilotBondLevel(state: Pick<GameState, 'pilotBonds'>, firstPilotId: string, secondPilotId: string): number {
  if (firstPilotId === secondPilotId) return 0;
  return Math.max(0, Math.min(5, state.pilotBonds?.[getPilotBondKey(firstPilotId, secondPilotId)] ?? 0));
}

/** 同舰队驾驶员协同会提供小幅乘区加成，最高封顶 12%，避免替代机体与战术本身。 */
export function getPilotBondMultiplier(state: Pick<GameState, 'pilotBonds'>, pilotIdsInput: string[]): number {
  const pilotIds = [...new Set(pilotIdsInput.filter(Boolean))];
  const levels = pilotIds.flatMap((first, index) => pilotIds.slice(index + 1).map((second) => getPilotBondLevel(state, first, second)));
  const bonus = Math.min(0.12, levels.reduce((sum, level) => sum + level * 0.012, 0));
  return 1 + bonus;
}

export function getNodeDefenseEP(state: GameState, node: StarNode): number {
  const gMechs = state.mechs.filter((m) => (node.garrisonMechIds ?? []).includes(m.id));
  const mechEP = gMechs.reduce(
    (sum, m) => sum + calcMechEffectivePower(m, state.pilots.find((p) => p.id === m.pilotId), node.env),
    0
  );
  const parkedFleetEP = state.fleets
    .filter((f) => f.factionId === 'player' && f.nodeId === node.id)
    .reduce((sum, f) => sum + getPlayerFleetEP(state, f.id), 0);
  const bldDefense = (node.buildings ?? [])
    .map(getBuildingDef)
    .reduce((s, b) => s + (b?.defenseBonus ?? 0), 0);
  const region = node.regionId ? MARS_REGIONS[node.regionId] : undefined;
  return Math.round((node.garrisonPower + bldDefense + mechEP + (node.ownerId === 'player' ? parkedFleetEP : 0)) * (region?.defenseMod ?? 1));
}

export function getPlayerTotalEP(state: GameState): number {
  const fleetEP = state.fleets
    .filter((f) => f.factionId === 'player')
    .reduce((sum, f) => sum + getPlayerFleetEP(state, f.id), 0);
  const garrisonEP = state.nodes
    .filter((n) => n.ownerId === 'player')
    .reduce((sum, n) => {
      const gMechs = state.mechs.filter((m) => (n.garrisonMechIds ?? []).includes(m.id));
      return (
        sum +
        gMechs.reduce(
          (ms, m) => ms + calcMechEffectivePower(m, state.pilots.find((p) => p.id === m.pilotId), n.env),
          0
        )
      );
    }, 0);
  return fleetEP + garrisonEP;
}

/**
 * Validate a fleet movement before mutating state. Keeping this rule in the
 * engine prevents UI-only guards from being bypassed by saves, future UI
 * surfaces, or automated actions.
 */
export function canMoveFleet(
  state: GameState,
  fleetId: string,
  targetNodeId: string
): { ok: boolean; message?: string } {
  const fleet = state.fleets.find((f) => f.id === fleetId && f.factionId === 'player');
  if (!fleet) return { ok: false, message: '未找到可用的我方舰队。' };
  if (fleet.movedThisTurn) return { ok: false, message: '本旬舰队已行动，请先推进下一旬。' };

  const origin = state.nodes.find((n) => n.id === fleet.nodeId);
  const target = state.nodes.find((n) => n.id === targetNodeId);
  if (!origin || !target) return { ok: false, message: '航道坐标无效。' };
  if (origin.id !== target.id && !origin.neighbors.includes(target.id)) {
    return { ok: false, message: '目标星域不在相邻航道上。' };
  }
  // Enemy nodes are valid destinations for a one-step infiltration. The map
  // labels that action separately from allied relocation, while the battle
  // action still decides whether the fleet can actually take the node.
  return { ok: true };
}

export function getFactionTotalPower(state: GameState, factionId: string): number {
  if (factionId === 'player') return getPlayerTotalEP(state);
  return state.nodes
    .filter((n) => n.ownerId === factionId)
    .reduce((sum, n) => sum + n.garrisonPower, 0);
}

export function createNodeAssaultBattle(state: GameState, fleetId: string, node: StarNode): BattleContext {
  const enemyFaction = state.factions.find((f) => f.id === node.ownerId);
  const ownedPilotIds = state.pilots.map((p) => p.id);
  const enemyForce = generateEnemyForce(
    node.garrisonPower,
    node.ownerId === 'neutral' ? 'neutral' : node.ownerId,
    node.env,
    node.garrisonPower >= 1500,
    ownedPilotIds
  );
  return {
    id: `btl_node_${Date.now()}`,
    title: node.nodeKind === 'fortress' ? `夺取要塞：${node.name}` : `强攻据点：${node.name}`,
    env: node.env,
    surfaceTerrain: node.terrain,
    nodeId: node.id,
    kind: 'node_assault',
    objective: node.nodeKind === 'fortress' ? 'capture' : 'assault',
    playerFleetId: fleetId,
    enemyFactionId: node.ownerId,
    enemyName: enemyFaction ? `${enemyFaction.shortName}守备队` : '古代自律/流寇守军',
    enemyWarship: enemyForce.enemyWarship,
    enemyMechs: enemyForce.enemyMechs,
    enemyPilots: enemyForce.enemyPilots,
    rewardCredits: 6000 + node.commerceLv * 2500,
    rewardAlloy: 35 + node.miningLv * 20,
  };
}

export function createWildPoiBattle(
  state: GameState,
  fleetId: string,
  poi: WildPoi,
  rivalFactionId?: string
): BattleContext {
  const node = state.nodes.find((n) => n.id === poi.nodeId)!;
  const enemyFid = rivalFactionId ?? 'neutral';
  const power = rivalFactionId ? 1350 : Math.max(950, poi.guardPower);
  const enemyForce = generateEnemyForce(power, enemyFid, node.env, power >= 1500);
  const rivalName = state.factions.find((f) => f.id === rivalFactionId)?.shortName;
  return {
    id: `btl_poi_${Date.now()}`,
    title: rivalName ? `资源争夺战：${poi.name}（vs ${rivalName}）` : `清剿守卫：${poi.name}`,
    env: node.env,
    surfaceTerrain: node.terrain,
    nodeId: node.id,
    kind: 'wild_poi',
    objective: 'salvage',
    playerFleetId: fleetId,
    enemyFactionId: enemyFid,
    enemyName: rivalName ? `${rivalName}抢矿先锋` : '自律遗迹守卫',
    enemyWarship: enemyForce.enemyWarship,
    enemyMechs: enemyForce.enemyMechs,
    enemyPilots: enemyForce.enemyPilots,
    poiId: poi.id,
    rewardCredits: poi.rewardCredits,
    rewardAlloy: poi.rewardAlloy,
  };
}

export function createConvoyRaidBattle(state: GameState, fleetId: string, convoy: Convoy): BattleContext {
  const nodeId = convoy.route[convoy.routeIndex];
  const node = state.nodes.find((n) => n.id === nodeId)!;
  const owner = state.factions.find((f) => f.id === convoy.ownerId);
  const enemyForce = generateEnemyForce(convoy.escortPower, convoy.ownerId, node.env, true);
  return {
    id: `btl_cnv_${Date.now()}`,
    title: `航道劫掠：${convoy.name}`,
    env: node.env,
    surfaceTerrain: node.terrain,
    nodeId,
    kind: 'convoy_raid',
    objective: 'intercept',
    playerFleetId: fleetId,
    enemyFactionId: convoy.ownerId,
    enemyName: `${owner?.shortName ?? '商队'}护航中队`,
    enemyWarship: enemyForce.enemyWarship,
    enemyMechs: enemyForce.enemyMechs,
    enemyPilots: enemyForce.enemyPilots,
    convoyId: convoy.id,
    rewardCredits: convoy.cargoCredits,
    rewardAlloy: convoy.cargoAlloy,
  };
}

export function createConvoyEscortBattle(state: GameState, fleetId: string, convoy: Convoy): BattleContext {
  const nodeId = convoy.route[convoy.routeIndex];
  const node = state.nodes.find((n) => n.id === nodeId)!;
  const owner = state.factions.find((f) => f.id === convoy.ownerId);
  const enemyFaction = state.factions.find((f) => f.id !== 'player' && !f.eliminated && f.id !== convoy.ownerId);
  const enemyForce = generateEnemyForce(Math.round(convoy.escortPower * 0.82), enemyFaction?.id ?? 'neutral', node.env, true);
  return {
    id: `btl_esc_${Date.now()}`,
    title: `航道护航：${convoy.name}`,
    env: node.env,
    surfaceTerrain: node.terrain,
    nodeId,
    kind: 'convoy_escort',
    objective: 'escort',
    playerFleetId: fleetId,
    enemyFactionId: enemyFaction?.id ?? 'neutral',
    enemyName: `${owner?.shortName ?? '商队'}护航编队遭遇袭击`,
    enemyWarship: enemyForce.enemyWarship,
    enemyMechs: enemyForce.enemyMechs,
    enemyPilots: enemyForce.enemyPilots,
    convoyId: convoy.id,
    rewardCredits: 7500,
    rewardAlloy: 20,
  };
}

function advancePilotBonds(next: GameState, fleetId: string, victory: boolean) {
  const fleet = next.fleets.find((f) => f.id === fleetId);
  if (!fleet) return;
  const pilotIds = [...new Set(next.mechs.filter((m) => fleet.mechIds.includes(m.id) && m.pilotId).map((m) => m.pilotId as string))];
  if (pilotIds.length < 2) return;
  next.pilotBonds = next.pilotBonds ?? {};
  for (let i = 0; i < pilotIds.length; i += 1) {
    for (let j = i + 1; j < pilotIds.length; j += 1) {
      const key = getPilotBondKey(pilotIds[i], pilotIds[j]);
      const oldLevel = next.pilotBonds[key] ?? 0;
      const gain = victory ? 1 : 0.5;
      const newLevel = Math.min(5, oldLevel + gain);
      next.pilotBonds[key] = newLevel;
      if (Math.floor(newLevel) > Math.floor(oldLevel) && (Math.floor(newLevel) === 1 || Math.floor(newLevel) === 3 || Math.floor(newLevel) === 5)) {
        const first = next.pilots.find((p) => p.id === pilotIds[i]);
        const second = next.pilots.find((p) => p.id === pilotIds[j]);
        next.logs.unshift(`🤝 【${first?.name ?? pilotIds[i]}】与【${second?.name ?? pilotIds[j]}】形成战场羁绊 Lv.${Math.floor(newLevel)}，舰队协同提升。`);
      }
    }
  }
}

export function applyBattleResult(state: GameState, ctx: BattleContext, result: BattleResult): GameState {
  const next = structuredClone(state);
  const fleet = next.fleets.find((f) => f.id === ctx.playerFleetId);

  advancePilotBonds(next, ctx.playerFleetId, result.victory);

  // Update mech HP & pilot XP
  for (const snap of result.playerMechSnapshots) {
    const m = next.mechs.find((x) => x.id === snap.id);
    if (m) {
      m.currentHp = snap.hpAfter;
      const pilot = next.pilots.find((p) => p.id === m.pilotId);
      if (pilot) {
        pilot.xp += result.victory ? 140 : 60;
        const need = Math.round(100 * Math.pow(pilot.level, 1.45));
        if (pilot.xp >= need && pilot.level < 20) {
          pilot.xp -= need;
          pilot.level += 1;
          pilot.melee = Math.min(99, pilot.melee + 2);
          pilot.ranged = Math.min(99, pilot.ranged + 2);
          pilot.reflex = Math.min(99, pilot.reflex + 2);
          next.logs.unshift(`⭐ 机师【${pilot.name}】晋升至 Lv.${pilot.level}！战斗属性提升。`);
        }
      }
    }
  }

  if (fleet) {
    fleet.warship.currentHp = result.playerShipHpAfter;
    fleet.supply = Math.max(10, fleet.supply - 15);
    fleet.movedThisTurn = true;
  }

  // Victory outcomes
  if (result.victory) {
    const targetNode = next.nodes.find((n) => n.id === ctx.nodeId);
    next.chapterFlags = next.chapterFlags ?? [];
    const milestone = ctx.kind === 'node_assault'
      ? 'milestone:first_capture'
      : ctx.kind === 'defense'
        ? 'milestone:frontline_defense'
        : ctx.kind === 'convoy_escort'
          ? 'milestone:escort_completed'
          : undefined;
    if (milestone && !next.chapterFlags.includes(milestone)) next.chapterFlags.push(milestone);

    if (ctx.kind === 'node_assault' && targetNode) {
      const prevOwner = targetNode.ownerId;
      targetNode.ownerId = 'player';
      targetNode.garrisonPower = 1100;
      targetNode.morale = Math.max(45, targetNode.morale - 15);
      if (fleet) fleet.nodeId = targetNode.id;

      next.credits += result.lootCredits;
      next.alloy += result.lootAlloy;
      next.inventoryParts.push(...result.salvagedParts);
      next.renown += 8;
      next.policyPoints = (next.policyPoints ?? 0) + 2;

      // Check faction elimination
      if (prevOwner !== 'neutral') {
        const fac = next.factions.find((f) => f.id === prevOwner);
        if (fac) {
          fac.relation = Math.max(-100, fac.relation - 30);
          const remaining = next.nodes.filter((n) => n.ownerId === prevOwner).length;
          if (remaining === 0) {
            fac.eliminated = true;
            next.renown += 15;
            next.logs.unshift(`🏴 势力【${fac.name}】失去最后据点，已被黑铁佣兵社武力吞并！`);
          }
        }
      }

      // Check contracts
      for (const c of next.contracts) {
        if (c.accepted && c.targetNodeId === targetNode.id) {
          next.credits += c.rewardCredits;
          next.renown += c.rewardRenown;
          const emp = next.factions.find((f) => f.id === c.employerId);
          if (emp) emp.relation = Math.min(100, emp.relation + 15);
          next.logs.unshift(`💰 完成雇佣契约【${c.title}】！到账 ${c.rewardCredits.toLocaleString()} 信用点。`);
          if ((c.chainStep ?? 0) === 1 && c.chainId) {
            const followUp = targetNode.neighbors
              .map((id) => next.nodes.find((node) => node.id === id))
              .find((node) => node && node.ownerId !== 'player');
            if (followUp) {
              next.contracts.push({
                id: `${c.id}_next_${next.turn}`,
                employerId: c.employerId,
                title: `${c.title} · 第二阶段`,
                desc: `完成【${c.title}】后，${next.factions.find((fac) => fac.id === c.employerId)?.shortName ?? '委托方'}要求继续推进至${followUp.name}。`,
                targetNodeId: followUp.id,
                targetFactionId: followUp.ownerId === 'neutral' ? 'neutral' : followUp.ownerId,
                rewardCredits: Math.round(c.rewardCredits * 1.28),
                rewardRenown: c.rewardRenown + 5,
                turnsLeft: 6,
                accepted: false,
                chainId: c.chainId,
                chainStep: 2,
              });
              next.logs.unshift(`🧭 【${c.title}】开启第二阶段，新的目标是【${followUp.name}】。`);
            }
          }
          c.turnsLeft = 0;
        }
      }
      next.contracts = next.contracts.filter((c) => c.turnsLeft > 0);
    } else if (ctx.kind === 'wild_poi' && fleet) {
      // Load loot into fleet cargo (must bring back to friendly port!)
      fleet.nodeId = ctx.nodeId;
      fleet.cargo.credits += result.lootCredits;
      fleet.cargo.alloy += result.lootAlloy;
      fleet.cargo.parts.push(...result.salvagedParts);
      next.wildPois = next.wildPois.filter((p) => p.id !== ctx.poiId);

      // If already on own node, auto-deposit
      if (targetNode?.ownerId === 'player') {
        depositFleetCargo(next, fleet.id);
      } else {
        next.logs.unshift(
          `📦 舰队已将【${ctx.title}】战利品装入货舱（${result.lootCredits.toLocaleString()}信用 / ${result.lootAlloy}合金 / ${result.salvagedParts.length}零件），请护送回己方据点入库！`
        );
      }
    } else if (ctx.kind === 'convoy_raid' && fleet) {
      fleet.cargo.credits += result.lootCredits;
      fleet.cargo.alloy += result.lootAlloy;
      fleet.cargo.parts.push(...result.salvagedParts);
      next.convoys = next.convoys.filter((c) => c.id !== ctx.convoyId);
      next.infamy += 12;
      const victim = next.factions.find((f) => f.id === ctx.enemyFactionId);
      if (victim) victim.relation = Math.max(-100, victim.relation - 30);
      next.logs.unshift(
        `🏴‍☠️ 成功劫掠【${ctx.title}】！战利品已装入舰队货舱，恶名 +12（请尽快撤回己方据点卸货）。`
      );
      if (targetNode?.ownerId === 'player') {
        depositFleetCargo(next, fleet.id);
      }
    } else if (ctx.kind === 'convoy_escort' && fleet) {
      fleet.nodeId = ctx.nodeId;
      next.convoys = next.convoys.filter((c) => c.id !== ctx.convoyId);
      next.credits += result.lootCredits;
      next.alloy += result.lootAlloy;
      next.renown += 5;
      const convoy = state.convoys.find((c) => c.id === ctx.convoyId);
      const owner = next.factions.find((f) => f.id === convoy?.ownerId);
      if (owner) owner.relation = Math.min(100, owner.relation + 10);
      next.logs.unshift(
        `🛡️ 护航成功！【${convoy?.name ?? ctx.title}】安全通过袭击，佣金 +${result.lootCredits.toLocaleString()}，${owner?.shortName ?? '雇主'}关系 +10。`
      );
    } else if (ctx.kind === 'defense' && targetNode) {
      next.credits += result.lootCredits;
      next.alloy += result.lootAlloy;
      next.inventoryParts.push(...result.salvagedParts);
      next.renown += 6;
      next.logs.unshift(`🛡️ 成功击退敌军反扑，守住了【${targetNode.name}】！`);
    }

    // Move captured enemy pilots into Player's Prisoner Camp!
    if (result.capturedPilotObjs && result.capturedPilotObjs.length > 0) {
      for (const cp of result.capturedPilotObjs) {
        if (!next.pilots.some((p) => p.id === cp.id)) {
          next.pilots.push({
            ...structuredClone(cp),
            isPrisonerOf: 'player',
          });
          next.logs.unshift(`⛓️ 已将敌方机师【${cp.name}】押入俘虏营！可前往「机师 → 俘虏招降」劝降收编或换赎金。`);
        }
      }
    }

    // If player boarded & captured an enemy warship, add it as a REAL new fleet!
    if (result.capturedWarshipName) {
      const newFleetNum = next.fleets.filter((f) => f.factionId === 'player').length + 1;
      const newFleetId = `flt_cap_${Date.now()}`;
      next.fleets.push({
        id: newFleetId,
        name: `第${newFleetNum}舰队（俘获·${result.capturedWarshipName}）`,
        factionId: 'player',
        nodeId: ctx.nodeId,
        warship: {
          id: `shp_cap_${Date.now()}`,
          name: `${result.capturedWarshipName}（我方改装）`,
          classId: 'shp_frigate',
          factionId: 'player',
          currentHp: 3200,
          maxHp: 4200,
          modules: {
            hasRam: true,
            hasCatapult: true,
            hasSalvageClaw: true,
            hasAtmoDrop: true,
          },
        },
        mechIds: [],
        supply: 80,
        cargo: { credits: 0, alloy: 0, parts: [] },
        movedThisTurn: true,
      });
      next.logs.unshift(`🏴‍☠️ 跳帮俘获的【${result.capturedWarshipName}】已正式编入我方多舰队编制！`);
    }

    // Spawn battlefield wreckage POI on large battles
    if (ctx.enemyMechs.length >= 3 && Math.random() < 0.45 && next.wildPois.length < 5) {
      next.wildPois.push({
        id: `poi_wrk_${Date.now()}`,
        name: `${targetNode?.name ?? '星域'}战后残骸带`,
        type: 'wreckage',
        nodeId: ctx.nodeId,
        turnsLeft: 3,
        workRequired: 1,
        guarded: false,
        guardPower: 0,
        rewardCredits: 5500,
        rewardAlloy: 50,
        rewardPartHint: '战损武器与装甲零件',
      });
    }
  } else {
    if (ctx.kind === 'defense') {
      const lostNode = next.nodes.find((n) => n.id === ctx.nodeId);
      if (lostNode) {
        lostNode.ownerId = ctx.enemyFactionId;
        lostNode.garrisonPower = 1150;
        // Evacuate garrisoned mechs back to first fleet if room or keep damaged
        const evicted = lostNode.garrisonMechIds ?? [];
        lostNode.garrisonMechIds = [];
        if (next.fleets[0] && evicted.length > 0) {
          next.fleets[0].mechIds.push(...evicted);
        }
        next.logs.unshift(`💀 防守失利！【${lostNode.name}】被敌军夺回！守城机甲已紧急撤离。`);
      }
    } else {
      next.logs.unshift(`⚠️ 【${ctx.title}】进攻失利，舰队被迫撤回整备。`);
    }
  }

  next.pendingBattle = null;
  next.lastBattleResult = result;
  return next;
}

export function depositFleetCargo(state: GameState, fleetId: string): boolean {
  const fleet = state.fleets.find((f) => f.id === fleetId);
  if (!fleet) return false;
  const hasCargo =
    fleet.cargo.credits > 0 || fleet.cargo.alloy > 0 || fleet.cargo.parts.length > 0;
  if (!hasCargo) return false;

  state.credits += fleet.cargo.credits;
  state.alloy += fleet.cargo.alloy;
  state.inventoryParts.push(...fleet.cargo.parts);
  state.logs.unshift(
    `✅ 【${fleet.name}】安全返港卸货！入库 ${fleet.cargo.credits.toLocaleString()} 信用点、${fleet.cargo.alloy} 合金、${fleet.cargo.parts.length} 件零件。`
  );
  fleet.cargo = { credits: 0, alloy: 0, parts: [] };
  return true;
}

function spawnRandomWildPoi(state: GameState) {
  const occupiedNodeIds = new Set(state.wildPois.map((p) => p.nodeId));
  const candidates = state.nodes.filter((n) => !occupiedNodeIds.has(n.id));
  if (candidates.length === 0) return;
  const node = candidates[Math.floor(Math.random() * candidates.length)];

  const roll = Math.random();
  let poi: WildPoi;
  if (roll < 0.3) {
    poi = {
      id: `poi_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: `${node.name}·漂流残骸群`,
      type: 'salvage',
      nodeId: node.id,
      turnsLeft: 4,
      workRequired: 1,
      guarded: false,
      guardPower: 0,
      rewardCredits: 7000,
      rewardAlloy: 55,
      rewardPartHint: '受损武器/装甲',
    };
  } else if (roll < 0.6) {
    poi = {
      id: `poi_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: `${node.name}·富矿彗星脉`,
      type: 'vein',
      nodeId: node.id,
      turnsLeft: 6,
      workRequired: 1,
      guarded: true,
      guardPower: 1150,
      rewardCredits: 9500,
      rewardAlloy: 105,
      rewardPartHint: '海量稀有合金',
    };
  } else if (roll < 0.82) {
    poi = {
      id: `poi_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: `${node.name}·古代自律储藏库`,
      type: 'vault',
      nodeId: node.id,
      turnsLeft: 5,
      workRequired: 1,
      guarded: true,
      guardPower: 1650,
      rewardCredits: 16000,
      rewardAlloy: 75,
      rewardPartHint: 'T3 稀缺骨架/武装',
    };
  } else {
    poi = {
      id: `poi_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: `${node.name}·轨道坠落空投仓`,
      type: 'drop',
      nodeId: node.id,
      turnsLeft: 2,
      workRequired: 0,
      guarded: false,
      guardPower: 0,
      rewardCredits: 11000,
      rewardAlloy: 35,
      rewardPartHint: '限时实验装备（2旬消失）',
    };
  }

  state.wildPois.push(poi);
  state.logs.unshift(`📡 侦察播报：【${poi.name}】已出现在星图上（剩余 ${poi.turnsLeft} 旬）！`);
}

function scoreStrategicTarget(state: GameState, factionId: string, node: StarNode): number {
  const faction = state.factions.find((f) => f.id === factionId);
  if (!faction || node.ownerId === factionId) return -Infinity;
  const borderBonus = node.neighbors.some((id) => state.nodes.find((n) => n.id === id)?.ownerId === factionId) ? 18 : 0;
  const strategicValue = node.strategicValue ?? 2;
  const goal = faction.strategyGoal ?? 'expand';
  if (goal === 'mine') return node.miningLv * 9 + (node.nodeKind === 'resource' ? 16 : 0) + strategicValue * 2 + borderBonus;
  if (goal === 'trade') return node.commerceLv * 9 + (node.nodeKind === 'city' ? 14 : 0) + strategicValue * 2 + borderBonus;
  if (goal === 'raid') return (node.ownerId === 'neutral' ? 12 : 22) + node.commerceLv * 3 - node.garrisonPower / 700 + borderBonus;
  if (goal === 'fortify') return node.garrisonPower + (node.strategicValue ?? 2) * 10 + borderBonus;
  return strategicValue * 8 + node.commerceLv * 2 + node.miningLv * 2 + borderBonus;
}

function updateFactionStrategicTargets(state: GameState) {
  const aiFactions = state.factions.filter((f) => f.id !== 'player' && !f.eliminated);
  for (const faction of aiFactions) {
    const candidates = state.nodes.filter((node) => node.ownerId !== faction.id);
    const target = candidates.sort((a, b) => scoreStrategicTarget(state, faction.id, b) - scoreStrategicTarget(state, faction.id, a))[0];
    if (!target) continue;
    faction.strategyTargetNodeId = target.id;
    faction.strategyUpdatedTurn = state.turn;
    if (state.turn % 3 === 0) {
      state.logs.unshift(`🛰️ 战区情报：【${faction.shortName}】的战略目标转向【${target.name}】。`);
    }
  }
}

function refreshDiplomaticStatuses(state: GameState) {
  for (const faction of state.factions) {
    if (faction.id === 'player' || faction.eliminated) continue;
    faction.diplomaticStatus = faction.isVassal ? 'vassal' : faction.isAllied ? 'allied' : faction.relation <= -60 ? 'war' : faction.relation >= 35 ? 'truce' : 'neutral';
  }
}

function ensureFactionRelations(state: GameState) {
  if (!state.factionRelations || typeof state.factionRelations !== 'object') state.factionRelations = {};
  for (const faction of state.factions) {
    if (!state.factionRelations[faction.id]) state.factionRelations[faction.id] = {};
    for (const other of state.factions) {
      if (faction.id === other.id) continue;
      if (typeof state.factionRelations[faction.id][other.id] !== 'number') state.factionRelations[faction.id][other.id] = 0;
    }
  }
}

function getFactionRelation(state: GameState, firstId: string, secondId: string): number {
  ensureFactionRelations(state);
  return state.factionRelations?.[firstId]?.[secondId] ?? 0;
}

function setFactionRelation(state: GameState, firstId: string, secondId: string, value: number) {
  ensureFactionRelations(state);
  const next = Math.max(-100, Math.min(100, Math.round(value)));
  state.factionRelations![firstId][secondId] = next;
  state.factionRelations![secondId][firstId] = next;
}

function getFactionPact(state: GameState, firstId: string, secondId: string): FactionPact | undefined {
  return (state.factionPacts ?? []).find(
    (pact) => (pact.firstFactionId === firstId && pact.secondFactionId === secondId) || (pact.firstFactionId === secondId && pact.secondFactionId === firstId)
  );
}

function addFactionPact(state: GameState, firstId: string, secondId: string, type: FactionPact['type']) {
  if (!state.factionPacts) state.factionPacts = [];
  state.factionPacts.push({ firstFactionId: firstId, secondFactionId: secondId, type, formedTurn: state.turn, expiresTurn: state.turn + (type === 'war' ? 6 : 4) });
}

function updateFactionInteractions(state: GameState) {
  ensureFactionRelations(state);
  state.factionPacts = (state.factionPacts ?? []).filter((pact) => pact.expiresTurn > state.turn);
  const factions = state.factions.filter((faction) => faction.id !== 'player' && !faction.eliminated);
  for (let i = 0; i < factions.length; i += 1) {
    for (let j = i + 1; j < factions.length; j += 1) {
      const first = factions[i];
      const second = factions[j];
      const relation = getFactionRelation(state, first.id, second.id);
      const sharedBorder = state.nodes.some(
        (node) => node.ownerId === first.id && node.neighbors.some((neighborId) => state.nodes.find((neighbor) => neighbor.id === neighborId)?.ownerId === second.id)
      );
      const sameTradeGoal = first.strategyGoal === 'trade' && second.strategyGoal === 'trade';
      const conflictGoals = first.strategyGoal === 'raid' || second.strategyGoal === 'raid' || first.strategyGoal === 'expand' || second.strategyGoal === 'expand';
      const drift = sharedBorder ? -2 : sameTradeGoal ? 2 : conflictGoals ? -1 : 0;
      setFactionRelation(state, first.id, second.id, relation + drift);
      const updatedRelation = getFactionRelation(state, first.id, second.id);
      let pact = getFactionPact(state, first.id, second.id);

      if (!pact && updatedRelation <= -55 && sharedBorder) {
        addFactionPact(state, first.id, second.id, 'war');
        pact = getFactionPact(state, first.id, second.id);
        state.logs.unshift(`⚔️ 势力关系升级：【${first.shortName}】与【${second.shortName}】签署战区宣战令，边境冲突进入战争状态。`);
      } else if (!pact && updatedRelation >= 45 && first.relation <= -15 && second.relation <= -15) {
        addFactionPact(state, first.id, second.id, 'military');
        pact = getFactionPact(state, first.id, second.id);
        state.logs.unshift(`🤝 共同敌人：【${first.shortName}】与【${second.shortName}】建立军事互保，开始协调对黑铁社的压力。`);
      } else if (!pact && updatedRelation >= 38 && !sharedBorder) {
        addFactionPact(state, first.id, second.id, 'trade');
        pact = getFactionPact(state, first.id, second.id);
        state.logs.unshift(`📦 贸易协定：【${first.shortName}】与【${second.shortName}】建立互保贸易航线。`);
      }

      if (pact?.type === 'military' && state.turn % 3 === 0) {
        const target = state.nodes.find(
          (node) => node.ownerId === 'player' && node.neighbors.some((neighborId) => {
            const neighbor = state.nodes.find((candidate) => candidate.id === neighborId);
            return neighbor?.ownerId === first.id || neighbor?.ownerId === second.id;
          })
        );
        if (target) {
          target.siegeTurns = Math.min(3, (target.siegeTurns ?? 0) + 1);
          const fleet = (state.enemyFleets ?? []).find((enemy) => enemy.factionId === first.id || enemy.factionId === second.id);
          if (fleet) fleet.power += 130;
          state.logs.unshift(`🛰️ 联合军援：【${first.shortName}】与【${second.shortName}】向【${target.name}】方向增派协同军势。`);
        }
      } else if (pact?.type === 'trade' && state.turn % 4 === 0) {
        first.credits += 1000;
        second.credits += 1000;
      }

      if (state.turn % 3 === 0 && sharedBorder && updatedRelation <= -40 && Math.random() < 0.55) {
        const contested = state.nodes
          .filter((node) => node.ownerId === first.id || node.ownerId === second.id)
          .sort((a, b) => a.garrisonPower - b.garrisonPower)[0];
        if (contested) {
          contested.garrisonPower = Math.max(320, contested.garrisonPower - 140);
          const frontFleet = (state.enemyFleets ?? []).find((fleet) => fleet.factionId === first.id || fleet.factionId === second.id);
          if (frontFleet) frontFleet.power += 100;
          state.logs.unshift(`🔥 势力冲突：【${first.shortName}】与【${second.shortName}】在【${contested.name}】爆发边境摩擦，守军与前线军势受到影响。`);
        }
      } else if (state.turn % 4 === 0 && !sharedBorder && updatedRelation >= 38 && Math.random() < 0.45) {
        first.credits += 1800;
        second.credits += 1800;
        state.logs.unshift(`🤝 势力互动：【${first.shortName}】与【${second.shortName}】签署贸易互保协议，双方获得资金补给。`);
      }
    }
  }
}

function advanceAiFactionExpansion(state: GameState) {
  // The first four turns are a protected development window for the player.
  const expansionChance = state.turn < 5 ? 0 : state.turn < 9 ? 0.18 : state.turn < 13 ? 0.28 : 0.38;
  if (expansionChance <= 0) return;
  const factions = state.factions.filter((faction) => faction.id !== 'player' && !faction.eliminated);
  let expansionCount = 0;

  for (const faction of factions) {
    if (expansionCount >= 1 || Math.random() > expansionChance) continue;
    const candidates = state.nodes
      .filter((node) => node.ownerId === 'neutral' && node.neutralUnit && node.neighbors.some((neighborId) => state.nodes.find((neighbor) => neighbor.id === neighborId)?.ownerId === faction.id))
      .sort((a, b) => scoreStrategicTarget(state, faction.id, b) - scoreStrategicTarget(state, faction.id, a));
    const target = candidates[0];
    if (!target || target.garrisonPower > 2600) continue;

    target.ownerId = faction.id;
    target.neutralUnit = undefined;
    target.garrisonPower = Math.max(850, Math.round(target.garrisonPower * 0.78));
    target.morale = Math.max(42, target.morale - 8);
    faction.credits = Math.max(0, faction.credits - 2200);
    state.lastExpansionFactionId = faction.id;
    expansionCount += 1;
    state.logs.unshift(`🏴 势力扩张：【${faction.shortName}】吞并了中立据点【${target.name}】，开始向前线投射影响力。`);
    if (!state.activeEvent && !state.triggeredEventIds.includes('evt_frontier_expansion')) {
      state.activeEvent = STORY_EVENTS.evt_frontier_expansion;
      state.triggeredEventIds.push('evt_frontier_expansion');
    }
  }

  if (state.turn === 5 && expansionCount === 0) {
    state.logs.unshift('🛰️ 战区情报：前线封锁期结束，各势力开始争夺中立据点。');
  }
}

function findEnemyFleetStep(state: GameState, startId: string, targetId: string): { step?: string; distance: number } {
  if (startId === targetId) return { step: startId, distance: 0 };
  const queue: string[] = [startId];
  const parent = new Map<string, string | null>([[startId, null]]);
  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const current = state.nodes.find((node) => node.id === currentId);
    if (!current) continue;
    for (const neighborId of current.neighbors) {
      if (parent.has(neighborId)) continue;
      parent.set(neighborId, currentId);
      if (neighborId === targetId) {
        const path: string[] = [targetId];
        let cursor = targetId;
        while (parent.get(cursor)) {
          cursor = parent.get(cursor)!;
          path.unshift(cursor);
        }
        return { step: path[1], distance: path.length - 1 };
      }
      queue.push(neighborId);
    }
  }
  return { distance: Number.POSITIVE_INFINITY };
}

function advanceEnemyFleets(state: GameState) {
  if (!Array.isArray(state.enemyFleets) || state.enemyFleets.length === 0) return;
  const playerNodes = state.nodes.filter((node) => node.ownerId === 'player');
  if (playerNodes.length === 0) return;

  for (const enemy of state.enemyFleets) {
    const faction = state.factions.find((fac) => fac.id === enemy.factionId);
    if (!faction || faction.eliminated || faction.isAllied) continue;
    const targets = playerNodes
      .map((target) => ({ target, route: findEnemyFleetStep(state, enemy.nodeId, target.id) }))
      .filter((entry) => Number.isFinite(entry.route.distance))
      .sort((a, b) => (a.route.distance - b.route.distance) || ((b.target.strategicValue ?? 0) - (a.target.strategicValue ?? 0)));
    const target = targets[0];
    if (!target) continue;

    enemy.targetNodeId = target.target.id;
    if (!target.route.step || target.route.step === target.target.id) {
      enemy.stance = 'siege';
      target.target.siegeTurns = Math.min(3, (target.target.siegeTurns ?? 0) + 1);
      target.target.garrisonPower = Math.max(320, target.target.garrisonPower - Math.round(enemy.power * 0.035));
      state.logs.unshift(`⚔️ 敌方军势抵达【${target.target.name}】外围，【${faction.shortName}】开始第 ${target.target.siegeTurns} 旬围攻。`);
    } else {
      enemy.nodeId = target.route.step;
      enemy.stance = faction.strategyGoal === 'raid' ? 'raid' : 'advance';
      if (state.turn % 2 === 0) {
        const stepNode = state.nodes.find((node) => node.id === enemy.nodeId);
        state.logs.unshift(`🚩 前线军势移动：【${faction.shortName}】的${enemy.name}推进至【${stepNode?.name ?? enemy.nodeId}】。`);
      }
    }
  }
}

function updateCampaignChapter(state: GameState) {
  const currentId = state.chapterId ?? 'prologue';
  const ownedNodes = state.nodes.filter((node) => node.ownerId === 'player');
  const ownsBasin = ownedNodes.some((node) => node.regionId === 'dawn_basin');
  const hasAlliance = state.factions.some((faction) => faction.id !== 'player' && (faction.isAllied || faction.isVassal));
  const nextId =
    currentId === 'prologue' && state.turn >= 3
      ? 'frontier_war'
      : currentId === 'frontier_war' && ownedNodes.length >= 3 && (state.chapterFlags ?? []).includes('milestone:first_capture')
        ? 'basin_crisis'
        : currentId === 'basin_crisis' && ownsBasin && (state.chapterFlags ?? []).includes('milestone:basin_charter')
          ? 'faction_wars'
          : currentId === 'faction_wars' && hasAlliance && (state.chapterFlags ?? []).includes('milestone:frontline_defense')
            ? 'iron_banner'
            : currentId;

  if (nextId !== currentId) {
    state.chapterId = nextId;
    state.chapterProgress = 0;
    state.chapterFlags = [...(state.chapterFlags ?? []), currentId];
    const chapter = CAMPAIGN_CHAPTERS[nextId];
    state.logs.unshift(`📖 ${chapter.title}：${chapter.briefing}`);
  } else {
    const progress =
      currentId === 'prologue'
        ? Math.min(100, Math.round((state.turn / 3) * 100))
        : currentId === 'frontier_war'
          ? Math.min(100, Math.round((ownedNodes.length / 3) * 75) + ((state.chapterFlags ?? []).includes('milestone:first_capture') ? 25 : 0))
          : currentId === 'basin_crisis'
            ? ownsBasin ? ((state.chapterFlags ?? []).includes('milestone:basin_charter') ? 100 : 70) : Math.min(60, Math.round((state.turn / 6) * 60))
            : currentId === 'faction_wars'
              ? hasAlliance ? ((state.chapterFlags ?? []).includes('milestone:frontline_defense') ? 100 : 70) : Math.min(60, Math.round((state.turn / 9) * 60))
              : Math.min(100, Math.round((ownedNodes.length / CAMPAIGN_BALANCE.victoryNodeTarget) * 100));
    state.chapterProgress = progress;
  }
}

function chooseAiPoiWinner(state: GameState, poi: WildPoi) {
  const aiFactions = state.factions.filter((f) => f.id !== 'player' && !f.eliminated);
  if (aiFactions.length === 0) return undefined;
  const node = state.nodes.find((n) => n.id === poi.nodeId);
  if (!node) return aiFactions[Math.floor(Math.random() * aiFactions.length)];
  return aiFactions
    .map((faction) => {
      const goal = faction.strategyGoal ?? 'expand';
      const goalBonus = goal === 'mine' && poi.type === 'vein' ? 32 : goal === 'trade' && poi.type === 'salvage' ? 24 : goal === 'raid' && poi.guarded ? 18 : 0;
      return { faction, score: scoreStrategicTarget(state, faction.id, node) + goalBonus + Math.random() * 12 };
    })
    .sort((a, b) => b.score - a.score)[0].faction;
}

export function advanceXun(state: GameState): GameState {
  const next = structuredClone(state);
  const previousCredits = state.credits;
  const previousAlloy = state.alloy;
  const previousNodeCount = state.nodes.filter((n) => n.ownerId === 'player').length;
  next.operationPointsMax = next.operationPointsMax ?? DEFAULT_OPERATION_POINTS;
  next.operationPoints = next.operationPointsMax;
  refreshDiplomaticStatuses(next);
  next.turn += 1;
  updateFactionInteractions(next);
  advanceAiFactionExpansion(next);
  updateCampaignChapter(next);

  if (next.xun < 3) {
    next.xun = (next.xun + 1) as 1 | 2 | 3;
  } else {
    next.xun = 1;
    if (next.month < 12) next.month += 1;
    else {
      next.month = 1;
      next.year += 1;
    }
  }

  // Reset fleet movement & passive supply/repair on own nodes
  for (const fleet of next.fleets) {
    fleet.movedThisTurn = false;
    const node = next.nodes.find((n) => n.id === fleet.nodeId);
    if (node && (node.ownerId === 'player' || next.factions.find((f) => f.id === node.ownerId)?.isAllied)) {
      fleet.supply = 100;
      depositFleetCargo(next, fleet.id);
      fleet.warship.currentHp = Math.min(fleet.warship.maxHp, fleet.warship.currentHp + 350);
      for (const mid of fleet.mechIds) {
        const m = next.mechs.find((x) => x.id === mid);
        if (m && m.currentHp < m.maxHp) {
          m.currentHp = Math.min(m.maxHp, m.currentHp + Math.round(m.maxHp * 0.12));
        }
      }
    } else {
      const region = node?.regionId ? MARS_REGIONS[node.regionId] : undefined;
      const connectedToOwnedNode = Boolean(node?.neighbors.some((id) => next.nodes.find((n) => n.id === id)?.ownerId === 'player'));
      const terrainDrain = Math.round(((region?.movementCost ?? 1) - 1) * 8);
      const isolationDrain = connectedToOwnedNode ? 0 : 5;
      fleet.supply = Math.max(0, fleet.supply - 12 - terrainDrain - isolationDrain);
      if (fleet.supply <= 25) {
        next.logs.unshift(`⚠️ 【${fleet.name}】补给仅剩 ${fleet.supply}%，请沿相邻己方据点建立补给线。`);
      }
    }

    // Intercept risk if player fleet is carrying loot in enemy/neutral space!
    const carryingLoot =
      fleet.cargo.credits > 0 || fleet.cargo.alloy > 0 || fleet.cargo.parts.length > 0;
    if (carryingLoot && node && node.ownerId !== 'player' && Math.random() < 0.25) {
      next.logs.unshift(
        `🚨 警报！满载战利品的【${fleet.name}】在 ${node.name} 遭赤砂海盗骚扰，损失部分零散物资，请尽快回港！`
      );
      fleet.cargo.credits = Math.round(fleet.cargo.credits * 0.85);
    }
  }

  // Passive repair & turn resets for owned nodes
  if (next.turn % 2 === 0) {
    next.policyPoints = (next.policyPoints ?? 0) + 1;
  }
  for (const node of next.nodes) {
    node.exploredThisTurn = false;
    node.recruitedThisTurn = false;
    node.conscriptCountThisTurn = 0;
    node.exploreCountThisTurn = 0;
    if (node.ownerId === 'player') {
      if (hasPolicy(next, 'pol_finance_web')) {
        node.morale = Math.min(100, node.morale + 3);
      }
      if (node.garrisonMechIds?.length) {
        for (const mid of node.garrisonMechIds) {
          const m = next.mechs.find((x) => x.id === mid);
          if (m && m.currentHp < m.maxHp) {
            m.currentHp = Math.min(m.maxHp, m.currentHp + Math.round(m.maxHp * 0.15));
          }
        }
      }
      // Monthly ancient relic dig roll!
      if (next.xun === 1 && (node.buildings ?? []).includes('bld_relic_dig') && Math.random() < 0.45) {
        const part = rollRandomSalvagePart(2, true);
        next.inventoryParts.push(part);
        next.logs.unshift(`🏛️ 【${node.name}】古代遗迹挖掘井有重大发现！挖出完整部件【${part.name}】！`);
      }
    }
  }

  // Hostile AI counter-attack check on undefended/weakly-defended border player nodes (from turn 4+)
  if (next.turn >= 4 && !next.pendingBattle && !next.activeEvent) {
    advanceEnemyFleets(next);
    const myNodes = next.nodes.filter((n) => n.ownerId === 'player');
    if (myNodes.length >= 2) {
      // Hostile factions press the frontier between battles. This creates a visible siege
      // clock, drains exposed garrisons and increases the chance of a defense battle.
      for (const node of myNodes) {
        const hostileNeighbor = node.neighbors
          .map((id) => next.nodes.find((x) => x.id === id))
          .find((nb) => {
            if (!nb || nb.ownerId === 'player' || nb.ownerId === 'neutral') return false;
            const fac = next.factions.find((f) => f.id === nb.ownerId);
            return fac && !fac.eliminated && !fac.isAllied && fac.relation <= -15;
          });
        const hasParkedFleet = next.fleets.some((f) => f.factionId === 'player' && f.nodeId === node.id);
        if (!hostileNeighbor || hasParkedFleet) {
          node.siegeTurns = 0;
          continue;
        }
        if (Math.random() < 0.34) {
          node.siegeTurns = Math.min(3, (node.siegeTurns ?? 0) + 1);
          node.garrisonPower = Math.max(320, node.garrisonPower - 90);
          const fac = next.factions.find((f) => f.id === hostileNeighbor.ownerId);
          next.logs.unshift(`🧱 前线推进：【${fac?.shortName ?? '敌军'}】围压【${node.name}】，守军战力下降，围攻第 ${node.siegeTurns} 旬。`);
        }
      }
      const vulnerable = myNodes.find((n) => {
        const hasParkedFleet = next.fleets.some((f) => f.factionId === 'player' && f.nodeId === n.id);
        const defEP = getNodeDefenseEP(next, n);
        const hostileNeighbor = n.neighbors
          .map((id) => next.nodes.find((x) => x.id === id))
          .find((nb) => {
            if (!nb || nb.ownerId === 'player' || nb.ownerId === 'neutral') return false;
            const fac = next.factions.find((f) => f.id === nb.ownerId);
            return fac && !fac.eliminated && !fac.isAllied && fac.relation <= -15;
          });
        return Boolean(hostileNeighbor) && (!hasParkedFleet || defEP < 1500);
      });

      if (vulnerable && Math.random() < ((vulnerable.siegeTurns ?? 0) >= 2 ? 0.42 : 0.24)) {
        const attackerNode = vulnerable.neighbors
          .map((id) => next.nodes.find((x) => x.id === id))
          .find((nb) => {
            if (!nb || nb.ownerId === 'player' || nb.ownerId === 'neutral') return false;
            const fac = next.factions.find((f) => f.id === nb.ownerId);
            return fac && !fac.eliminated && !fac.isAllied && fac.relation <= -15;
          });
        if (attackerNode) {
          const attackerFac = next.factions.find((f) => f.id === attackerNode.ownerId)!;
          const raidPower = Math.max(1050, Math.round(attackerNode.garrisonPower * 0.72));
          const enemyForce = generateEnemyForce(raidPower, attackerFac.id, vulnerable.env, raidPower >= 1500);
          const defendingFleet = next.fleets.find((f) => f.factionId === 'player' && f.nodeId === vulnerable.id);
          next.pendingBattle = {
            id: `btl_def_${Date.now()}`,
            title: `据点防卫战：${vulnerable.name}（${attackerFac.shortName}来袭！）`,
            env: vulnerable.env,
            surfaceTerrain: vulnerable.terrain,
            nodeId: vulnerable.id,
            kind: 'defense',
            objective: 'defense',
            playerFleetId: defendingFleet?.id ?? 'garrison_only',
            enemyFactionId: attackerFac.id,
            enemyName: `${attackerFac.shortName}奇袭部队`,
            enemyWarship: enemyForce.enemyWarship,
            enemyMechs: enemyForce.enemyMechs,
            enemyPilots: enemyForce.enemyPilots,
            rewardCredits: 6000,
            rewardAlloy: 35,
          };
          next.logs.unshift(`🚨 紧急军情！【${attackerFac.shortName}】趁虚奇袭我方据点【${vulnerable.name}】！`);
        }
      }
    }
  }

  // Pilot fatigue recovery & injury tick
  for (const p of next.pilots) {
    p.neuralFatigue = Math.max(0, p.neuralFatigue - 10);
    if (p.injuredTurns > 0) p.injuredTurns -= 1;
  }

  // Market alloy price fluctuation each xun (85 - 205)
  const priceDelta = Math.round((Math.random() - 0.48) * 48);
  const nextPrice = Math.max(85, Math.min(205, (next.marketAlloyPrice || 135) + priceDelta));
  next.marketAlloyPrice = nextPrice;
  next.marketTrend = nextPrice >= 165 ? 'surge' : nextPrice <= 110 ? 'crash' : 'normal';
  if (next.marketTrend === 'surge') {
    next.logs.unshift(`📈 黑市快讯：战区军火需求暴涨，稀有合金收购价飙升至 ${nextPrice} 信用/单位！`);
  } else if (next.marketTrend === 'crash') {
    next.logs.unshift(`📉 黑市快讯：火星矿产抛售，稀有合金跌至 ${nextPrice} 信用/单位，抄底良机！`);
  }

  // Monthly settlement on xun === 1
  if (next.xun === 1) {
    next.recruitPool = generateRecruitPool(next.turn);
    const econ = getPlayerMonthlyEconomy(next);
    next.credits += econ.netCredits;
    next.alloy += econ.incomeAlloy;
    next.logs.unshift(
      `📊 ${next.month}月初结算：税收/朝贡 +${econ.incomeCredits.toLocaleString()}，维护与薪水 -${econ.totalExpense.toLocaleString()}（净变动 ${
        econ.netCredits >= 0 ? '+' : ''
      }${econ.netCredits.toLocaleString()} 信用点，合金 +${econ.incomeAlloy}）。`
    );

    // Two consecutive negative months are recoverable. The third creates a
    // clear defeat state so the economy has meaningful stakes and feedback.
    if (next.credits < 0) {
      next.bankruptcyMonths = (next.bankruptcyMonths ?? 0) + 1;
      next.logs.unshift(`🚨 财务警报：现金流为负（${next.credits.toLocaleString()}），连续破产月 ${next.bankruptcyMonths}/3。`);
    } else {
      next.bankruptcyMonths = 0;
    }

    // Debt defaults by AI factions indebted to player
    for (const f of next.factions) {
      if (f.debtToPlayer > 0 && !f.eliminated) {
        if (f.credits < f.debtToPlayer * 0.35) {
          f.debtDefaults += 1;
          next.logs.unshift(`💳 【${f.name}】无力支付借款利息（违约 ${f.debtDefaults}/2 次），即将满足债务金融吞并条件！`);
        } else {
          const interest = Math.round(f.debtToPlayer * 0.1);
          f.credits -= interest;
          next.credits += interest;
        }
      }
      if (f.isVassal && !f.eliminated) f.vassalTurns += 3;
    }

    // Debt deadline check for player
    if (next.debtToCorp > 0 && next.turn >= next.debtDueTurn) {
      if (next.credits >= next.debtToCorp) {
        next.credits -= next.debtToCorp;
        next.debtToCorp = 0;
        next.renown += 15;
        next.logs.unshift(`🎉 已如期还清赫利俄斯财团全部旧债！社团彻底独立，声望 +15。`);
      } else {
        next.debtDueTurn += 6;
        next.infamy += 10;
        const helios = next.factions.find((f) => f.id === 'helios');
        if (helios) helios.relation = Math.max(-100, helios.relation - 25);
        next.logs.unshift(`⚠️ 债务逾期！赫利俄斯财团对你发出武装催收通牒，关系暴跌！`);
      }
    }
  }

  // Move convoys & collect player node tariffs
  for (const c of next.convoys) {
    c.routeIndex = (c.routeIndex + 1) % c.route.length;
    const currNode = next.nodes.find((n) => n.id === c.route[c.routeIndex]);
    if (currNode && currNode.ownerId === 'player' && currNode.tariffRate > 0) {
      const tax = Math.round((c.cargoCredits + c.cargoAlloy * 120) * (currNode.tariffRate / 100));
      next.credits += tax;
      next.logs.unshift(`🛃 【${currNode.name}】向过境的【${c.name}】征收 ${currNode.tariffRate}% 过境税：+${tax.toLocaleString()} 信用点。`);
      if (currNode.tariffRate >= 30) {
        const owner = next.factions.find((f) => f.id === c.ownerId);
        if (owner) owner.relation = Math.max(-100, owner.relation - 5);
      }
    }
  }

  // Respawn convoys if scarce
  if (next.convoys.length < 2 && Math.random() < 0.5) {
    next.convoys.push({
      id: `cnv_${Date.now()}`,
      name: Math.random() < 0.5 ? '赫利俄斯运矿商队' : '天秤黑市走私船',
      ownerId: Math.random() < 0.5 ? 'helios' : 'libra',
      route: ['N04', 'N05', 'N07', 'N10', 'N12'],
      routeIndex: 0,
      cargoCredits: 16000 + Math.round(Math.random() * 10000),
      cargoAlloy: 65,
      escortPower: 1300 + next.turn * 25,
    });
  }

  // Tick wild POIs + AI grabbing wild POIs
  updateFactionStrategicTargets(next);
  next.wildPois = next.wildPois
    .map((p) => ({ ...p, turnsLeft: p.turnsLeft - 1 }))
    .filter((p) => p.turnsLeft > 0);

  if (next.wildPois.length > 0 && Math.random() < 0.28) {
    const idx = Math.floor(Math.random() * next.wildPois.length);
    const grabbed = next.wildPois[idx];
    const winner = chooseAiPoiWinner(next, grabbed);
    if (winner) {
      winner.credits += grabbed.rewardCredits;
      winner.alloy += grabbed.rewardAlloy;
      next.wildPois.splice(idx, 1);
      next.logs.unshift(`⚡ 星域动态：【${winner.shortName}】抢先一步清空了【${grabbed.name}】！`);
    }
  }

  if (next.wildPois.length < 3 || (next.wildPois.length < 5 && Math.random() < 0.45)) {
    spawnRandomWildPoi(next);
  }

  // Contracts countdown
  next.contracts = next.contracts
    .map((c) => ({ ...c, turnsLeft: c.turnsLeft - 1 }))
    .filter((c) => c.turnsLeft > 0);

  // Trigger story events
  if (!next.activeEvent && next.turn === 2 && !next.triggeredEventIds.includes('evt_debt_notice')) {
    next.activeEvent = STORY_EVENTS.evt_debt_notice;
    next.triggeredEventIds.push('evt_debt_notice');
  } else if (next.turn === 5 && !next.triggeredEventIds.includes('evt_black_market')) {
    next.activeEvent = STORY_EVENTS.evt_black_market;
    next.triggeredEventIds.push('evt_black_market');
  } else if (next.turn === 8 && !next.triggeredEventIds.includes('evt_neural_petition')) {
    next.activeEvent = STORY_EVENTS.evt_neural_petition;
    next.triggeredEventIds.push('evt_neural_petition');
  } else if (
    next.turn === 4 &&
    !next.triggeredEventIds.includes('evt_dawn_basin_charter') &&
    next.nodes.some((n) => n.ownerId === 'player' && n.regionId === 'dawn_basin')
  ) {
    next.activeEvent = STORY_EVENTS.evt_dawn_basin_charter;
    next.triggeredEventIds.push('evt_dawn_basin_charter');
  } else if (
    next.turn === 10 &&
    !next.triggeredEventIds.includes('evt_pilot_khan_vow') &&
    next.pilots.some((pilot) => pilot.id === 'p_khan' && pilot.factionId === 'player')
  ) {
    next.activeEvent = STORY_EVENTS.evt_pilot_khan_vow;
    next.triggeredEventIds.push('evt_pilot_khan_vow');
  } else if (next.turn === 3 && !next.triggeredEventIds.includes('evt_rail_ambush')) {
    next.activeEvent = STORY_EVENTS.evt_rail_ambush;
    next.triggeredEventIds.push('evt_rail_ambush');
  } else if (next.turn === 6 && !next.triggeredEventIds.includes('evt_refugee_flow')) {
    next.activeEvent = STORY_EVENTS.evt_refugee_flow;
    next.triggeredEventIds.push('evt_refugee_flow');
  } else if (next.turn === 7 && !next.triggeredEventIds.includes('evt_pilot_rivalry')) {
    next.activeEvent = STORY_EVENTS.evt_pilot_rivalry;
    next.triggeredEventIds.push('evt_pilot_rivalry');
  } else if (next.turn === 9 && !next.triggeredEventIds.includes('evt_faction_ultimatum')) {
    next.activeEvent = STORY_EVENTS.evt_faction_ultimatum;
    next.triggeredEventIds.push('evt_faction_ultimatum');
  } else if (next.turn === 11 && !next.triggeredEventIds.includes('evt_relic_signal')) {
    next.activeEvent = STORY_EVENTS.evt_relic_signal;
    next.triggeredEventIds.push('evt_relic_signal');
  } else if (next.turn === 13 && !next.triggeredEventIds.includes('evt_final_broadcast')) {
    next.activeEvent = STORY_EVENTS.evt_final_broadcast;
    next.triggeredEventIds.push('evt_final_broadcast');
  }

  // Resolve campaign milestones after the turn has fully settled. This keeps
  // the outcome tied to the visible result of the player's latest decision.
  if (!next.campaignOutcome) {
    const ownedNodes = next.nodes.filter((n) => n.ownerId === 'player').length;
    const alliedFactionCount = next.factions.filter((f) => f.id !== 'player' && !f.eliminated && (f.isAllied || f.isVassal)).length;
    const remainingRivals = next.factions.filter((f) => f.id !== 'player' && !f.eliminated && !f.isAllied).length;
    const tradeHegemonyReady = next.turn >= 12 && ownedNodes >= 6 && next.debtToCorp === 0 && next.credits >= 160000 && (alliedFactionCount > 0 || next.renown >= 45);
    const councilFallReady = next.turn >= 12 && ownedNodes >= 8 && next.infamy >= 60 && remainingRivals <= 2;

    if (tradeHegemonyReady) {
      next.campaignOutcome = {
        status: 'victory',
        endingType: 'trade_hegemony',
        title: '商路霸权协议',
        summary: '黑铁社用清偿债务、稳定商路和势力盟约重写了火星贸易秩序，舰队不必占领每一座城市也能掌握整个战区。',
      };
      next.logs.unshift('🏆 终局达成：黑铁社以经济与外交建立商路霸权！');
    } else if (councilFallReady) {
      next.campaignOutcome = {
        status: 'victory',
        endingType: 'council_fall',
        title: '议会崩落令',
        summary: '高压征服和连续前线胜利击穿了旧议会的权威，火星各地只能在黑铁社的军令下重新分配秩序。',
      };
      next.logs.unshift('🏆 终局达成：旧议会在黑铁社的高压攻势下崩落！');
    } else if (ownedNodes >= CAMPAIGN_BALANCE.victoryNodeTarget) {
      next.campaignOutcome = {
        status: 'victory',
        endingType: 'mars_unity',
        title: '火星统一宣言',
        summary: '黑铁佣兵社控制了火星与近轨道的核心航道，旧秩序只能在你的旗帜下重组。',
      };
      next.logs.unshift('🏆 终局达成：黑铁社控制 12 个据点，火星统一宣言正式发布！');
    } else if (ownedNodes === 0) {
      next.campaignOutcome = {
        status: 'defeat',
        endingType: 'eliminated',
        title: '社团覆灭',
        summary: '最后一个据点失守，黑铁佣兵社被迫解散，幸存者流亡至碎石带。',
      };
      next.logs.unshift('💀 终局失败：黑铁社已失去全部据点。');
    } else if ((next.bankruptcyMonths ?? 0) >= 3) {
      next.campaignOutcome = {
        status: 'defeat',
        endingType: 'bankrupt',
        title: '债务吞噬一切',
        summary: '连续三个月无法维持现金流，财团接管了机库与社团合同。',
      };
      next.logs.unshift('💀 终局失败：连续三个月破产，赫利俄斯财团完成强制接管。');
    }
  }

  const highlights = next.logs.slice(0, 6);
  next.lastTurnBrief = {
    turn: next.turn,
    dateStr: formatDate(next),
    isMonthly: next.xun === 1,
    netCredits: next.credits - previousCredits,
    incomeAlloy: next.alloy - previousAlloy,
    highlights,
  };
  const nextNodeCount = next.nodes.filter((n) => n.ownerId === 'player').length;
  if (previousNodeCount !== nextNodeCount) {
    next.lastTurnBrief.highlights.unshift(`领地变化：${previousNodeCount} → ${nextNodeCount} 个据点`);
  }

  next.logs = next.logs.slice(0, 40);
  return next;
}

export function resolveEventOption(state: GameState, effectId: string): GameState {
  const next = structuredClone(state);
  const helios = next.factions.find((f) => f.id === 'helios');
  const libra = next.factions.find((f) => f.id === 'libra');
  const redsand = next.factions.find((f) => f.id === 'redsand');
  const dir = next.factions.find((f) => f.id === 'directorate');

  switch (effectId) {
    case 'debt_contract':
      next.debtToCorp = Math.max(0, next.debtToCorp - 18000);
      next.credits += 6000;
      if (helios) helios.relation += 10;
      if (redsand) redsand.relation -= 15;
      next.logs.unshift('📜 接下财团清剿单抵债 18,000，收到预付款 6,000 信用点。');
      break;
    case 'debt_libra':
      next.credits += 18000;
      next.debtToCorp += 8000;
      next.debtDueTurn += 6;
      if (libra) libra.relation += 15;
      next.logs.unshift('🥃 九爷借来 18,000 周转金并帮你展期，天秤联合会关系 +15！');
      break;
    case 'debt_rebel':
      next.credits += 12000;
      next.alloy += 50;
      next.infamy += 18;
      if (helios) helios.relation -= 35;
      next.inventoryParts.push(rollRandomSalvagePart(2, false));
      next.logs.unshift('🔥 你当场扣押了财团催债货柜！财团震怒，但军费与装备瞬间宽裕！');
      break;
    case 'bm_buy':
      if (next.credits >= 12000) {
        next.credits -= 12000;
        const p1 = rollRandomSalvagePart(3, true);
        const p2 = rollRandomSalvagePart(2, true);
        next.inventoryParts.push(p1, p2);
        next.logs.unshift(`🎁 盲拍大爆！开出完整稀缺件：【${p1.name}】与【${p2.name}】！`);
      }
      break;
    case 'bm_safe':
      if (next.credits >= 4000) {
        next.credits -= 4000;
        next.alloy += 45;
        const p = rollRandomSalvagePart(2, false);
        next.inventoryParts.push(p);
        next.logs.unshift(`🔧 老扳手精准捡漏：+45 合金与受损件【${p.name}】。`);
      }
      break;
    case 'neural_approve':
      if (next.credits >= 5000) {
        next.credits -= 5000;
        for (const pid of ['p_akira', 'p_sena']) {
          const p = next.pilots.find((x) => x.id === pid);
          if (p && p.neuralTier < 2) {
            p.neuralTier = 2;
            p.melee += 8;
            p.ranged += 8;
            p.reflex += 12;
          }
        }
        if (dir) dir.relation -= 12;
        next.logs.unshift('💉 阿吉与塞娜成功完成 2 阶铁楔改造！全战斗属性暴涨。');
      }
      break;
    case 'neural_refuse':
      next.renown += 8;
      if (dir) dir.relation += 6;
      next.pilots.forEach((p) => {
        if (p.factionId === 'player') p.loyalty = Math.min(100, p.loyalty + 10);
      });
      next.logs.unshift('🛡️ 你拒绝让少年兵冒生命危险，全社团凝聚力与声望大幅提升。');
      break;
    case 'region_basin_trade': {
      next.credits += 8000;
      const basinCities = next.nodes.filter((n) => n.ownerId === 'player' && n.regionId === 'dawn_basin' && n.nodeKind === 'city');
      basinCities.forEach((node) => {
        node.commerceLv = Math.min(5, node.commerceLv + 1);
      });
      next.logs.unshift(`🏛️ 曙光盆地签署贸易章程，${basinCities.length} 座城市商业等级提升，现金流 +8,000。`);
      next.chapterFlags = [...new Set([...(next.chapterFlags ?? []), 'milestone:basin_charter'])];
      break;
    }
    case 'region_basin_fortify': {
      const basinNodes = next.nodes.filter((n) => n.ownerId === 'player' && n.regionId === 'dawn_basin');
      basinNodes.forEach((node) => {
        node.garrisonPower += 520;
        node.morale = Math.max(10, node.morale - 4);
      });
      next.logs.unshift(`🛡️ 曙光盆地进入战区动员状态，${basinNodes.length} 个据点城防 +520。`);
      next.chapterFlags = [...new Set([...(next.chapterFlags ?? []), 'milestone:basin_charter'])];
      break;
    }
    case 'pilot_khan_vow': {
      const khan = next.pilots.find((pilot) => pilot.id === 'p_khan');
      if (khan) khan.loyalty = Math.min(100, khan.loyalty + 12);
      next.renown += 8;
      next.logs.unshift('🚩 可汗把旧旗重新挂上舰桥，黑铁社声望 +8，忠诚部队士气上扬。');
      break;
    }
    case 'pilot_khan_badge': {
      if (next.credits < 3000) {
        next.logs.unshift('💸 改造旧旗的预算不足，识别徽记计划暂缓。');
        break;
      }
      next.credits -= 3000;
      next.renown += 12;
      next.enactedPolicyIds.push('pilot_khan_badge');
      next.logs.unshift('🛡️ 旧旗被改造成黑铁识别徽记，舰队指挥官获得临时战术加成。');
      break;
    }
    case 'frontier_support': {
      if (next.credits < 4500) {
        next.logs.unshift('💸 支援预算不足，边境缓冲带建设暂缓。');
        break;
      }
      next.credits -= 4500;
      const frontierNode = next.nodes
        .filter((node) => node.ownerId === 'player')
        .sort((a, b) => b.neighbors.filter((id) => next.nodes.find((candidate) => candidate.id === id)?.ownerId !== 'player').length - a.neighbors.filter((id) => next.nodes.find((candidate) => candidate.id === id)?.ownerId !== 'player').length)[0];
      if (frontierNode) frontierNode.garrisonPower += 350;
      next.logs.unshift(`🛡️ 边境支援完成：【${frontierNode?.name ?? '前线据点'}】城防 +350。`);
      break;
    }
    case 'frontier_intel': {
      if (next.credits < 2500) {
        next.logs.unshift('💸 侦察预算不足，暂时无法干扰扩张势力。');
        break;
      }
      next.credits -= 2500;
      const expansionFaction = next.lastExpansionFactionId;
      const targetNode = next.nodes
        .filter((node) => node.ownerId === expansionFaction)
        .sort((a, b) => a.garrisonPower - b.garrisonPower)[0];
      if (targetNode) targetNode.garrisonPower = Math.max(320, targetNode.garrisonPower - 220);
      next.logs.unshift(`🛰️ 前线侦察完成：【${targetNode?.name ?? '敌方前线'}】守军 -220。`);
      break;
    }
    case 'frontier_neutrality':
      next.renown += 4;
      next.logs.unshift('🕊️ 黑铁社暂时保持中立，避免被卷入新一轮边境战争。声望 +4。');
      break;
    case 'rail_guard':
      if (next.credits >= 3500) {
        next.credits -= 3500;
        next.fleets.filter((f) => f.factionId === 'player').forEach((f) => { f.supply = Math.min(100, f.supply + 18); });
        next.renown += 3;
        next.logs.unshift('🚚 盐原补给线已恢复，玩家舰队补给 +18，声望 +3。');
      } else next.logs.unshift('💸 护航预算不足，补给车队被迫绕行。');
      break;
    case 'rail_abandon':
      next.alloy = Math.max(0, next.alloy - 25);
      next.logs.unshift('🛰️ 放弃盐原货车，舰队保全行动能力，但损失 25 合金。');
      break;
    case 'refugee_shelter':
      if (next.credits >= 2500) {
        next.credits -= 2500;
        next.nodes.filter((n) => n.ownerId === 'player').forEach((n) => { n.morale = Math.min(100, n.morale + 5); });
        next.logs.unshift('🏠 临时安置区投入使用，所有己方据点民心 +5。');
      } else next.logs.unshift('💸 安置预算不足，难民潮暂时滞留在边境。');
      break;
    case 'refugee_trade':
      next.credits += 4000;
      if (libra) libra.relation = Math.min(100, libra.relation + 8);
      next.nodes.filter((n) => n.ownerId === 'player').forEach((n) => { n.morale = Math.max(10, n.morale - 4); });
      next.logs.unshift('🤝 天秤联合会接收难民，现金 +4,000，关系 +8，但己方据点民心 -4。');
      break;
    case 'pilot_duel': {
      if (next.credits >= 1500) {
        next.credits -= 1500;
        const pilot = next.pilots.filter((p) => p.factionId === 'player' && !p.isPrisonerOf).sort((a, b) => b.level - a.level)[0];
        if (pilot) {
          pilot.xp += 120;
          pilot.loyalty = Math.min(100, pilot.loyalty + 5);
          next.logs.unshift(`🥊 训练赛结束，${pilot.name}获得战术经验，忠诚 +5。`);
        }
      } else next.logs.unshift('💸 训练赛预算不足，王牌赌约暂时搁置。');
      break;
    }
    case 'pilot_command':
      next.pilots.filter((p) => p.factionId === 'player').forEach((p) => { p.loyalty = Math.min(100, p.loyalty + 4); });
      next.renown = Math.max(0, next.renown - 2);
      next.logs.unshift('🎖️ 直接任命老将领队，玩家机师忠诚 +4，声望 -2。');
      break;
    case 'ultimatum_helios':
      if (helios) helios.relation = Math.min(100, helios.relation + 16);
      if (libra) libra.relation = Math.max(-100, libra.relation - 8);
      next.logs.unshift('🏦 黑铁社公开靠向赫利俄斯财团，财团关系 +16，天秤关系 -8。');
      break;
    case 'ultimatum_libra':
      if (libra) libra.relation = Math.min(100, libra.relation + 16);
      if (helios) helios.relation = Math.max(-100, helios.relation - 8);
      next.logs.unshift('🥃 黑铁社公开靠向天秤联合会，联合会关系 +16，财团关系 -8。');
      break;
    case 'ultimatum_neutral':
      next.infamy += 5;
      next.factions.filter((f) => f.id !== 'player' && !f.eliminated && f.relation > -40).forEach((f) => { f.relation = Math.min(100, f.relation + 3); });
      next.logs.unshift('🕊️ 黑铁社拒绝站队，恶名 +5，部分势力对你的独立立场产生好感。');
      break;
    case 'relic_connect':
      next.inventoryParts.push(rollRandomSalvagePart(3, true));
      next.fleets.filter((f) => f.factionId === 'player').forEach((f) => { f.supply = Math.max(10, f.supply - 8); });
      next.logs.unshift('📡 接入地下信标，获得 1 件稀有部件，但所有舰队补给 -8。');
      break;
    case 'relic_destroy':
      next.nodes.filter((n) => n.nodeKind === 'ruins' && n.ownerId !== 'player').forEach((n) => { n.garrisonPower = Math.max(320, n.garrisonPower - 240); });
      next.renown += 4;
      next.logs.unshift('💥 地下信标被摧毁，遗迹守军战力下降，声望 +4。');
      break;
    case 'final_trade':
      next.credits += 10000;
      next.renown += 8;
      next.logs.unshift('📣 铁旗宣言宣布建立自由商路，现金 +10,000，声望 +8。');
      break;
    case 'final_war':
      next.nodes.filter((n) => n.ownerId === 'player').forEach((n) => { n.garrisonPower += 180; });
      next.infamy += 6;
      next.logs.unshift('📣 铁旗宣言宣布进入战时体制，己方据点城防 +180，恶名 +6。');
      break;
    default:
      break;
  }
  next.activeEvent = null;
  return next;
}

export function performNeuralSurgery(state: GameState, pilotId: string): { next: GameState; message: string } {
  const next = structuredClone(state);
  const p = next.pilots.find((x) => x.id === pilotId);
  if (!p || p.neuralTier >= 3 || p.isDisabled) {
    return { next, message: '该机师无法继续接受铁楔改造。' };
  }

  const targetTier = (p.neuralTier + 1) as 1 | 2 | 3;
  const cost = targetTier === 1 ? 4000 : targetTier === 2 ? 12000 : 28000;
  if (next.credits < cost) {
    return { next, message: `信用点不足（需要 ${cost.toLocaleString()}）。` };
  }
  next.credits -= cost;

  const techOfficer = next.pilots.find((x) => x.id === 'p_buck' && x.factionId === 'player');
  const techBonus = techOfficer ? Math.floor((techOfficer.tech - 60) / 10) * 4 : 0;
  const baseRate = targetTier === 1 ? 80 : targetTier === 2 ? 60 : 35;
  const successRate = Math.min(95, baseRate + techBonus);
  const roll = Math.random() * 100;

  const dir = next.factions.find((f) => f.id === 'directorate');
  if (dir) dir.relation = Math.max(-100, dir.relation - 5);

  if (roll <= successRate) {
    p.neuralTier = targetTier;
    p.reflex = Math.min(99, p.reflex + (targetTier === 3 ? 15 : 10));
    p.melee = Math.min(99, p.melee + (targetTier === 3 ? 12 : 7));
    p.ranged = Math.min(99, p.ranged + (targetTier === 3 ? 12 : 7));
    const msg = `💉 手术成功！（成功率 ${successRate}%）${p.name} 晋升【铁楔 ${targetTier} 阶】，反应/近战/射击大幅飙升！`;
    next.logs.unshift(msg);
    return { next, message: msg };
  } else {
    p.injuredTurns = 3;
    p.neuralFatigue = Math.min(90, p.neuralFatigue + 35);
    p.loyalty = Math.max(20, p.loyalty - 8);
    const msg = `⚠️ 手术排异反应！（成功率 ${successRate}%）${p.name} 重伤休养 3 旬，神经反噬上升。`;
    next.logs.unshift(msg);
    return { next, message: msg };
  }
}

export function performDiplomacyAction(
  state: GameState,
  factionId: string,
  action: 'gift' | 'aid' | 'declare_war' | 'propose_truce' | 'ally' | 'vassalize' | 'lend' | 'annex_intimidate' | 'annex_peace' | 'annex_debt' | 'scheme_bait' | 'scheme_strike'
): { next: GameState; message: string } {
  const next = structuredClone(state);
  const fac = next.factions.find((f) => f.id === factionId);
  if (!fac || fac.eliminated) return { next, message: '目标势力不存在。' };

  const myEP = getPlayerTotalEP(next);
  const facPower = Math.max(500, getFactionTotalPower(next, factionId));
  const facNodes = next.nodes.filter((n) => n.ownerId === factionId);

  if (action === 'gift') {
    if (next.credits < 5000) return { next, message: '信用点不足（需 5,000）。' };
    next.credits -= 5000;
    fac.relation = Math.min(100, fac.relation + 18);
    const msg = `🤝 向【${fac.name}】赠送军备礼金，关系提升至 ${fac.relation}。`;
    next.logs.unshift(msg);
    return { next, message: msg };
  }

  if (action === 'aid') {
    if (next.credits < 7000 || next.alloy < 30) return { next, message: '军援需要 7,000 信用点和 30 合金。' };
    next.credits -= 7000;
    next.alloy -= 30;
    fac.credits += 6000;
    fac.relation = Math.min(100, fac.relation + 14);
    next.logs.unshift(`🚚 向【${fac.name}】输送军援，关系提升至 ${fac.relation}，共同敌人压力暂时缓解。`);
    return { next, message: `已向【${fac.name}】送出军援。` };
  }

  if (action === 'declare_war') {
    fac.isAllied = false;
    fac.isVassal = false;
    fac.relation = -80;
    next.logs.unshift(`⚔️ 对【${fac.name}】宣战，双方进入全面敌对状态。`);
    return { next, message: `已对【${fac.name}】宣战。` };
  }

  if (action === 'propose_truce') {
    if (next.credits < 6000) return { next, message: '提议停战需要 6,000 信用点作为谈判成本。' };
    if (fac.relation > -20) return { next, message: '当前关系尚未恶化到需要停战谈判的程度。' };
    next.credits -= 6000;
    fac.relation = Math.min(10, fac.relation + 35);
    next.logs.unshift(`🕊️ 与【${fac.name}】签署临时停战协议，前线获得喘息。`);
    return { next, message: `【${fac.name}】接受了临时停战。` };
  }

  if (action === 'ally') {
    if (fac.relation < 45) return { next, message: '关系需达到 +45 以上方可结盟。' };
    fac.isAllied = true;
    const msg = `⭐ 与【${fac.name}】正式缔结攻守同盟！共享港口补给。`;
    next.logs.unshift(msg);
    return { next, message: msg };
  }

  if (action === 'vassalize') {
    if (fac.relation < 35 || myEP < facPower * 1.4) {
      return { next, message: '需要关系 ≥ +35 且我方舰队战力达到对方 1.4 倍以上。' };
    }
    fac.isVassal = true;
    fac.isAllied = true;
    const msg = `👑 【${fac.name}】臣服为我方附庸社团！每月向我方朝贡信用点。`;
    next.logs.unshift(msg);
    return { next, message: msg };
  }

  if (action === 'lend') {
    if (next.credits < 15000) return { next, message: '信用点不足（放贷需 15,000）。' };
    next.credits -= 15000;
    fac.debtToPlayer += 22000;
    fac.credits += 12000;
    fac.relation = Math.min(100, fac.relation + 10);
    const msg = `💳 向【${fac.name}】发放高利贷（债权累计 ${fac.debtToPlayer.toLocaleString()}），等待其违约即可触发金融吞并！`;
    next.logs.unshift(msg);
    return { next, message: msg };
  }

  if (action === 'annex_intimidate') {
    if (myEP < facPower * 1.8 || facNodes.length > 2) {
      return { next, message: '威慑劝降需我方战力 ≥ 对方 1.8 倍且对方据点 ≤ 2 座。' };
    }
    facNodes.forEach((n) => (n.ownerId = 'player'));
    fac.eliminated = true;
    next.credits += Math.round(fac.credits * 0.5);
    next.alloy += Math.round(fac.alloy * 0.6);
    next.inventoryParts.push(rollRandomSalvagePart(2, true));
    next.renown += 12;
    const msg = `🔥 威慑劝降成功！【${fac.name}】不战而降，全境据点与大半库存归入黑铁社！`;
    next.logs.unshift(msg);
    return { next, message: msg };
  }

  if (action === 'annex_peace') {
    if (!fac.isVassal || fac.relation < 75) {
      return { next, message: '和平整合需对方为附庸且关系 ≥ +75。' };
    }
    const cost = facNodes.length * 10000;
    if (next.credits < cost) return { next, message: `整合资金不足（需 ${cost.toLocaleString()}）。` };
    next.credits -= cost;
    facNodes.forEach((n) => (n.ownerId = 'player'));
    fac.eliminated = true;
    next.alloy += fac.alloy;
    next.inventoryParts.push(rollRandomSalvagePart(3, true));
    next.renown += 18;
    const msg = `🏛️ 和平合并完成！【${fac.name}】正式并入黑铁社，完整接管其据点与稀缺装备！`;
    next.logs.unshift(msg);
    return { next, message: msg };
  }

  if (action === 'annex_debt') {
    if (fac.debtToPlayer < 20000 || (fac.debtDefaults < 1 && fac.debtToPlayer < facPower * 25)) {
      return { next, message: '需持有至少 20,000 债权且对方发生违约（或债权压倒其资产）。' };
    }
    facNodes.forEach((n) => (n.ownerId = 'player'));
    fac.eliminated = true;
    next.alloy += Math.round(fac.alloy * 0.8);
    next.infamy += 8;
    const msg = `💼 债务法拍执行成功！【${fac.name}】破产清算，名下据点与机库全部由黑铁社金融吞并！`;
    next.logs.unshift(msg);
    return { next, message: msg };
  }

  if (action === 'scheme_bait') {
    if (next.credits < 5000) return { next, message: '计谋资金不足（需 5,000）。' };
    next.credits -= 5000;
    facNodes.forEach((n) => (n.garrisonPower = Math.max(600, Math.round(n.garrisonPower * 0.82))));
    const msg = `🦊 【二虎竞食】你向黑市散布假遗迹坐标，诱使【${fac.name}】与周边势力火拼，其各地守备战力削弱 18%！`;
    next.logs.unshift(msg);
    return { next, message: msg };
  }

  if (action === 'scheme_strike') {
    if (next.credits < 6000) return { next, message: '计谋资金不足（需 6,000）。' };
    next.credits -= 6000;
    facNodes.forEach((n) => {
      n.morale = Math.max(20, n.morale - 22);
      n.garrisonPower = Math.max(600, Math.round(n.garrisonPower * 0.88));
    });
    const msg = `✊ 【煽动罢工】你在【${fac.name}】矿区散播传单引发暴动，其据点民心大跌、防卫削弱！`;
    next.logs.unshift(msg);
    return { next, message: msg };
  }

  return { next, message: '' };
}

export function reverseEngineerFrame(state: GameState, partUid: string): { next: GameState; message: string } {
  const next = structuredClone(state);
  const idx = next.inventoryParts.findIndex((p) => p.uid === partUid);
  if (idx === -1) return { next, message: '未找到该零件。' };
  const part = next.inventoryParts[idx];
  if (part.partType !== 'frame') {
    // Disassemble non-frame into alloy
    next.inventoryParts.splice(idx, 1);
    next.alloy += 30;
    const msg = `🔩 拆解【${part.name}】回收 30 单位稀有合金。`;
    next.logs.unshift(msg);
    return { next, message: msg };
  }

  const frame = getFrame(part.partId);
  if (next.credits < 4000) return { next, message: '逆向工程研发费不足（需 4,000 信用点）。' };
  next.credits -= 4000;
  next.inventoryParts.splice(idx, 1);
  if (!next.unlockedFrameIds.includes(frame.id)) {
    next.unlockedFrameIds.push(frame.id);
  }
  const msg = `🔬 逆向拆解成功！永久解锁【${frame.name}】自产蓝图，现在可在机库批量生产！`;
  next.logs.unshift(msg);
  return { next, message: msg };
}

export function resolveDefendingFleetForBattle(state: GameState, ctx: BattleContext) {
  const realFleet = state.fleets.find((f) => f.id === ctx.playerFleetId);
  const node = state.nodes.find((n) => n.id === ctx.nodeId);
  const garrisonIds = ctx.kind === 'defense' ? node?.garrisonMechIds ?? [] : [];

  if (realFleet) {
    return {
      ...realFleet,
      mechIds: Array.from(new Set([...realFleet.mechIds, ...garrisonIds])),
    };
  }

  // Pure base-defense virtual turret command + garrisoned mechs
  return {
    id: 'garrison_only',
    name: `${node?.name ?? '据点'}防卫炮台群`,
    factionId: 'player',
    nodeId: ctx.nodeId,
    warship: {
      id: `turret_${ctx.nodeId}`,
      name: `${node?.name ?? '据点'}防卫炮台`,
      classId: 'shp_cargo',
      factionId: 'player',
      currentHp: 2200 + (node?.garrisonPower ?? 800),
      maxHp: 2200 + (node?.garrisonPower ?? 800),
      modules: { hasRam: false, hasCatapult: true, hasSalvageClaw: false, hasAtmoDrop: true },
    },
    mechIds: garrisonIds,
    supply: 100,
    cargo: { credits: 0, alloy: 0, parts: [] },
    movedThisTurn: false,
  };
}

export function buildNewWarship(
  state: GameState,
  classId: 'shp_cargo' | 'shp_frigate' | 'shp_cruiser',
  spawnNodeId: string
): { next: GameState; message: string; newFleetId?: string } {
  const next = structuredClone(state);
  const specs = {
    shp_cargo: { name: '武装运载舰', costC: 24000, costA: 100, hp: 2800 },
    shp_frigate: { name: '狼牙突击护卫舰', costC: 42000, costA: 180, hp: 4200 },
    shp_cruiser: { name: '阿瑞斯重巡洋舰', costC: 85000, costA: 340, hp: 7500 },
  }[classId];

  if (next.credits < specs.costC || next.alloy < specs.costA) {
    return { next, message: `资源不足（需 ${specs.costC.toLocaleString()} 信用 / ${specs.costA} 合金）。` };
  }

  next.credits -= specs.costC;
  next.alloy -= specs.costA;
  const num = next.fleets.filter((f) => f.factionId === 'player').length + 1;
  const newFleetId = `flt_p_${Date.now()}`;
  const shipNames = ['赤星号', '破晓号', '铁砧号', '猎风号', '黑鸦号', '雷霆号'];
  const shipName = `${shipNames[(num - 2) % shipNames.length]}（${specs.name}）`;

  next.fleets.push({
    id: newFleetId,
    name: `第${num}舰队 · ${shipNames[(num - 2) % shipNames.length]}`,
    factionId: 'player',
    nodeId: spawnNodeId,
    warship: {
      id: `shp_${Date.now()}`,
      name: shipName,
      classId,
      factionId: 'player',
      currentHp: specs.hp,
      maxHp: specs.hp,
      modules: {
        hasRam: classId === 'shp_frigate',
        hasCatapult: true,
        hasSalvageClaw: true,
        hasAtmoDrop: true,
      },
    },
    mechIds: [],
    supply: 100,
    cargo: { credits: 0, alloy: 0, parts: [] },
    movedThisTurn: false,
  });

  const msg = `🚀 新战舰【${shipName}】正式下水！可在机库调配机甲并在星图多线出击。`;
  next.logs.unshift(msg);
  return { next, message: msg, newFleetId };
}

export function assignMechLocation(
  state: GameState,
  mechId: string,
  target: { kind: 'fleet'; fleetId: string } | { kind: 'garrison'; nodeId: string }
): { next: GameState; message: string } {
  const next = structuredClone(state);
  const mech = next.mechs.find((m) => m.id === mechId);
  if (!mech) return { next, message: '未找到该机甲。' };

  if (target.kind === 'fleet') {
    const destFleet = next.fleets.find((f) => f.id === target.fleetId);
    if (!destFleet) return { next, message: '目标舰队不存在。' };
    const cap = destFleet.warship.classId === 'shp_cruiser' ? 10 : destFleet.warship.classId === 'shp_frigate' ? 6 : 4;
    if (!destFleet.mechIds.includes(mechId) && destFleet.mechIds.length >= cap) {
      return { next, message: `【${destFleet.name}】机库已满（上限 ${cap} 台）。` };
    }
  } else {
    const destNode = next.nodes.find((n) => n.id === target.nodeId && n.ownerId === 'player');
    if (!destNode) return { next, message: '只能向己方据点派驻守备机甲。' };
    if (!(destNode.garrisonMechIds ?? []).includes(mechId) && (destNode.garrisonMechIds?.length ?? 0) >= 4) {
      return { next, message: `【${destNode.name}】驻防机库已满（上限 4 台）。` };
    }
  }

  // Remove from all fleets & garrisons first
  next.fleets.forEach((f) => {
    f.mechIds = f.mechIds.filter((id) => id !== mechId);
  });
  next.nodes.forEach((n) => {
    if (n.garrisonMechIds) n.garrisonMechIds = n.garrisonMechIds.filter((id) => id !== mechId);
  });

  if (target.kind === 'fleet') {
    const destFleet = next.fleets.find((f) => f.id === target.fleetId)!;
    destFleet.mechIds.push(mechId);
    return { next, message: `🚀 【${mech.name}】已编入【${destFleet.name}】。` };
  } else {
    const destNode = next.nodes.find((n) => n.id === target.nodeId)!;
    destNode.garrisonMechIds = [...(destNode.garrisonMechIds ?? []), mechId];
    return { next, message: `🛡️ 【${mech.name}】已派驻看守【${destNode.name}】！` };
  }
}

export function reinforceNodeTurrets(state: GameState, nodeId: string): { next: GameState; message: string } {
  const next = structuredClone(state);
  const node = next.nodes.find((n) => n.id === nodeId && n.ownerId === 'player');
  if (!node) return { next, message: '只能强化己方据点城防。' };
  if (next.credits < 6000 || next.alloy < 30) {
    return { next, message: '资源不足（修建防卫炮台需 6,000 信用 / 30 合金）。' };
  }
  next.credits -= 6000;
  next.alloy -= 30;
  node.garrisonPower += 450;
  const msg = `🛡️ 【${node.name}】新建自动防卫炮台阵地，基础城防 +450！`;
  next.logs.unshift(msg);
  return { next, message: msg };
}

export function constructBaseBuilding(
  state: GameState,
  nodeId: string,
  buildingId: string
): { next: GameState; message: string } {
  const next = structuredClone(state);
  const node = next.nodes.find((n) => n.id === nodeId && n.ownerId === 'player');
  const def = getBuildingDef(buildingId);
  if (!node || !def) return { next, message: '无法建造该设施。' };

  const current = node.buildings ?? [];
  if (current.length >= 4) return { next, message: '该据点 4 个建设槽位已满（可先拆除旧设施）。' };

  const discount = hasPolicy(next, 'pol_freeport') ? 0.85 : 1.0;
  const costC = Math.round(def.costCredits * discount);
  const costA = Math.round(def.costAlloy * discount);
  if (next.credits < costC || next.alloy < costA) {
    return { next, message: `资源不足（需 ${costC.toLocaleString()}信用 / ${costA}合金）。` };
  }

  next.credits -= costC;
  next.alloy -= costA;
  node.buildings = [...current, def.id];
  const msg = `🏗️ 【${node.name}】竣工新设施：${def.icon} ${def.name}（${def.shortEffect}）！`;
  next.logs.unshift(msg);
  return { next, message: msg };
}

export function demolishBaseBuilding(
  state: GameState,
  nodeId: string,
  slotIndex: number
): { next: GameState; message: string } {
  const next = structuredClone(state);
  const node = next.nodes.find((n) => n.id === nodeId && n.ownerId === 'player');
  if (!node || !node.buildings || slotIndex < 0 || slotIndex >= node.buildings.length) {
    return { next, message: '未找到要拆除的设施。' };
  }
  if (!consumeOperationPoint(next)) {
    return { next, message: '本旬运营行动点已用尽，请推进下一旬。' };
  }
  const [removedId] = node.buildings.splice(slotIndex, 1);
  const def = getBuildingDef(removedId);
  const refundAlloy = Math.round((def?.costAlloy ?? 20) * 0.5);
  next.alloy += refundAlloy;
  const msg = `🔨 已拆除【${node.name}】的 ${def?.name ?? '设施'}，回收 ${refundAlloy} 合金。`;
  next.logs.unshift(msg);
  return { next, message: msg };
}

export function conscriptAtNode(
  state: GameState,
  nodeId: string,
  mode: 'pilot' | 'militia'
): { next: GameState; message: string } {
  const next = structuredClone(state);
  const node = next.nodes.find((n) => n.id === nodeId && n.ownerId === 'player');
  if (!node) return { next, message: '只能在己方据点执行征兵。' };

  const hasBarracks = (node.buildings ?? []).includes('bld_barracks');
  const halfCost = hasBarracks || hasPolicy(next, 'pol_conscription');
  const repeatPressure = node.conscriptCountThisTurn ?? 0;
  const repeatMultiplier = 1 + Math.min(CAMPAIGN_BALANCE.conscription.maxRepeatCostBonus, repeatPressure * CAMPAIGN_BALANCE.conscription.repeatCostStep);
  const baseCost = mode === 'pilot' ? CAMPAIGN_BALANCE.conscription.pilotCredits : CAMPAIGN_BALANCE.conscription.militiaCredits;
  const cost = Math.round(baseCost * (halfCost ? 0.5 : 1) * repeatMultiplier);
  if (next.credits < cost) return { next, message: `征兵安家费不足（需 ${cost.toLocaleString()}信用）。` };
  if (node.morale < 25) return { next, message: '据点民心过低（<25），民众拒绝应征！请先安抚民心。' };

  next.credits -= cost;
  node.morale = Math.max(15, node.morale - Math.min(14, CAMPAIGN_BALANCE.conscription.baseMoraleLoss + repeatPressure * 2));
  node.conscriptCountThisTurn = repeatPressure + 1;

  if (mode === 'militia') {
    node.garrisonPower += 320;
    const msg = `🪖 【${node.name}】完成地方守备征兵！基础城防 +320。`;
    next.logs.unshift(msg);
    return { next, message: msg };
  }

  const surnames = ['林', '陈', '雷', '高', '陆', '韩', '周', '石', '莫', '唐'];
  const given = ['铁柱', '小狼', '阿强', '山猫', '红隼', '扳手', '风影', '钢牙', '沙暴', '星尘'];
  const name = `${surnames[Math.floor(Math.random() * surnames.length)]}·${given[Math.floor(Math.random() * given.length)]}`;
  const newPilot: Pilot = {
    id: `p_con_${Date.now()}`,
    name,
    factionId: 'player',
    role: 'grunt',
    level: 1,
    xp: 0,
    melee: 54 + Math.floor(Math.random() * 18),
    ranged: 54 + Math.floor(Math.random() * 18),
    reflex: 52 + Math.floor(Math.random() * 16),
    command: 40 + Math.floor(Math.random() * 15),
    tech: 45 + Math.floor(Math.random() * 18),
    charm: 42 + Math.floor(Math.random() * 15),
    neuralTier: Math.random() < 0.35 ? 1 : 0,
    neuralFatigue: 0,
    loyalty: 90,
    traitName: '火星子弟兵',
    traitDesc: '本地征召，月薪极低且忠诚度极高',
    salary: 320,
    injuredTurns: 0,
  };
  next.pilots.push(newPilot);
  const msg = `🧑‍🚀 【${node.name}】征兵入伍！本地新兵【${name}】（月薪仅320）加入黑铁社！`;
  next.logs.unshift(msg);
  return { next, message: msg };
}

export function exploreAtNode(state: GameState, nodeId: string): { next: GameState; message: string } {
  const next = structuredClone(state);
  const node = next.nodes.find((n) => n.id === nodeId && n.ownerId === 'player');
  if (!node) return { next, message: '只能在己方据点探索。' };
  const repeatPressure = node.exploreCountThisTurn ?? 0;
  const exploreCost = Math.round(CAMPAIGN_BALANCE.exploration.baseCredits * (1 + Math.min(CAMPAIGN_BALANCE.exploration.maxRepeatCostBonus, repeatPressure * CAMPAIGN_BALANCE.exploration.repeatCostStep)));
  if (next.credits < exploreCost) return { next, message: `勘探经费不足（需 ${exploreCost.toLocaleString()}信用）。` };

  next.credits -= exploreCost;
  node.exploreCountThisTurn = repeatPressure + 1;
  if (repeatPressure > 0) {
    node.morale = Math.max(15, node.morale - Math.min(8, repeatPressure * CAMPAIGN_BALANCE.exploration.repeatMoraleLoss));
  }
  const salvageMod = hasPolicy(next, 'pol_salvage_act') ? 1.3 : 1.0;
  const roll = Math.random();

  if (roll < 0.34) {
    // Hidden Wild Talent Discovery from Named Pool (三国志据点发掘在野名将!)
    const existingIds = new Set(next.pilots.map((p) => p.id));
    const undiscovered = WILD_TALENT_POOL.filter((w) => !existingIds.has(w.id));
    const talent: Pilot =
      undiscovered.length > 0
        ? { ...structuredClone(undiscovered[Math.floor(Math.random() * undiscovered.length)]), factionId: 'player' }
        : {
            id: `p_exp_${Date.now()}`,
            name: '黑翼·无名老兵',
            factionId: 'player',
            role: 'ace',
            level: 4,
            xp: 0,
            melee: 78 + Math.floor(Math.random() * 14),
            ranged: 76 + Math.floor(Math.random() * 14),
            reflex: 80 + Math.floor(Math.random() * 12),
            command: 70 + Math.floor(Math.random() * 15),
            tech: 68 + Math.floor(Math.random() * 16),
            charm: 62 + Math.floor(Math.random() * 16),
            neuralTier: 2,
            neuralFatigue: 0,
            loyalty: 85,
            traitName: '旧灾厄老兵',
            traitDesc: '在废墟发掘的资深机师',
            skills: ['sk_valor', 'sk_lockon'],
            salary: 900,
            injuredTurns: 0,
          };
    next.pilots.push(talent);
    const msg = `🌟 据点发掘人才！在【${node.name}】发现隐居名将【${talent.name}】（${talent.traitName}），已登庸入队！`;
    next.logs.unshift(msg);
    return { next, message: msg };
  }

  if (roll < 0.58) {
    const part = rollRandomSalvagePart(2, true);
    next.inventoryParts.push(part);
    const msg = `🔧 探索收获！在【${node.name}】废墟里挖出一件完整部件：【${part.name}】！`;
    next.logs.unshift(msg);
    return { next, message: msg };
  }

  if (roll < 0.88) {
    const alloyFound = Math.round((28 + Math.floor(Math.random() * 25)) * salvageMod);
    const cashFound = 3500 + Math.floor(Math.random() * 3500);
    next.alloy += alloyFound;
    next.credits += cashFound;
    const msg = `💎 探索收获！在【${node.name}】发现旧时代秘密仓库：+${cashFound.toLocaleString()}信用 / +${alloyFound}合金！`;
    next.logs.unshift(msg);
    return { next, message: msg };
  }

  next.policyPoints = (next.policyPoints ?? 0) + 1;
  const msg = `📜 探索收获！在【${node.name}】回收旧时代军工档案，获得 +1 战略点 (SP)！`;
  next.logs.unshift(msg);
  return { next, message: msg };
}

export function enactPolicy(state: GameState, policyId: string): { next: GameState; message: string } {
  const next = structuredClone(state);
  const def = getPolicyDef(policyId);
  if (!def) return { next, message: '未知国策。' };
  if ((next.enactedPolicyIds ?? []).includes(policyId)) {
    return { next, message: '该国策已颁布实施。' };
  }
  if ((next.policyPoints ?? 0) < def.costSP) {
    return { next, message: `战略点不足（需 ${def.costSP} SP，每 2 旬或攻占新据点获得）。` };
  }
  next.policyPoints -= def.costSP;
  next.enactedPolicyIds = [...(next.enactedPolicyIds ?? []), policyId];
  const msg = `📜 颁布社团国策《${def.name}》！全局生效：${def.shortEffect}。`;
  next.logs.unshift(msg);
  return { next, message: msg };
}

export function calcPersuadeRate(state: GameState, prisoner: Pilot, withBribe: boolean): number {
  const khan = state.pilots.find((p) => p.id === 'p_khan' && p.factionId === 'player');
  const charm = khan?.charm ?? 70;
  const base = 42 + (charm - 50) * 0.5 + state.renown * 0.35 - (prisoner.loyalty - 50) * 0.45 + (withBribe ? 28 : 0);
  return Math.max(15, Math.min(95, Math.round(base)));
}

export function persuadePrisoner(
  state: GameState,
  pilotId: string,
  withBribe: boolean
): { next: GameState; message: string; success: boolean } {
  const next = structuredClone(state);
  const p = next.pilots.find((x) => x.id === pilotId && x.isPrisonerOf === 'player');
  if (!p) return { next, message: '未找到该战俘。', success: false };

  const bribeCost = withBribe ? 4000 : 0;
  if (next.credits < bribeCost) {
    return { next, message: '礼金不足（重金招降需 4,000 信用点）。', success: false };
  }
  next.credits -= bribeCost;

  const rate = calcPersuadeRate(next, p, withBribe);
  if (Math.random() * 100 <= rate) {
    p.isPrisonerOf = undefined;
    p.factionId = 'player';
    p.loyalty = withBribe ? 78 : 72;
    const msg = `🎉 招降成功！（成功率 ${rate}%）原敌方名将【${p.name}】正式倒戈加入黑铁佣兵社！`;
    next.logs.unshift(msg);
    return { next, message: msg, success: true };
  } else {
    p.loyalty = Math.max(30, p.loyalty - 10); // Weakens their resolve for next attempt!
    const msg = `😤 【${p.name}】暂时拒绝招降（成功率 ${rate}%），但心志已动摇，下次招降更容易！`;
    next.logs.unshift(msg);
    return { next, message: msg, success: false };
  }
}

export function ransomPrisoner(state: GameState, pilotId: string): { next: GameState; message: string } {
  const next = structuredClone(state);
  const idx = next.pilots.findIndex((x) => x.id === pilotId && x.isPrisonerOf === 'player');
  if (idx === -1) return { next, message: '未找到该战俘。' };
  const p = next.pilots[idx];
  const ransom = p.role === 'ace' ? 14000 : 6500;
  next.credits += ransom;
  next.pilots.splice(idx, 1);
  const msg = `💰 将战俘【${p.name}】交回换取赎金 +${ransom.toLocaleString()} 信用点！`;
  next.logs.unshift(msg);
  return { next, message: msg };
}

export function releasePrisoner(state: GameState, pilotId: string): { next: GameState; message: string } {
  const next = structuredClone(state);
  const idx = next.pilots.findIndex((x) => x.id === pilotId && x.isPrisonerOf === 'player');
  if (idx === -1) return { next, message: '未找到该战俘。' };
  const p = next.pilots[idx];
  const fac = next.factions.find((f) => f.id === p.factionId);
  if (fac) fac.relation = Math.min(100, fac.relation + 16);
  next.renown += 6;
  next.pilots.splice(idx, 1);
  const msg = `🕊️ 义释战俘【${p.name}】，声望 +6，与【${fac?.shortName ?? '原势力'}】关系 +16！`;
  next.logs.unshift(msg);
  return { next, message: msg };
}
