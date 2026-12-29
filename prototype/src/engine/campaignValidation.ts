import { BattleObjective, GameState } from '../types';

export interface CampaignValidationReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export function validateCampaignState(state: GameState): CampaignValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const nodeIds = new Set<string>();
  const factionIds = new Set(state.factions.map((f) => f.id));
  const fleetIds = new Set<string>();
  const mechIds = new Set<string>();

  for (const node of state.nodes) {
    if (nodeIds.has(node.id)) errors.push(`重复据点 ID ${node.id}`);
    nodeIds.add(node.id);
    if (node.ownerId !== 'neutral' && !factionIds.has(node.ownerId)) errors.push(`据点 ${node.id} 的势力不存在`);
    if (node.regionId === undefined) warnings.push(`据点 ${node.id} 缺少区域归属`);
    for (const neighborId of node.neighbors) {
      if (!state.nodes.some((other) => other.id === neighborId)) errors.push(`据点 ${node.id} 指向不存在的航道 ${neighborId}`);
    }
  }

  for (const fleet of state.fleets) {
    if (fleetIds.has(fleet.id)) errors.push(`重复舰队 ID ${fleet.id}`);
    fleetIds.add(fleet.id);
    if (!nodeIds.has(fleet.nodeId)) errors.push(`舰队 ${fleet.id} 位于不存在的据点 ${fleet.nodeId}`);
    if (fleet.supply < 0 || fleet.supply > 100) warnings.push(`舰队 ${fleet.id} 补给超出 0-100 范围`);
  }

  for (const mech of state.mechs) {
    if (mechIds.has(mech.id)) errors.push(`重复机甲 ID ${mech.id}`);
    mechIds.add(mech.id);
    if (mech.currentHp < 0 || mech.currentHp > mech.maxHp) warnings.push(`机甲 ${mech.id} 当前耐久超出范围`);
  }

  if (state.chapterProgress !== undefined && (state.chapterProgress < 0 || state.chapterProgress > 100)) {
    warnings.push('章节进度超出 0-100 范围');
  }
  if (state.chapterFlags && new Set(state.chapterFlags).size !== state.chapterFlags.length) {
    warnings.push('章节里程碑存在重复记录');
  }
  if (state.activeEvent && (!state.activeEvent.id || state.activeEvent.options.length === 0)) {
    errors.push('当前事件缺少 ID 或选项');
  }
  if (state.pendingBattle) {
    const validObjectives: BattleObjective[] = ['assault', 'defense', 'intercept', 'salvage', 'capture', 'escort'];
    if (state.pendingBattle.objective && !validObjectives.includes(state.pendingBattle.objective)) errors.push('待处理战斗目标无效');
    if (!nodeIds.has(state.pendingBattle.nodeId)) errors.push('待处理战斗指向不存在的据点');
  }

  const operationMax = state.operationPointsMax ?? 3;
  const operation = state.operationPoints ?? operationMax;
  if (operationMax < 1 || operationMax > 10) errors.push('运营行动点上限超出合理范围');
  if (operation < 0 || operation > operationMax) warnings.push('运营行动点当前值超出范围');

  return { ok: errors.length === 0, errors, warnings };
}
