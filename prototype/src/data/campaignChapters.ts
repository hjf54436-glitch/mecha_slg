export interface CampaignChapterDef {
  id: string;
  title: string;
  subtitle: string;
  objective: string;
  briefing: string;
}

export const CAMPAIGN_CHAPTERS: Record<string, CampaignChapterDef> = {
  prologue: {
    id: 'prologue',
    title: '序章 · 旧债与新旗',
    subtitle: 'PROLOGUE · DEBT AND BANNER',
    objective: '让月度现金流转正，并守住第一个据点。',
    briefing: '黑铁佣兵社刚接手火星前哨，财团催债和周边势力正在试探你的底线。',
  },
  frontier_war: {
    id: 'frontier_war',
    title: '第一章 · 赤土前线',
    subtitle: 'CHAPTER I · RED FRONTIER',
    objective: '控制至少 3 个据点，打通一条安全补给线。',
    briefing: '赤砂团和赫利俄斯开始争夺火星中部，黑铁社必须在夹缝中建立自己的前线。',
  },
  basin_crisis: {
    id: 'basin_crisis',
    title: '第二章 · 曙光盆地危机',
    subtitle: 'CHAPTER II · BASIN CRISIS',
    objective: '控制曙光盆地的任意据点，并处理区域自治事件。',
    briefing: '曙光盆地的商会、矿工和旧军官都在等待新的保护者，选择将改变中部战区的经济结构。',
  },
  faction_wars: {
    id: 'faction_wars',
    title: '第三章 · 六方裂旗',
    subtitle: 'CHAPTER III · FRACTURED FLAGS',
    objective: '与一个势力结盟或收为附庸，同时抵御一次前线围攻。',
    briefing: '战区正式进入全面战争，外交承诺、军援和背盟会同时改变各方的进攻方向。',
  },
  iron_banner: {
    id: 'iron_banner',
    title: '终章 · 铁旗升空',
    subtitle: 'FINAL · IRON BANNER',
    objective: '扩张至胜利据点目标，或者用经济与外交达成替代结局。',
    briefing: '黑铁社已经成为火星秩序的决定者，最后的选择将决定这颗星球的归属。',
  },
};

export const DEFAULT_CAMPAIGN_CHAPTER_ID = 'prologue';
