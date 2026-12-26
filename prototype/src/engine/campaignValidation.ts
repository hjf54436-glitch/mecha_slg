import { GameState } from '../types';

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
    if (!nodeIds.has(fleet.nodeId)) errors.push(`舰队 ${fleet.id} 位于不存在的据点 ${fleet.nodeId}`);
    if (fleet.supply < 0 || fleet.supply > 100) warnings.push(`舰队 ${fleet.id} 补给超出 0-100 范围`);
  }

  const operationMax = state.operationPointsMax ?? 3;
  const operation = state.operationPoints ?? operationMax;
  if (operationMax < 1 || operationMax > 10) errors.push('运营行动点上限超出合理范围');
  if (operation < 0 || operation > operationMax) warnings.push('运营行动点当前值超出范围');

  return { ok: errors.length === 0, errors, warnings };
}
