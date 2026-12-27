import React, { useEffect, useState } from 'react';
import {
  Building2,
  Coins,
  CreditCard,
  FastForward,
  Flag,
  Handshake,
  Hexagon,
  Map,
  Music2,
  Radio,
  Save,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { AdjutantGuide, GuideJumpTarget } from './components/AdjutantGuide';
import { BattleBriefModal, BattleResultModal } from './components/BattleBriefModal';
import { DiplomacyPilotsView } from './components/DiplomacyPilotsView';
import { HangarView } from './components/HangarView';
import { HexBattleView } from './components/HexBattleView';
import { OperationsCenter } from './components/OperationsCenter';
import { SaveLoadModal } from './components/SaveLoadModal';
import { StarMapView } from './components/StarMapView';
import { StartSelectView } from './components/StartSelectView';
import { CampaignOutcomeModal, TurnBriefModal } from './components/TurnBriefModal';
import { createInitialGameState } from './data/world';
import { CAMPAIGN_BALANCE } from './data/campaignBalance';
import { runAutoResolveBattle } from './engine/autoBattle';
import { calcMechStats, rollRandomSalvagePart } from './engine/mechCalc';
import { saveToSlot } from './engine/saveSystem';
import { sound } from './engine/sound';
import { validateCampaignState } from './engine/campaignValidation';
import { createGameStateFromSpawn, SpawnCandidate } from './engine/spawnGenerator';
import { applyUiScale, loadUiScale } from './engine/uiScale';
import {
  advanceXun,
  applyBattleResult,
  assignMechLocation,
  canMoveFleet,
  buildNewWarship,
  conscriptAtNode,
  consumeOperationPoint,
  constructBaseBuilding,
  createConvoyRaidBattle,
  createNodeAssaultBattle,
  createWildPoiBattle,
  demolishBaseBuilding,
  depositFleetCargo,
  enactPolicy,
  exploreAtNode,
  formatDate,
  getPlayerMonthlyEconomy,
  getPlayerTotalEP,
  getOperationPoints,
  hasPolicy,
  performDiplomacyAction,
  performNeuralSurgery,
  persuadePrisoner,
  ransomPrisoner,
  reinforceNodeTurrets,
  releasePrisoner,
  resolveDefendingFleetForBattle,
  resolveEventOption,
  reverseEngineerFrame,
} from './engine/strategicEngine';
import { AutoTactics, BattleResult, Convoy, GameState, MechLoadout, StarNode, WildPoi } from './types';

type FocusWindowKey = null | 'node_ops' | 'hangar' | 'diplomacy' | 'pilots';

function loadStoredBoolean(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value === '1';
  } catch {
    return fallback;
  }
}

function loadStoredVolume(): number {
  try {
    const value = Number(localStorage.getItem('iron_rust_master_volume'));
    return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.82;
  } catch {
    return 0.82;
  }
}

export default function App() {
  const [hasStarted, setHasStarted] = useState(false);
  const [state, setState] = useState<GameState>(() => createInitialGameState());
  const [activeFleetId, setActiveFleetId] = useState<string>('flt_player_1');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('N01');
  const [activeFocus, setActiveFocus] = useState<FocusWindowKey>(null);
  const [opsSubTab, setOpsSubTab] = useState<'territory' | 'policies' | 'market' | 'recruit' | 'finance'>('territory');
  const [focusMaximized, setFocusMaximized] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [inManualBattle, setInManualBattle] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [sfxOn, setSfxOn] = useState(() => loadStoredBoolean('iron_rust_sfx', true));
  const [ambOn, setAmbOn] = useState(false);
  const [masterVolume, setMasterVolume] = useState(loadStoredVolume);
  const [reducedMotion, setReducedMotion] = useState(() => {
    try {
      return localStorage.getItem('iron_rust_reduced_motion') === '1';
    } catch {
      return false;
    }
  });
  const [uiScale, setUiScale] = useState<number>(() => loadUiScale());
  const [guideMode, setGuideMode] = useState<'tutorial' | 'advisor' | null>(null);
  const [recentCapturedNodeId, setRecentCapturedNodeId] = useState<string | null>(null);
  const [turnBriefOpen, setTurnBriefOpen] = useState(false);
  const [outcomeOpen, setOutcomeOpen] = useState(false);

  useEffect(() => {
    applyUiScale(uiScale);
  }, [uiScale]);

  useEffect(() => {
    sound.setAmbientScene(
      inManualBattle ? 'battle' : activeFocus === 'hangar' ? 'hangar' : activeFocus === 'diplomacy' || activeFocus === 'pilots' ? 'diplomacy' : 'map'
    );
  }, [activeFocus, inManualBattle]);

  useEffect(() => {
    if (!hasStarted) return;
    const report = validateCampaignState(state);
    if (!report.ok) console.error('[campaign-validation]', report.errors);
    if (report.warnings.length > 0) console.warn('[campaign-validation]', report.warnings);
  }, [hasStarted, state]);

  useEffect(() => {
    sound.setEnabled(sfxOn);
    sound.setMasterVolume(sfxOn ? masterVolume : 0);
    try {
      localStorage.setItem('iron_rust_sfx', sfxOn ? '1' : '0');
      localStorage.setItem('iron_rust_master_volume', String(masterVolume));
    } catch {
      // Ignore storage restrictions while keeping the live setting active.
    }
  }, [masterVolume, sfxOn]);

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reducedMotion);
    try {
      localStorage.setItem('iron_rust_reduced_motion', reducedMotion ? '1' : '0');
    } catch {
      // Ignore storage restrictions while keeping the live setting active.
    }
  }, [reducedMotion]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, button, [contenteditable="true"]')) return;
      if (!hasStarted || inManualBattle || state.activeEvent || state.pendingBattle || state.campaignOutcome) return;
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        handleNextXun();
      } else if (event.key.toLowerCase() === 'm') {
        event.preventDefault();
        setActiveFocus(null);
      } else if (event.key.toLowerCase() === 'h') {
        event.preventDefault();
        setActiveFocus('hangar');
      } else if (event.key.toLowerCase() === 'p') {
        event.preventDefault();
        setActiveFocus('pilots');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasStarted, inManualBattle, state.activeEvent, state.pendingBattle, state.campaignOutcome]);

  const handleChangeScale = (delta: number) => {
    sound.playClick();
    setUiScale((prev) => applyUiScale(prev + delta));
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((t) => (t === msg ? null : t)), 3400);
  };

  const commitAutoSave = (nextState: GameState) => {
    saveToSlot('auto', nextState);
  };

  // Start / Spawn Select Screen
  if (!hasStarted) {
    return (
      <>
        <StartSelectView
          uiScale={uiScale}
          onChangeScale={handleChangeScale}
          onStartCampaign={(candidate: SpawnCandidate) => {
            const initial = createGameStateFromSpawn(candidate);
            commitAutoSave(initial);
            setState(initial);
            setSelectedNodeId(initial.fleets[0].nodeId);
            setActiveFocus(null);
            setTurnBriefOpen(false);
            setOutcomeOpen(false);
            setHasStarted(true);
            try {
              if (!localStorage.getItem('iron_rust_slg_tutorial_done')) {
                setGuideMode('tutorial');
              }
            } catch {
              setGuideMode('tutorial');
            }
          }}
          onContinueAutoSave={(loaded: GameState) => {
            setState(loaded);
            setSelectedNodeId(loaded.fleets[0]?.nodeId ?? 'N01');
            setActiveFocus(null);
            setTurnBriefOpen(false);
            setOutcomeOpen(false);
            setHasStarted(true);
            showToast('📂 已恢复上次自动存档进度！');
          }}
          onOpenLoadModal={() => setSaveModalOpen(true)}
        />
        {saveModalOpen && (
          <SaveLoadModal
            currentState={null}
            onLoadState={(loaded, label) => {
              setState(loaded);
              setSelectedNodeId(loaded.fleets[0]?.nodeId ?? 'N01');
              setActiveFocus(null);
              setTurnBriefOpen(false);
              setOutcomeOpen(false);
              setHasStarted(true);
              showToast(`📂 已读取存档【${label}】！`);
            }}
            onNotify={showToast}
            onClose={() => setSaveModalOpen(false)}
          />
        )}
      </>
    );
  }

  const econ = getPlayerMonthlyEconomy(state);
  const myNodeCount = state.nodes.filter((n) => n.ownerId === 'player').length;
  const playerFleets = state.fleets.filter((f) => f.factionId === 'player');
  const fleet = playerFleets.find((f) => f.id === activeFleetId) ?? playerFleets[0];
  const economyPreview = getPlayerMonthlyEconomy(state);

  // Manual Hex Battle Fullscreen Mode
  if (inManualBattle && state.pendingBattle) {
    const battleFleet = resolveDefendingFleetForBattle(state, state.pendingBattle);
    return (
      <HexBattleView
        ctx={state.pendingBattle}
        playerFleet={battleFleet}
        allMechs={state.mechs}
        allPilots={state.pilots}
        onFinish={(result: BattleResult) => {
          setInManualBattle(false);
          if (result.capturedNodeId) {
            sound.playCapture();
            setSelectedNodeId(result.capturedNodeId);
            setRecentCapturedNodeId(result.capturedNodeId);
            setTimeout(() => setRecentCapturedNodeId(null), 5500);
          }
          setState((s) => {
            const next = s.pendingBattle ? applyBattleResult(s, s.pendingBattle, result) : s;
            commitAutoSave(next);
            return next;
          });
        }}
      />
    );
  }

  const openFocus = (key: FocusWindowKey) => {
    sound.playMenuOpen();
    setActiveFocus((prev) => (prev === key ? null : key));
  };

  const handleMoveFleet = (nodeId: string) => {
    const movement = canMoveFleet(state, fleet.id, nodeId);
    if (!movement.ok) {
      sound.playDenied();
      showToast(`⚠️ ${movement.message ?? '无法移动舰队。'}`);
      return;
    }
    sound.playMove();
    const targetFleetId = fleet.id;
    setState((s) => {
      const next = structuredClone(s);
      const flt = next.fleets.find((f) => f.id === targetFleetId) ?? next.fleets[0];
      flt.nodeId = nodeId;
      flt.movedThisTurn = true;
      const node = next.nodes.find((n) => n.id === nodeId);
      if (node?.ownerId === 'player') {
        depositFleetCargo(next, flt.id);
      }
      next.logs.unshift(`🚀 【${flt.name}】抵达 ${node?.name ?? nodeId}。`);
      return next;
    });
    setSelectedNodeId(nodeId);
  };

  const handleAttackNode = (node: StarNode) => {
    if (node.ownerId === 'player' || state.factions.find((f) => f.id === node.ownerId)?.isAllied) {
      sound.playDenied();
      showToast('该据点属于友方，无需发起强攻。');
      return;
    }
    const origin = state.nodes.find((n) => n.id === fleet.nodeId);
    if (!origin || (origin.id !== node.id && !origin.neighbors.includes(node.id))) {
      sound.playDenied();
      showToast('目标不在相邻航道上，请沿橙色航道逐步推进。');
      return;
    }
    if (fleet.movedThisTurn) {
      sound.playAlert();
      showToast('⚠️ 本旬渔火号已行动，请先点击右下角【下一旬 ▶】恢复行动力！');
      return;
    }
    sound.playAlert();
    setGuideMode(null);
    setActiveFocus(null);
    const ctx = createNodeAssaultBattle(state, fleet.id, node);
    setState((s) => ({ ...s, pendingBattle: ctx }));
  };

  const handleEngagePoi = (poi: WildPoi) => {
    if (poi.guarded) {
      sound.playAlert();
      const ctx = createWildPoiBattle(state, fleet.id, poi);
      setState((s) => ({ ...s, pendingBattle: ctx }));
      return;
    }
    const aiFactions = state.factions.filter((f) => f.id !== 'player' && !f.eliminated);
    if (aiFactions.length > 0 && Math.random() < 0.55) {
      sound.playAlert();
      const rival = aiFactions[Math.floor(Math.random() * aiFactions.length)];
      setState((s) => ({
        ...s,
        pendingEncounter: { poi, rivalFactionId: rival.id, playerFleetId: fleet.id },
      }));
      return;
    }

    sound.playEquip();
    sound.playSalvage();
    const targetFleetId = fleet.id;
    setState((s) => {
      const next = structuredClone(s);
      const flt = next.fleets.find((f) => f.id === targetFleetId) ?? next.fleets[0];
      flt.nodeId = poi.nodeId;
      flt.movedThisTurn = true;
      const part = rollRandomSalvagePart(poi.type === 'drop' ? 3 : 2, true);
      flt.cargo.credits += poi.rewardCredits;
      flt.cargo.alloy += poi.rewardAlloy;
      flt.cargo.parts.push(part);
      next.wildPois = next.wildPois.filter((p) => p.id !== poi.id);
      const node = next.nodes.find((n) => n.id === poi.nodeId);
      if (node?.ownerId === 'player') {
        depositFleetCargo(next, flt.id);
      } else {
        next.logs.unshift(
          `📦 成功打捞【${poi.name}】！获得 ${poi.rewardCredits.toLocaleString()}信用 / ${poi.rewardAlloy}合金 / 【${part.name}】，已装入舰队货舱，请运回港口！`
        );
      }
      return next;
    });
    showToast(`打捞完成：【${poi.name}】战利品已装舰！`);
  };

  const handleEncounterChoice = (choice: 'split' | 'intimidate' | 'fight') => {
    const enc = state.pendingEncounter;
    if (!enc) return;
    const { poi, rivalFactionId } = enc;

    if (choice === 'fight') {
      const ctx = createWildPoiBattle(state, fleet.id, poi, rivalFactionId);
      setState((s) => ({ ...s, pendingEncounter: null, pendingBattle: ctx }));
      return;
    }

    if (choice === 'split') {
      sound.playClick();
      const targetFleetId = enc.playerFleetId;
      setState((s) => {
        const next = structuredClone(s);
        const flt = next.fleets.find((f) => f.id === targetFleetId) ?? next.fleets[0];
        flt.nodeId = poi.nodeId;
        flt.movedThisTurn = true;
        flt.cargo.credits += Math.round(poi.rewardCredits * 0.5);
        flt.cargo.alloy += Math.round(poi.rewardAlloy * 0.5);
        const fac = next.factions.find((f) => f.id === rivalFactionId);
        if (fac) fac.relation = Math.min(100, fac.relation + 8);
        next.wildPois = next.wildPois.filter((p) => p.id !== poi.id);
        next.pendingEncounter = null;
        next.logs.unshift(`🤝 与【${fac?.shortName}】和平平分【${poi.name}】收益，双方关系 +8。`);
        return next;
      });
      return;
    }

    const myEP = getPlayerTotalEP(state);
    if (myEP >= 1800) {
      sound.playOverclock();
      const targetFleetId = enc.playerFleetId;
      setState((s) => {
        const next = structuredClone(s);
        const flt = next.fleets.find((f) => f.id === targetFleetId) ?? next.fleets[0];
        flt.nodeId = poi.nodeId;
        flt.movedThisTurn = true;
        flt.cargo.credits += poi.rewardCredits;
        flt.cargo.alloy += poi.rewardAlloy;
        flt.cargo.parts.push(rollRandomSalvagePart(2, true));
        next.infamy += 4;
        next.wildPois = next.wildPois.filter((p) => p.id !== poi.id);
        next.pendingEncounter = null;
        next.logs.unshift(`🔥 亮出重装主力威慑逼退对方！零战损独吞【${poi.name}】全部战利品！`);
        return next;
      });
    } else {
      showToast('我方战力不足以吓退对方，被迫进入争夺战！');
      const ctx = createWildPoiBattle(state, fleet.id, poi, rivalFactionId);
      setState((s) => ({ ...s, pendingEncounter: null, pendingBattle: ctx }));
    }
  };

  const handleRaidConvoy = (convoy: Convoy) => {
    sound.playAlert();
    const ctx = createConvoyRaidBattle(state, fleet.id, convoy);
    setState((s) => ({ ...s, pendingBattle: ctx }));
  };

  const handleEscortConvoy = (convoy: Convoy) => {
    sound.playVictory();
    const targetFleetId = fleet.id;
    setState((s) => {
      const next = structuredClone(s);
      const flt = next.fleets.find((f) => f.id === targetFleetId) ?? next.fleets[0];
      flt.movedThisTurn = true;
      const fee = 7500;
      next.credits += fee;
      next.renown += 5;
      const fac = next.factions.find((f) => f.id === convoy.ownerId);
      if (fac) fac.relation = Math.min(100, fac.relation + 10);
      next.logs.unshift(`🛡️ 护航【${convoy.name}】通过危险区，赚取佣金 +${fee.toLocaleString()}、关系 +10。`);
      return next;
    });
    showToast('护航完成！获得 7,500 信用点与雇主好感。');
  };

  const handleAutoResolve = (tactics: AutoTactics) => {
    if (!state.pendingBattle) return;
    const battleFleet = resolveDefendingFleetForBattle(state, state.pendingBattle);
    const result = runAutoResolveBattle(state.pendingBattle, battleFleet, state.mechs, state.pilots, tactics);
    if (result.victory) sound.playVictory();
    else sound.playAlert();
    if (result.capturedNodeId) {
      sound.playCapture();
      setSelectedNodeId(result.capturedNodeId);
      setRecentCapturedNodeId(result.capturedNodeId);
      setTimeout(() => setRecentCapturedNodeId(null), 5500);
    }
    setState((s) => {
      const next = s.pendingBattle ? applyBattleResult(s, s.pendingBattle, result) : s;
      commitAutoSave(next);
      return next;
    });
  };

  const handleNextXun = () => {
    if (state.campaignOutcome) return;
    sound.playTurnAdvance();
    setState((s) => {
      const next = advanceXun(s);
      commitAutoSave(next);
      if (next.campaignOutcome) {
        setOutcomeOpen(true);
        setTurnBriefOpen(false);
      } else {
        setTurnBriefOpen(true);
      }
      return next;
    });
  };

  const focusTitleMap: Record<Exclude<FocusWindowKey, null>, string> = {
    node_ops: `🏛️ 据点战略运营中心 — ${state.nodes.find((n) => n.id === selectedNodeId)?.name ?? ''}`,
    hangar: '⚙️ 社团机库魔改与量产装配台',
    diplomacy: '🤝 星域势力外交、结盟、吞并与雇佣契约',
    pilots: '💉 社团机师人事与铁楔神经改造诊所',
  };

  return (
    <div className="app-shell">
      {/* Top Global Status Bar */}
      <div className="top-bar">
        <div className="brand">
          <span className="brand-badge">铁锈纪元</span>
          <div>
            <strong style={{ fontSize: 'var(--fs-base)', color: '#fff' }}>黑铁佣兵社</strong>
            <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--amber)' }}>{formatDate(state)}</div>
          </div>
        </div>

        <div className="stats-strip">
          <div className="stat-pill">
            <Coins size={15} color="#facc15" />
            <strong style={{ color: '#facc15' }}>{state.credits.toLocaleString()}</strong>
            <span style={{ fontSize: 'var(--fs-xs)', color: econ.netCredits >= 0 ? '#10b981' : '#f87171' }}>
              ({econ.netCredits >= 0 ? '+' : ''}
              {econ.netCredits.toLocaleString()}/月)
            </span>
          </div>
          <div className="stat-pill" style={{ borderLeftColor: '#38bdf8' }}>
            <Hexagon size={15} color="#38bdf8" />
            <strong style={{ color: '#38bdf8' }}>{state.alloy}</strong>
            <span style={{ fontSize: 'var(--fs-xs)', color: '#10b981' }}>(+{econ.incomeAlloy}/月)</span>
          </div>
          <div className="stat-pill" style={{ borderLeftColor: '#10b981' }}>
            <Flag size={15} color="#10b981" />
            <strong>{myNodeCount}/{state.nodes.length}</strong>
          </div>
          <div className="stat-pill" style={{ borderLeftColor: '#a855f7' }}>
            <Sparkles size={15} color="#c084fc" />
            <strong style={{ color: '#10b981' }}>{state.renown}</strong>/
            <strong style={{ color: '#ef4444' }}>{state.infamy}</strong>
          </div>
          {state.debtToCorp > 0 && (
            <div className="stat-pill" style={{ borderColor: '#ef4444', borderLeftColor: '#ef4444' }}>
              <CreditCard size={15} color="#f87171" />
              <strong style={{ color: '#f87171' }}>{state.debtToCorp.toLocaleString()}</strong>
              <span style={{ fontSize: 'var(--fs-xs)', color: '#fca5a5' }}>({Math.max(0, state.debtDueTurn - state.turn)}旬)</span>
            </div>
          )}
        </div>

        <div className="top-actions">
          <div className="scale-control" title="调整全局字体大小（80%~160%）">
            <button onClick={() => handleChangeScale(-0.1)}>A-</button>
            <span>{Math.round(uiScale * 100)}%</span>
            <button onClick={() => handleChangeScale(0.1)}>A+</button>
          </div>
          <button
            className={guideMode ? 'primary' : 'cyan'}
            title="呼叫副官米拉：查看实时局势建议或新手指引"
            onClick={() => {
              sound.playClick();
              setGuideMode((prev) => (prev ? null : 'advisor'));
            }}
          >
            <Radio size={15} /> 副官
          </button>
          <button
            title="打开存档与读档管理"
            onClick={() => {
              sound.playClick();
              setSaveModalOpen(true);
            }}
          >
            <Save size={15} /> 存档
          </button>
          <button
            title="返回开局界面重新随机星图并选择出生点"
            onClick={() => {
              sound.playClick();
              setInManualBattle(false);
              setActiveFocus(null);
              setHasStarted(false);
            }}
          >
            <Map size={15} /> 重开
          </button>
          <button
            onClick={() => {
              const nextVal = !sfxOn;
              setSfxOn(nextVal);
              sound.setEnabled(nextVal);
              if (nextVal) sound.playClick();
              else setAmbOn(false);
            }}
            title="音效开关"
          >
            {sfxOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
          <button
            className={reducedMotion ? 'cyan' : ''}
            onClick={() => setReducedMotion((value) => !value)}
            title="减少动画和屏幕震动"
          >
            {reducedMotion ? '低动效' : '动效'}
          </button>
          <button
            disabled={!sfxOn}
            className={ambOn ? 'cyan' : ''}
            onClick={() => setAmbOn(sound.toggleAmbient())}
            title="舰桥环境音乐与反应炉低鸣"
          >
            <Music2 size={15} />
          </button>
          <label className="volume-control" title="调整音效与环境音音量">
            <Volume2 size={14} />
            <input
              aria-label="音量"
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={masterVolume}
              onChange={(event) => setMasterVolume(Number(event.target.value))}
            />
          </label>
        </div>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          style={{
            position: 'fixed',
            top: 66,
            left: '50%',
            transform: 'translateX(-50%)',
            background: '#1e293b',
            border: '1px solid #f59e0b',
            color: '#fef08a',
            padding: '8px 18px',
            borderRadius: 6,
            zIndex: 250,
            boxShadow: '0 8px 24px rgba(0,0,0,0.7)',
            fontWeight: 600,
            maxWidth: '92vw',
            textAlign: 'center',
          }}
        >
          {toast}
        </div>
      )}

      {/* Persistent Full-Bleed Mars Star Map Stage */}
      <div className="main-area">
        <StarMapView
          state={state}
          activeFleetId={fleet.id}
          onSelectFleet={setActiveFleetId}
          selectedNodeId={selectedNodeId}
          recentCapturedNodeId={recentCapturedNodeId}
          onSelectNode={setSelectedNodeId}
          onOpenNodeOpsFocus={(nid, subTab) => {
            setSelectedNodeId(nid);
            setOpsSubTab(subTab ?? 'territory');
            setActiveFocus('node_ops');
          }}
          onOpenWindow={(win) => {
            sound.playClick();
            setActiveFocus(win);
          }}
          onMoveFleet={handleMoveFleet}
          onAttackNode={handleAttackNode}
          onEngagePoi={handleEngagePoi}
          onRaidConvoy={handleRaidConvoy}
          onEscortConvoy={handleEscortConvoy}
          onDepositCargo={() => {
            sound.playSalvage();
            const targetFleetId = fleet.id;
            setState((s) => {
              const next = structuredClone(s);
              depositFleetCargo(next, targetFleetId);
              commitAutoSave(next);
              return next;
            });
            showToast('战利品已安全卸货入库！');
          }}
        />
      </div>

      {/* Bottom Floating SLG Command Dock */}
      <div className="command-dock">
        <div className="dock-buttons">
          <button
            className={`dock-btn ${activeFocus === null ? 'active' : ''}`}
            onClick={() => {
              sound.playClick();
              setActiveFocus(null);
            }}
          >
            <Map size={16} /> 星图
          </button>
          <button
            className={`dock-btn ${activeFocus === 'node_ops' ? 'active' : ''}`}
            onClick={() => {
              setOpsSubTab('territory');
              openFocus('node_ops');
            }}
          >
            <Building2 size={16} /> 运营
          </button>
          <button
            className={`dock-btn ${activeFocus === 'hangar' ? 'active' : ''}`}
            onClick={() => openFocus('hangar')}
          >
            <Wrench size={16} /> 机库 ({state.mechs.filter((m) => m.factionId === 'player').length})
          </button>
          <button
            className={`dock-btn ${activeFocus === 'diplomacy' ? 'active' : ''}`}
            onClick={() => openFocus('diplomacy')}
          >
            <Handshake size={16} /> 外交 ({state.contracts.length})
          </button>
          <button
            className={`dock-btn ${activeFocus === 'pilots' ? 'active' : ''}`}
            onClick={() => openFocus('pilots')}
          >
            <Users size={16} /> 机师 ({state.pilots.filter((p) => p.factionId === 'player' && !p.isPrisonerOf).length}
            {state.pilots.some((p) => p.isPrisonerOf === 'player')
              ? ` · 俘${state.pilots.filter((p) => p.isPrisonerOf === 'player').length}`
              : ''}
            )
          </button>
          <button
            className="dock-btn"
            onClick={() => {
              sound.playClick();
              setSaveModalOpen(true);
            }}
          >
            <Save size={16} /> 存档
          </button>
        </div>

        <div className="btn-group" style={{ alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <span className="tag" style={{ color: getOperationPoints(state) > 0 ? '#38bdf8' : '#f87171' }}>
            运营点 {getOperationPoints(state)}/{state.operationPointsMax ?? CAMPAIGN_BALANCE.operationPointsPerXun}
          </span>
          <span className="tag" style={{ color: economyPreview.netCredits >= 0 ? '#34d399' : '#f87171' }}>
            月结预估 {economyPreview.netCredits >= 0 ? '+' : ''}{economyPreview.netCredits.toLocaleString()}
          </span>
        </div>
        <button
          className="primary"
          style={{ padding: '10px 22px', fontSize: 'var(--fs-base)', whiteSpace: 'nowrap', flexShrink: 0 }}
          onClick={handleNextXun}
        >
          下一旬 <FastForward size={16} />
        </button>
      </div>

      {/* Foreground Focus Stage Overlay for ALL Management Operations! */}
      {activeFocus && (
        <div
          className={`focus-backdrop ${focusMaximized ? 'is-maximized' : ''}`}
          onClick={() => setActiveFocus(null)}
        >
          <div
            className={`focus-stage ${focusMaximized ? 'maximized' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="focus-stage-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className="brand-badge">前台聚焦运营</span>
                <strong style={{ fontSize: 'var(--fs-md)', color: '#fff' }}>{focusTitleMap[activeFocus]}</strong>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {/* Quick switch inside foreground stage */}
                <button
                  className={focusMaximized ? 'cyan' : ''}
                  onClick={() => {
                    sound.playClick();
                    setFocusMaximized((v) => !v);
                  }}
                >
                  {focusMaximized ? '↙ 窗口模式' : '⛶ 全屏最大化'}
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    sound.playClick();
                    setActiveFocus(null);
                  }}
                >
                  ✕ 返回星图
                </button>
              </div>
            </div>

            <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
              {activeFocus === 'node_ops' && (
                <OperationsCenter
                  state={state}
                  initialSubTab={opsSubTab}
                  selectedNodeId={selectedNodeId}
                  onSelectNode={setSelectedNodeId}
                  onMoveFleet={handleMoveFleet}
                  onAttackNode={handleAttackNode}
                  onEngagePoi={handleEngagePoi}
                  onRaidConvoy={handleRaidConvoy}
                  onEscortConvoy={handleEscortConvoy}
                  onUpgradeNode={(nodeId, field) => {
                    setState((s) => {
                      const next = structuredClone(s);
                      const node = next.nodes.find((n) => n.id === nodeId);
                      if (!node || node[field] >= 5) return next;
                      const costC = node[field] * 7000;
                      const costA = node[field] * 35;
                      if (next.credits < costC || next.alloy < costA) return next;
                      next.credits -= costC;
                      next.alloy -= costA;
                      node[field] += 1;
                      next.logs.unshift(`🏗️ 【${node.name}】开发升级完成！月度产出已提高。`);
                      return next;
                    });
                    showToast('据点开发升级完成！');
                  }}
                  onSetTariff={(nodeId, rate) => {
                    const current = state.nodes.find((n) => n.id === nodeId);
                    if (current?.tariffRate === rate) return;
                    if (getOperationPoints(state) <= 0) {
                      showToast('本旬运营行动点已用尽，请推进下一旬。');
                      return;
                    }
                    setState((s) => {
                      const next = structuredClone(s);
                      const node = next.nodes.find((n) => n.id === nodeId);
                      if (!node || node.tariffRate === rate || !consumeOperationPoint(next)) return next;
                      node.tariffRate = rate;
                      next.logs.unshift(`📑 【${node.name}】过境税率调整为 ${rate}%（运营行动点 -1）。`);
                      return next;
                    });
                    showToast(`过境税率已调整为 ${rate}%`);
                  }}
                  onNodePolicy={(nodeId, policy) => {
                    if (policy === 'levy' && getOperationPoints(state) <= 0) {
                      showToast('本旬运营行动点已用尽，请推进下一旬。');
                      return;
                    }
                    setState((s) => {
                      const next = structuredClone(s);
                      const node = next.nodes.find((n) => n.id === nodeId);
                      if (!node) return next;
                      if (policy === 'pacify') {
                        if (next.credits < 2500) return next;
                        next.credits -= 2500;
                        node.morale = Math.min(100, node.morale + 18);
                        next.logs.unshift(`❤️ 安抚【${node.name}】民心至 ${node.morale}，税收与矿产效率提升！`);
                      } else {
                        if (node.morale < 30) return next;
                        if (!consumeOperationPoint(next)) return next;
                        node.morale = Math.max(10, node.morale - 18);
                        next.credits += 6500;
                        next.alloy += 25;
                        next.infamy += 3;
                        next.logs.unshift(`💸 在【${node.name}】执行紧急征税：立刻套现 +6,500信用 / +25合金（民心下降，运营行动点 -1）。`);
                      }
                      return next;
                    });
                    showToast(policy === 'pacify' ? '民心大幅提升，产出效率增加！' : '紧急征税到账 +6,500 信用 / +25 合金！');
                  }}
                  onConstructBuilding={(nodeId, buildingId) => {
                    const { next, message } = constructBaseBuilding(state, nodeId, buildingId);
                    setState(next);
                    showToast(message);
                  }}
                  onDemolishBuilding={(nodeId, slotIdx) => {
                    const { next, message } = demolishBaseBuilding(state, nodeId, slotIdx);
                    setState(next);
                    showToast(message);
                  }}
                  onConscript={(nodeId, mode) => {
                    const { next, message } = conscriptAtNode(state, nodeId, mode);
                    setState(next);
                    showToast(message);
                  }}
                  onExploreNode={(nodeId) => {
                    const { next, message } = exploreAtNode(state, nodeId);
                    setState(next);
                    showToast(message);
                  }}
                  onEnactPolicy={(policyId) => {
                    const { next, message } = enactPolicy(state, policyId);
                    setState(next);
                    showToast(message);
                  }}
                  onTradeAlloy={(deltaAlloy) => {
                    setState((s) => {
                      const next = structuredClone(s);
                      if (deltaAlloy < 0) {
                        const sell = Math.abs(deltaAlloy);
                        if (next.alloy < sell) return next;
                        const intelCnt = next.nodes
                          .filter((n) => n.ownerId === 'player')
                          .reduce((sum, n) => sum + (n.buildings ?? []).filter((b) => b === 'bld_intel').length, 0);
                        const rate = 0.95 + intelCnt * 0.1 + (hasPolicy(next, 'pol_mining_union') ? 0.12 : 0);
                        const gain = Math.round(sell * next.marketAlloyPrice * rate);
                        next.alloy -= sell;
                        next.credits += gain;
                        next.logs.unshift(`📈 黑市卖出 ${sell} 合金，变现 +${gain.toLocaleString()} 信用点！`);
                      } else {
                        const cost = deltaAlloy * next.marketAlloyPrice;
                        if (next.credits < cost) return next;
                        next.credits -= cost;
                        next.alloy += deltaAlloy;
                        next.logs.unshift(`📉 黑市购入 ${deltaAlloy} 合金（花费 ${cost.toLocaleString()} 信用点）。`);
                      }
                      return next;
                    });
                  }}
                  onRecruitPilot={(pilotId) => {
                    setState((s) => {
                      const next = structuredClone(s);
                      const idx = next.recruitPool.findIndex((p) => p.id === pilotId);
                      if (idx === -1) return next;
                      const recruit = next.recruitPool[idx];
                      const cost = recruit.role === 'ace' ? 9500 : 4200;
                      if (next.credits < cost) return next;
                      next.credits -= cost;
                      recruit.factionId = 'player';
                      next.pilots.push(recruit);
                      next.recruitPool.splice(idx, 1);
                      next.logs.unshift(`🤝 签约新机师【${recruit.name}】加入黑铁社！可前往机库分配座机。`);
                      return next;
                    });
                    showToast('新机师签约入队！快去机库给他配台机甲吧！');
                  }}
                  onUpgradeFlagship={() => {
                    setState((s) => {
                      const next = structuredClone(s);
                      if (next.credits < 45000 || next.alloy < 180) return next;
                      next.credits -= 45000;
                      next.alloy -= 180;
                      const ship = next.fleets[0].warship;
                      ship.classId = 'shp_cruiser';
                      ship.name = '渔火号·重巡洋舰改装型';
                      ship.maxHp = 7500;
                      ship.currentHp = 7500;
                      next.renown += 15;
                      next.logs.unshift(`🚀 船坞竣工！【渔火号】正式升级为阿瑞斯级重巡洋舰（10 机甲上限 / 7500 HP）！`);
                      return next;
                    });
                    showToast('旗舰升级为 10 机甲位重巡洋舰！');
                  }}
                  onBuildWarship={(classId) => {
                    const spawnId = state.nodes.find((n) => n.ownerId === 'player')?.id ?? fleet.nodeId;
                    const { next, message, newFleetId } = buildNewWarship(state, classId, spawnId);
                    setState(next);
                    if (newFleetId) setActiveFleetId(newFleetId);
                    showToast(message);
                  }}
                  onReinforceTurrets={(nodeId) => {
                    const { next, message } = reinforceNodeTurrets(state, nodeId);
                    setState(next);
                    showToast(message);
                  }}
                  onPayDebt={(amount) => {
                    sound.playEquip();
                    setState((s) => {
                      const next = structuredClone(s);
                      const pay = Math.min(amount, next.debtToCorp);
                      if (next.credits < pay || pay <= 0) return next;
                      next.credits -= pay;
                      next.debtToCorp -= pay;
                      if (next.debtToCorp === 0) {
                        next.renown += 15;
                        next.logs.unshift('🎉 财团旧债全部清偿！黑铁佣兵社实现完全独立，声望 +15！');
                      }
                      return next;
                    });
                    showToast('已偿还财团旧债！');
                  }}
                  onBorrowEmergency={() => {
                    setState((s) => {
                      const next = structuredClone(s);
                      next.credits += 15000;
                      next.debtToCorp += 20000;
                      next.logs.unshift('🥃 向星环黑道紧急拆借 15,000 现金周转（总债务 +20,000）。');
                      return next;
                    });
                    showToast('紧急周转金 +15,000 已到账！');
                  }}
                  onDepositCargo={() => {
                    sound.playEquip();
                    setState((s) => {
                      const next = structuredClone(s);
                      depositFleetCargo(next, next.fleets[0].id);
                      commitAutoSave(next);
                      return next;
                    });
                    showToast('战利品已安全卸货入库！');
                  }}
                  onCloseAfterAction={() => setActiveFocus(null)}
                />
              )}

              {activeFocus === 'hangar' && (
                <HangarView
                  state={state}
                  onUpdateMechLoadout={(mechId, loadout: MechLoadout, costC, costA) => {
                    sound.playEquip();
                    setState((s) => {
                      const next = structuredClone(s);
                      const m = next.mechs.find((x) => x.id === mechId);
                      if (!m || next.credits < costC || next.alloy < costA) return next;
                      next.credits -= costC;
                      next.alloy -= costA;
                      const newStats = calcMechStats(loadout);
                      m.loadout = structuredClone(loadout);
                      m.maxHp = newStats.maxHp;
                      m.currentHp = Math.min(m.maxHp, m.currentHp + Math.max(0, newStats.maxHp - m.maxHp));
                      next.logs.unshift(`⚙️ 【${m.name}】完成模块化魔改！综合战力更新。`);
                      return next;
                    });
                    showToast('机甲改装已应用！');
                  }}
                  onAssignPilot={(mechId, pilotId) => {
                    setState((s) => {
                      const next = structuredClone(s);
                      next.mechs.forEach((m) => {
                        if (m.pilotId === pilotId) m.pilotId = undefined;
                      });
                      const target = next.mechs.find((m) => m.id === mechId);
                      if (target) target.pilotId = pilotId || undefined;
                      return next;
                    });
                  }}
                  onAssignMechLocation={(mechId, target) => {
                    const { next, message } = assignMechLocation(state, mechId, target);
                    setState(next);
                    showToast(message);
                  }}
                  onRepairAll={() => {
                    sound.playRepair();
                    setState((s) => {
                      const next = structuredClone(s);
                      let totalCost = 0;
                      next.mechs
                        .filter((m) => m.factionId === 'player' && m.currentHp < m.maxHp)
                        .forEach((m) => {
                          const dmg = m.maxHp - m.currentHp;
                          totalCost += Math.round((dmg / m.maxHp) * 2800);
                          m.currentHp = m.maxHp;
                        });
                      next.fleets
                        .filter((f) => f.factionId === 'player')
                        .forEach((f) => {
                          f.warship.currentHp = f.warship.maxHp;
                        });
                      next.credits = Math.max(0, next.credits - totalCost);
                      next.logs.unshift(`🛠️ 整备班完成全社团机甲与战舰紧急大修（耗资 ${totalCost.toLocaleString()} 信用点）。`);
                      return next;
                    });
                    showToast('全社团机甲与战舰已修复完毕！');
                  }}
                  onMassProduce={(templateId, target) => {
                    sound.playEquip();
                    setState((s) => {
                      const next = structuredClone(s);
                      const tpl = next.templates.find((t) => t.id === templateId);
                      if (!tpl) return next;
                      const st = calcMechStats(tpl.loadout);
                      const costC = Math.round(st.totalCreditsCost * 0.6);
                      const costA = Math.round(st.totalAlloyCost * 0.55);
                      if (next.credits < costC || next.alloy < costA) return next;
                      if (target.kind === 'fleet') {
                        const fl = next.fleets.find((f) => f.id === target.fleetId);
                        if (!fl) return next;
                        const cap = fl.warship.classId === 'shp_cruiser' ? 10 : fl.warship.classId === 'shp_frigate' ? 6 : 4;
                        if (fl.mechIds.length >= cap) return next;
                      } else {
                        const nd = next.nodes.find((n) => n.id === target.nodeId && n.ownerId === 'player');
                        if (!nd || (nd.garrisonMechIds?.length ?? 0) >= 4) return next;
                      }
                      next.credits -= costC;
                      next.alloy -= costA;
                      const newId = `m_prod_${Date.now()}`;
                      const num = next.mechs.filter((m) => m.factionId === 'player').length + 1;
                      next.mechs.push({
                        id: newId,
                        name: `${tpl.name} #${num}`,
                        factionId: 'player',
                        isTemplateCopy: true,
                        loadout: structuredClone(tpl.loadout),
                        currentHp: st.maxHp,
                        maxHp: st.maxHp,
                        nlaIntegrity: 100,
                      });
                      if (target.kind === 'fleet') {
                        const fl = next.fleets.find((f) => f.id === target.fleetId)!;
                        fl.mechIds.push(newId);
                        next.logs.unshift(`🏭 量产【${tpl.name}】编入【${fl.name}】！`);
                      } else {
                        const nd = next.nodes.find((n) => n.id === target.nodeId)!;
                        nd.garrisonMechIds = [...(nd.garrisonMechIds ?? []), newId];
                        next.logs.unshift(`🏭 量产【${tpl.name}】直接派驻看守【${nd.name}】！`);
                      }
                      return next;
                    });
                    showToast('新量产机已列装到位！');
                  }}
                  onSaveTemplate={(name, loadout) => {
                    setState((s) => ({
                      ...s,
                      templates: [...s.templates, { id: `tpl_${Date.now()}`, name, loadout: structuredClone(loadout) }],
                    }));
                    showToast(`已保存自定义量产模板【${name}】！`);
                  }}
                  onRepairPart={(partUid) => {
                    sound.playRepair();
                    setState((s) => {
                      const next = structuredClone(s);
                      const p = next.inventoryParts.find((x) => x.uid === partUid);
                      if (!p || next.credits < p.repairCost) return next;
                      next.credits -= p.repairCost;
                      p.condition = 'intact';
                      p.repairCost = 0;
                      return next;
                    });
                  }}
                  onReverseEngineer={(partUid) => {
                    const { next, message } = reverseEngineerFrame(state, partUid);
                    setState(next);
                    if (message) showToast(message);
                  }}
                />
              )}

              {(activeFocus === 'diplomacy' || activeFocus === 'pilots') && (
                <DiplomacyPilotsView
                  mode={activeFocus}
                  state={state}
                  onDiplomacyAction={(fid, act) => {
                    const { next, message } = performDiplomacyAction(state, fid, act);
                    setState(next);
                    if (message) showToast(message);
                  }}
                  onAcceptContract={(cid) => {
                    sound.playClick();
                    setState((s) => {
                      const next = structuredClone(s);
                      const c = next.contracts.find((x) => x.id === cid);
                      if (c) c.accepted = true;
                      next.logs.unshift(`📜 已签署雇佣契约：【${c?.title}】！`);
                      return next;
                    });
                    showToast('契约已签署，请前往目标据点执行任务！');
                  }}
                  onPayDebt={() => {
                    sound.playEquip();
                    setState((s) => {
                      const next = structuredClone(s);
                      const pay = Math.min(10000, next.debtToCorp);
                      if (next.credits < pay) return next;
                      next.credits -= pay;
                      next.debtToCorp -= pay;
                      if (next.debtToCorp === 0) {
                        next.renown += 15;
                        next.logs.unshift('🎉 财团旧债已全部清偿！社团重获财务自由，声望 +15。');
                      }
                      return next;
                    });
                    showToast('已偿还部分财团旧债！');
                  }}
                  onNeuralSurgery={(pid) => {
                    const { next, message } = performNeuralSurgery(state, pid);
                    setState(next);
                    if (message) showToast(message);
                  }}
                  onPersuadePrisoner={(pid, withBribe) => {
                    const { next, message, success } = persuadePrisoner(state, pid, withBribe);
                    if (success) sound.playVictory();
                    else sound.playAlert();
                    setState(next);
                    showToast(message);
                  }}
                  onRansomPrisoner={(pid) => {
                    sound.playEquip();
                    const { next, message } = ransomPrisoner(state, pid);
                    setState(next);
                    showToast(message);
                  }}
                  onReleasePrisoner={(pid) => {
                    sound.playClick();
                    const { next, message } = releasePrisoner(state, pid);
                    setState(next);
                    showToast(message);
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Save / Load Modal */}
      {saveModalOpen && (
        <SaveLoadModal
          currentState={state}
          onLoadState={(loaded, label) => {
            setState(loaded);
            setSelectedNodeId(loaded.fleets[0]?.nodeId ?? 'N01');
            setActiveFocus(null);
            showToast(`📂 已读取存档【${label}】！`);
          }}
          onNotify={showToast}
          onClose={() => setSaveModalOpen(false)}
        />
      )}

      {/* Story / Political Event Modal */}
      {state.activeEvent && (
        <div className="modal-backdrop">
          <div className="modal-box" style={{ maxWidth: 620 }}>
            <strong style={{ fontSize: 'var(--fs-lg)', color: 'var(--amber)', display: 'block', marginBottom: 8 }}>
              {state.activeEvent.title}
            </strong>
            <p style={{ lineHeight: 1.6, color: '#cbd5e1', marginBottom: 16 }}>{state.activeEvent.body}</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {state.activeEvent.options.map((opt) => (
                <button
                  key={opt.effectId}
                  style={{ textAlign: 'left', padding: '10px 12px' }}
                  onClick={() => {
                    sound.playClick();
                    setState((s) => resolveEventOption(s, opt.effectId));
                  }}
                >
                  <div style={{ fontWeight: 700, color: '#fff', marginBottom: 2 }}>{opt.label}</div>
                  <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--amber)' }}>{opt.hint}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Wild POI Rival Encounter Negotiation Modal */}
      {state.pendingEncounter && (
        <div className="modal-backdrop">
          <div className="modal-box" style={{ maxWidth: 580 }}>
            <strong style={{ fontSize: 'var(--fs-lg)', color: '#facc15', display: 'block', marginBottom: 8 }}>
              ⚡ 野生资源点撞车遭遇！
            </strong>
            <p style={{ color: '#cbd5e1', lineHeight: 1.6 }}>
              我方舰队刚抵达 <strong>【{state.pendingEncounter.poi.name}】</strong>，雷达就捕捉到{' '}
              <strong style={{ color: '#f87171' }}>
                【{state.factions.find((f) => f.id === state.pendingEncounter?.rivalFactionId)?.name}】
              </strong>{' '}
              的先遣打捞船队同时入场！团长，请决定如何处置：
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button className="success" style={{ padding: 10 }} onClick={() => handleEncounterChoice('split')}>
                🤝 和平谈判平分收益（各拿 50% 物资，双方关系 +8，零战损）
              </button>
              <button className="primary" style={{ padding: 10 }} onClick={() => handleEncounterChoice('intimidate')}>
                🔥 亮出主力威慑逼退（需战力 ≥ 1800，零战损独吞全部战利品）
              </button>
              <button className="danger" style={{ padding: 10 }} onClick={() => handleEncounterChoice('fight')}>
                ⚔️ 废话少说，黑吃黑全歼对方！（进入战前简报，连对面机甲一起拆零件）
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pre-Battle Brief Modal */}
      {state.pendingBattle && !inManualBattle && (
        <BattleBriefModal
          state={state}
          ctx={state.pendingBattle}
          onManualFight={() => {
            setActiveFocus(null);
            setInManualBattle(true);
          }}
          onAutoResolve={handleAutoResolve}
          onCancel={() => setState((s) => ({ ...s, pendingBattle: null }))}
        />
      )}

      {/* Post-Battle Result Modal */}
      {state.lastBattleResult && (
        <BattleResultModal
          state={state}
          result={state.lastBattleResult}
          onClose={() => {
            const capId = state.lastBattleResult?.capturedNodeId;
            if (capId) {
              const node = state.nodes.find((n) => n.id === capId);
              if (node) showToast(`🚩 已成功占领【${node.name}】！渔火号已进驻。`);
            }
            setState((s) => ({ ...s, lastBattleResult: null }));
          }}
        />
      )}

      {turnBriefOpen && !state.campaignOutcome && (
        <TurnBriefModal state={state} onClose={() => setTurnBriefOpen(false)} />
      )}

      {outcomeOpen && state.campaignOutcome && (
        <CampaignOutcomeModal
          state={state}
          onClose={() => setOutcomeOpen(false)}
          onRestart={() => {
            setOutcomeOpen(false);
            setTurnBriefOpen(false);
            setActiveFocus(null);
            setHasStarted(false);
          }}
        />
      )}

      {/* Adjutant Mira Tutorial & Live Advisor Overlay */}
      {guideMode && !state.pendingBattle && !state.activeEvent && (
        <AdjutantGuide
          mode={guideMode}
          state={state}
          onJump={(target: GuideJumpTarget) => {
            if (target === 'market') {
              setOpsSubTab('market');
              setActiveFocus('node_ops');
            } else if (target === 'node_ops') {
              setOpsSubTab('territory');
              setActiveFocus('node_ops');
            } else if (target === 'hangar' || target === 'diplomacy' || target === 'pilots') {
              setActiveFocus(target);
            }
          }}
          onClose={(markCompleted) => {
            if (markCompleted) {
              try {
                localStorage.setItem('iron_rust_slg_tutorial_done', '1');
              } catch {
                // ignore
              }
            }
            setGuideMode(null);
          }}
          onSwitchToTutorial={() => setGuideMode('tutorial')}
        />
      )}
    </div>
  );
}
