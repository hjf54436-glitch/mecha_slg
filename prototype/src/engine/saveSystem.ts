import { generateRecruitPool, INITIAL_FACTION_RELATIONS, INITIAL_NODES } from '../data/world';
import { CAMPAIGN_BALANCE } from '../data/campaignBalance';
import { DEFAULT_CAMPAIGN_CHAPTER_ID } from '../data/campaignChapters';
import { GameState } from '../types';
import { formatDate, getPlayerTotalEP } from './strategicEngine';

export interface SaveSlotMeta {
  slotId: string; // 'auto' | 'slot_1' ... 'slot_5'
  label: string;
  savedAt: string;
  dateStr: string;
  turn: number;
  nodeCount: number;
  credits: number;
  alloy: number;
  fleetEP: number;
  capitalName: string;
}

export interface SaveBundle {
  version: number;
  meta: SaveSlotMeta;
  state: GameState;
}

const STORAGE_PREFIX = 'iron_rust_slg_save_v1_';
const CURRENT_SAVE_VERSION = 3;
export const MANUAL_SLOTS = ['slot_1', 'slot_2', 'slot_3', 'slot_4', 'slot_5'] as const;

function buildMeta(slotId: string, label: string, state: GameState): SaveSlotMeta {
  const myNodes = state.nodes.filter((n) => n.ownerId === 'player');
  const fleetNode = state.nodes.find((n) => n.id === state.fleets[0]?.nodeId);
  return {
    slotId,
    label,
    savedAt: new Date().toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    dateStr: formatDate(state),
    turn: state.turn,
    nodeCount: myNodes.length,
    credits: state.credits,
    alloy: state.alloy,
    fleetEP: getPlayerTotalEP(state),
    capitalName: myNodes[0]?.name ?? fleetNode?.name ?? '火星星域',
  };
}

export function saveToSlot(slotId: string, state: GameState, customLabel?: string): SaveSlotMeta | null {
  try {
    // Strip transient battle/encounter modals before saving so loaded state is always clean
    const cleanState: GameState = {
      ...structuredClone(state),
      pendingBattle: null,
      lastBattleResult: null,
      pendingEncounter: null,
    };
    const label =
      customLabel ||
      (slotId === 'auto' ? '自动存档' : `手动存档 ${slotId.replace('slot_', '#')}`);
    const meta = buildMeta(slotId, label, cleanState);
    const bundle: SaveBundle = { version: CURRENT_SAVE_VERSION, meta, state: cleanState };
    localStorage.setItem(STORAGE_PREFIX + slotId, JSON.stringify(bundle));
    return meta;
  } catch {
    return null;
  }
}

export function loadFromSlot(slotId: string): SaveBundle | null {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + slotId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SaveBundle;
    if (
      !parsed ||
      !parsed.state ||
      !Array.isArray(parsed.state.nodes) ||
      !Array.isArray(parsed.state.fleets) ||
      !Array.isArray(parsed.state.mechs) ||
      !Array.isArray(parsed.state.pilots)
    ) {
      return null;
    }
    // Backfill newer fields for older saves
    if (typeof parsed.state.marketAlloyPrice !== 'number') {
      parsed.state.marketAlloyPrice = 135;
      parsed.state.marketTrend = 'normal';
    }
    if (!Array.isArray(parsed.state.recruitPool)) {
      parsed.state.recruitPool = generateRecruitPool(parsed.state.turn || 1);
    }
    if (typeof parsed.state.policyPoints !== 'number') {
      parsed.state.policyPoints = 2;
      parsed.state.enactedPolicyIds = [];
    }
    if (typeof parsed.state.operationPointsMax !== 'number') parsed.state.operationPointsMax = CAMPAIGN_BALANCE.operationPointsPerXun;
    if (typeof parsed.state.operationPoints !== 'number') parsed.state.operationPoints = parsed.state.operationPointsMax;
    if (typeof parsed.state.chapterId !== 'string') parsed.state.chapterId = DEFAULT_CAMPAIGN_CHAPTER_ID;
    if (typeof parsed.state.chapterProgress !== 'number') parsed.state.chapterProgress = 0;
    if (!Array.isArray(parsed.state.chapterFlags)) parsed.state.chapterFlags = [];
    if (parsed.state.lastExpansionFactionId !== undefined && typeof parsed.state.lastExpansionFactionId !== 'string') parsed.state.lastExpansionFactionId = undefined;
    if (!Array.isArray(parsed.state.enactedPolicyIds)) parsed.state.enactedPolicyIds = [];
    if (!Array.isArray(parsed.state.inventoryParts)) parsed.state.inventoryParts = [];
    if (!Array.isArray(parsed.state.templates)) parsed.state.templates = [];
    if (!Array.isArray(parsed.state.wildPois)) parsed.state.wildPois = [];
    if (!Array.isArray(parsed.state.convoys)) parsed.state.convoys = [];
    if (!Array.isArray(parsed.state.contracts)) parsed.state.contracts = [];
    if (!Array.isArray(parsed.state.enemyFleets)) parsed.state.enemyFleets = [];
    if (!parsed.state.factionRelations || typeof parsed.state.factionRelations !== 'object') parsed.state.factionRelations = structuredClone(INITIAL_FACTION_RELATIONS);
    if (!Array.isArray(parsed.state.factionPacts)) parsed.state.factionPacts = [];
    if (!parsed.state.pilotBonds || typeof parsed.state.pilotBonds !== 'object') parsed.state.pilotBonds = {};
    if (!Array.isArray(parsed.state.logs)) parsed.state.logs = [];
    if (!Array.isArray(parsed.state.triggeredEventIds)) parsed.state.triggeredEventIds = [];
    if (typeof parsed.state.bankruptcyMonths !== 'number') parsed.state.bankruptcyMonths = 0;
    if (parsed.state.activeEvent === undefined) parsed.state.activeEvent = null;
    if (parsed.state.pendingBattle === undefined) parsed.state.pendingBattle = null;
    if (parsed.state.pendingEncounter === undefined) parsed.state.pendingEncounter = null;
    if (parsed.state.lastBattleResult === undefined) parsed.state.lastBattleResult = null;
    // Backfill default skills on older saves
    parsed.state.pilots.forEach((p) => {
      if (!Array.isArray(p.skills) || p.skills.length === 0) {
        p.skills = p.id === 'p_raven' ? ['sk_asura', 'sk_valor', 'sk_accel'] : p.role === 'commander' ? ['sk_command', 'sk_ironwall'] : ['sk_lockon', 'sk_accel'];
      }
    });
    // Sync node coordinates with calibrated Mars satellite map landmarks
    parsed.state.nodes.forEach((n) => {
      const ref = INITIAL_NODES.find((r) => r.id === n.id);
      if (ref) {
        n.x = ref.x;
        n.y = ref.y;
        n.regionId = ref.regionId;
        n.terrain = ref.terrain;
        n.strategicValue = ref.strategicValue;
      }
    });
    return parsed;
  } catch {
    return null;
  }
}

export function deleteSlot(slotId: string) {
  try {
    localStorage.removeItem(STORAGE_PREFIX + slotId);
  } catch {
    // ignore
  }
}

export function listAllSaves(): Record<string, SaveSlotMeta | null> {
  const result: Record<string, SaveSlotMeta | null> = {
    auto: loadFromSlot('auto')?.meta ?? null,
  };
  for (const id of MANUAL_SLOTS) {
    result[id] = loadFromSlot(id)?.meta ?? null;
  }
  return result;
}

export function hasAnySave(): boolean {
  const all = listAllSaves();
  return Object.values(all).some((m) => m !== null);
}

export function exportSaveToFile(state: GameState) {
  const bundle: SaveBundle = {
    version: CURRENT_SAVE_VERSION,
    meta: buildMeta('export', `铁锈纪元_${formatDate(state)}`, state),
    state: {
      ...structuredClone(state),
      pendingBattle: null,
      lastBattleResult: null,
      pendingEncounter: null,
    },
  };
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `iron_rust_slg_T${state.turn}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseImportedSave(jsonText: string): GameState | null {
  try {
    const parsed = JSON.parse(jsonText) as Partial<SaveBundle> | GameState;
    if ('state' in parsed && parsed.state && Array.isArray(parsed.state.nodes)) {
      return parsed.state;
    }
    if ('nodes' in parsed && Array.isArray(parsed.nodes) && 'fleets' in parsed) {
      return parsed as GameState;
    }
    return null;
  } catch {
    return null;
  }
}
