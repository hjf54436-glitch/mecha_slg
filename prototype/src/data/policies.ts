export interface BaseBuildingDef {
  id: string;
  name: string;
  icon: string;
  costCredits: number;
  costAlloy: number;
  shortEffect: string;
  monthlyCredits?: number;
  monthlyAlloy?: number;
  defenseBonus?: number;
  surgeryBonus?: number;
  marketSellBonusPct?: number;
  relicRollChance?: number;
}

export interface PolicyDef {
  id: string;
  track: 'military' | 'economy' | 'diplomacy';
  trackName: string;
  name: string;
  costSP: number;
  shortEffect: string;
}

export const BASE_BUILDINGS: BaseBuildingDef[] = [
  {
    id: 'bld_trade',
    name: '自由贸易商街',
    icon: '🏪',
    costCredits: 8500,
    costAlloy: 25,
    shortEffect: '月税 +3,600',
    monthlyCredits: 3600,
  },
  {
    id: 'bld_mine',
    name: '深层冶炼矿井',
    icon: '⛏️',
    costCredits: 7500,
    costAlloy: 20,
    shortEffect: '月产合金 +26',
    monthlyAlloy: 26,
  },
  {
    id: 'bld_factory',
    name: '兵工量产线',
    icon: '🏭',
    costCredits: 11000,
    costAlloy: 45,
    shortEffect: '量产费 -15% · 月矿 +10',
    monthlyAlloy: 10,
  },
  {
    id: 'bld_relic_dig',
    name: '古代遗迹挖掘井',
    icon: '🏛️',
    costCredits: 12000,
    costAlloy: 35,
    shortEffect: '每月初 45% 挖出稀缺零件',
    relicRollChance: 0.45,
  },
  {
    id: 'bld_clinic',
    name: '地下义体诊所',
    icon: '🏥',
    costCredits: 9000,
    costAlloy: 30,
    shortEffect: '全社团铁楔手术率 +10%',
    surgeryBonus: 10,
  },
  {
    id: 'bld_intel',
    name: '黑市情报交易站',
    icon: '📡',
    costCredits: 9500,
    costAlloy: 25,
    shortEffect: '黑市卖矿价 +10% · 月税 +1,200',
    monthlyCredits: 1200,
    marketSellBonusPct: 10,
  },
  {
    id: 'bld_turret',
    name: '轨道防卫炮塔群',
    icon: '🛡️',
    costCredits: 7000,
    costAlloy: 35,
    shortEffect: '本据点城防 +600',
    defenseBonus: 600,
  },
  {
    id: 'bld_barracks',
    name: '佣兵征兵营',
    icon: '🍺',
    costCredits: 6500,
    costAlloy: 20,
    shortEffect: '本地征兵半价 · 城防 +250',
    defenseBonus: 250,
  },
];

export const POLICIES: PolicyDef[] = [
  // Military Track
  {
    id: 'pol_conscription',
    track: 'military',
    trackName: '铁血军武',
    name: '全民兵役法',
    costSP: 2,
    shortEffect: '机甲量产造价 -18%，本地征兵半价',
  },
  {
    id: 'pol_salvage_act',
    track: 'military',
    trackName: '铁血军武',
    name: '废土打捞条例',
    costSP: 3,
    shortEffect: '探索/战后打捞合金 +30%，拆件额外 +15 合金',
  },
  {
    id: 'pol_overclock_free',
    track: 'military',
    trackName: '铁血军武',
    name: '铁楔禁令解除',
    costSP: 4,
    shortEffect: '全军铁楔手术率 +15%，全体舰队战力 +10%',
  },

  // Economy / Farming Track
  {
    id: 'pol_freeport',
    track: 'economy',
    trackName: '火星种田',
    name: '火星特区免税港',
    costSP: 2,
    shortEffect: '全据点商业月税 +25%，建筑造价 -15%',
  },
  {
    id: 'pol_mining_union',
    track: 'economy',
    trackName: '火星种田',
    name: '深空矿业联合体',
    costSP: 3,
    shortEffect: '全据点合金月产 +35%，黑市卖矿收益 +12%',
  },
  {
    id: 'pol_finance_web',
    track: 'economy',
    trackName: '火星种田',
    name: '财阀金融渗透',
    costSP: 4,
    shortEffect: '机甲与战舰月维护费 -20%，据点民心每旬 +3',
  },

  // Diplomacy / Hegemony Track
  {
    id: 'pol_merc_guild',
    track: 'diplomacy',
    trackName: '星域霸权',
    name: '佣兵行会信誉',
    costSP: 2,
    shortEffect: '雇佣契约赏金 +30%，外交赠礼好感 +25',
  },
  {
    id: 'pol_mars_charter',
    track: 'diplomacy',
    trackName: '星域霸权',
    name: '火星自治大宪章',
    costSP: 3,
    shortEffect: '附庸朝贡翻倍，威慑吞并门槛降至 1.5 倍战力',
  },
  {
    id: 'pol_black_flag',
    track: 'diplomacy',
    trackName: '星域霸权',
    name: '轨道黑旗私掠令',
    costSP: 4,
    shortEffect: '劫掠商队收益 +40%，野生打捞信用 +30%',
  },
];

export const getBuildingDef = (id: string) => BASE_BUILDINGS.find((b) => b.id === id);
export const getPolicyDef = (id: string) => POLICIES.find((p) => p.id === id);
