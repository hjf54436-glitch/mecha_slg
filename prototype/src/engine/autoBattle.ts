import {
  AutoTactics,
  BattleContext,
  BattleResult,
  Fleet,
  MechUnit,
  Pilot,
  SalvagedPart,
} from '../types';
import {
  calcFleetCommandMod,
  calcMechEffectivePower,
  calcMechStats,
  calcWarshipEffectivePower,
  rollRandomSalvagePart,
} from './mechCalc';

export interface WinRateEstimate {
  playerEP: number;
  enemyEP: number;
  winRate: number; // 1 - 99
  casualtyTier: '极低' | '轻度' | '中度' | '惨重';
  salvageHint: string;
}

export function estimateBattleWinRate(
  ctx: BattleContext,
  playerFleet: Fleet,
  allMechs: MechUnit[],
  allPilots: Pilot[],
  tactics?: AutoTactics
): WinRateEstimate {
  const playerMechs = allMechs.filter((m) => playerFleet.mechIds.includes(m.id));
  const captain = allPilots.find((p) => p.id === playerFleet.warship.captainId);

  const playerMechEP = playerMechs.reduce((sum, m) => {
    const p = allPilots.find((pl) => pl.id === m.pilotId);
    return sum + calcMechEffectivePower(m, p, ctx.env);
  }, 0);
  const playerShipEP = calcWarshipEffectivePower(playerFleet.warship, captain);
  const supplyPenalty = playerFleet.supply < 30 ? 0.8 : 1.0;

  let tacticalMod = 1.0;
  if (tactics?.priority === 'salvage') tacticalMod *= 0.9;
  if (tactics?.stance === 'aggressive') tacticalMod *= 1.06;
  if (tactics?.stance === 'cautious') tacticalMod *= 0.94;

  const playerEP = Math.round(
    (playerMechEP + playerShipEP) * calcFleetCommandMod(captain) * supplyPenalty * tacticalMod
  );

  const enemyMechEP = ctx.enemyMechs.reduce((sum, m) => {
    const p = ctx.enemyPilots.find((pl) => pl.id === m.pilotId);
    return sum + calcMechEffectivePower(m, p, ctx.env);
  }, 0);
  const enemyShipEP = ctx.enemyWarship ? calcWarshipEffectivePower(ctx.enemyWarship) : 0;
  const enemyEP = Math.max(200, Math.round((enemyMechEP + enemyShipEP) * (ctx.enemyWarship ? 1.02 : 0.95)));

  const ratio = playerEP / enemyEP;
  const rawWin = 1 / (1 + Math.exp(-2.8 * Math.log(Math.max(0.15, ratio))));
  const objectiveBonus = ctx.objective === 'defense'
    ? 5
    : ctx.objective === 'escort'
      ? 4
      : ctx.objective === 'capture'
        ? 6
        : ctx.objective === 'intercept' && tactics?.priority === 'flagship'
          ? 8
          : 0;
  const winRate = Math.max(3, Math.min(98, Math.round(rawWin * 100) + objectiveBonus));

  let casualtyTier: WinRateEstimate['casualtyTier'] = '中度';
  if (winRate >= 85) casualtyTier = '极低';
  else if (winRate >= 68) casualtyTier = '轻度';
  else if (winRate >= 48) casualtyTier = '中度';
  else casualtyTier = '惨重';

  if (tactics?.stance === 'cautious' && casualtyTier === '中度') casualtyTier = '轻度';
  if (tactics?.stance === 'aggressive' && casualtyTier === '轻度') casualtyTier = '中度';

  const salvageHint =
    tactics?.priority === 'salvage'
      ? '精准拆件倾向：零件掉落提升（胜率略降）'
      : '常规打捞：如需完整骨架/活捉王牌建议亲自指挥';

  return { playerEP, enemyEP, winRate, casualtyTier, salvageHint };
}

export function runAutoResolveBattle(
  ctx: BattleContext,
  playerFleet: Fleet,
  allMechs: MechUnit[],
  allPilots: Pilot[],
  tactics: AutoTactics
): BattleResult {
  const est = estimateBattleWinRate(ctx, playerFleet, allMechs, allPilots, tactics);
  const playerMechs = allMechs.filter((m) => playerFleet.mechIds.includes(m.id));
  const captain = allPilots.find((p) => p.id === playerFleet.warship.captainId);

  const roll = Math.random() * 100;
  const victory = roll <= est.winRate;

  const logs: string[] = [];
  logs.push(
    `【战前评估】我方有效战力 ${est.playerEP} vs 敌方 ${est.enemyEP}（预估胜率 ${est.winRate}%，战术：${
      tactics.stance === 'cautious' ? '稳健保全' : tactics.stance === 'aggressive' ? '全力围猎' : '标准交战'
    }）`
  );
  if (ctx.objective === 'defense') logs.push('【目标修正】本次为防守战，自动模拟优先保全舰队并拖延敌军攻势。');
  if (ctx.objective === 'escort') logs.push('【目标修正】本次为护航战，自动模拟优先保全舰队并确保商队脱离战区。');
  if (ctx.objective === 'capture') logs.push('【目标修正】本次为夺取战，自动模拟集中火力瘫痪目标指挥舰。');
  if (ctx.objective === 'intercept' && tactics.priority === 'flagship') logs.push('【目标修正】本次为拦截战，斩首敌舰会提高战术收益。');

  // Simulate 4 narrative rounds
  logs.push(
    `【第1轮·远程接战】${playerFleet.warship.name}（舰长：${captain?.name ?? '副官'}）主炮先手齐射，配合导弹巢剥落敌军前锋镀层。`
  );

  const aceMech = playerMechs.find((m) => !m.isTemplateCopy) ?? playerMechs[0];
  const acePilot = allPilots.find((p) => p.id === aceMech?.pilotId);

  if (victory) {
    logs.push(
      `【第2轮·中程突贯】${acePilot?.name ?? '先锋'}驾驶【${aceMech?.name ?? '主力机'}】撕开敌军防线，近战重击摧毁敌方前排核心！`
    );
    logs.push(
      `【第3轮·火力压制】${
        tactics.priority === 'flagship'
          ? '全队集火敌方指挥中枢，敌军指挥链迅速崩溃！'
          : tactics.priority === 'salvage'
          ? '打捞组趁势瞄准残敌四肢瘫痪动力，保全大量高价值零件。'
          : '量产中队稳步夹击，掩护王牌机完成收割。'
      }`
    );
    logs.push(`【第4轮·战局收尾】敌军士气崩盘溃逃，我方全面控制战场并启动牵引爪回收残骸。`);
  } else {
    logs.push(
      `【第2轮·陷入苦战】敌军火力网极其密集，我方前锋推进受阻，多机外层 NLA 镀层被剥落。`
    );
    logs.push(
      `【第3轮·撤退保全】${playerFleet.warship.name}拉响紧急返舰警报，主力机群在弹幕掩护下脱离战场。`
    );
  }

  // Calculate realistic per-unit HP losses
  const ratio = est.enemyEP / Math.max(1, est.playerEP);
  const stanceLossFactor =
    tactics.stance === 'cautious' ? 0.65 : tactics.stance === 'aggressive' ? 1.25 : 1.0;

  let totalRepair = 0;
  const snapshots = playerMechs.map((m) => {
    const stats = calcMechStats(m.loadout);
    const hasAutoRepair = m.loadout.chipIds.includes('chip_auto_repair');
    const isAceProtected = tactics.priority === 'protect_ace' && !m.isTemplateCopy;
    let lossFraction =
      (victory ? 0.14 + ratio * 0.22 : 0.38 + ratio * 0.24) *
      stanceLossFactor *
      (0.75 + Math.random() * 0.5);
    if (hasAutoRepair) lossFraction *= 0.8;
    if (isAceProtected) lossFraction *= 0.5;

    const minRetreatHp =
      tactics.stance === 'cautious'
        ? Math.round(m.maxHp * 0.3)
        : victory
        ? Math.round(m.maxHp * 0.15)
        : est.winRate < 45
        ? Math.round(m.maxHp * 0.05)
        : Math.round(m.maxHp * 0.12);

    const hpAfter = Math.max(minRetreatHp, Math.round(m.currentHp - m.maxHp * lossFraction));
    const dmg = Math.max(0, m.currentHp - hpAfter);
    totalRepair += Math.round((dmg / m.maxHp) * stats.totalCreditsCost * 0.16);
    return {
      id: m.id,
      name: m.name,
      hpBefore: m.currentHp,
      hpAfter,
      maxHp: m.maxHp,
    };
  });

  const shipLoss = Math.round(
    playerFleet.warship.maxHp * (victory ? 0.08 + ratio * 0.1 : 0.28 + ratio * 0.12) * stanceLossFactor
  );
  const playerShipHpAfter = Math.max(
    Math.round(playerFleet.warship.maxHp * 0.2),
    playerFleet.warship.currentHp - shipLoss
  );

  // Salvage & loot
  const salvagedParts: SalvagedPart[] = [];
  let lootCredits = 0;
  let lootAlloy = 0;
  const capturedPilots: string[] = [];
  const capturedPilotObjs: Pilot[] = [];

  if (victory) {
    lootCredits = ctx.rewardCredits;
    lootAlloy = ctx.rewardAlloy + Math.round(ctx.enemyMechs.length * 10);
    const clawBonus = playerFleet.warship.modules.hasSalvageClaw ? 1 : 0;
    const partCount =
      (tactics.priority === 'salvage' ? 2 : 1) +
      (tactics.stance === 'aggressive' ? 1 : 0) +
      (Math.random() < 0.45 + clawBonus * 0.25 ? 1 : 0);

    const minTier: 1 | 2 | 3 = est.enemyEP > 2400 ? 3 : est.enemyEP > 1400 ? 2 : 1;
    const allowRelic = est.enemyEP >= 2600 || ctx.enemyFactionId === 'directorate';
    for (let i = 0; i < partCount; i++) {
      salvagedParts.push(rollRandomSalvagePart(minTier, tactics.priority === 'salvage', allowRelic));
    }
    const leaderPilot = ctx.enemyPilots[0];
    const captureChance = tactics.priority === 'salvage' ? 0.38 : 0.22;
    if (leaderPilot && Math.random() < captureChance) {
      capturedPilots.push(leaderPilot.name);
      capturedPilotObjs.push(structuredClone(leaderPilot));
      logs.push(`⛓️ 成功俘虏敌方主将【${leaderPilot.name}】，已押送至社团俘虏营（可招降或换赎金）！`);
    }
  }

  return {
    victory,
    method: 'auto',
    title: ctx.title,
    logs,
    playerMechSnapshots: snapshots,
    playerShipHpAfter,
    repairCreditsCost: totalRepair,
    lootCredits,
    lootAlloy,
    salvagedParts,
    capturedPilots,
    capturedPilotObjs,
    capturedNodeId: victory && ctx.kind === 'node_assault' ? ctx.nodeId : undefined,
  };
}
