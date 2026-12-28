# Iron Rust Mecha SLG

## 0.6.5 · 3D terrain atmosphere

- Added raised mesas for highland tiles, rock formations for obstacles, and cover bunkers for cover tiles.
- Added a lightweight moving sandstorm layer during sandstorm turns.
- Kept terrain readability tied to the existing tactical tile types and movement rules.

## 0.6.4 · Reactor and thruster animation

- Added animated thruster flames to modular 3D mechs.
- Added reactor core breathing light and stronger overclock pulse.
- Reused the same animation markers in the hangar and tactical battlefield renderers.

## 0.6.3 · 3D combat motion pass

- Added short attack lunges for 3D attackers and recoil motion for hit targets.
- Added subtle idle reactor floating so tactical units feel active between commands.
- Kept the current cinematic skip and speed controls connected to the new motion layer.

## 0.6.2 · Shared 3D loadout silhouettes

- Tactical 3D units now reuse the same modular loadout data as the hangar viewer.
- Frame, armor, thruster, and weapon choices remain visually consistent when a mech moves from hangar to battle.
- Enemy mech contexts are included in the same renderer so hostile units also keep their configured frame silhouettes.

## 0.6.1 · 3D combat feedback

- Added 3D attack beams, impact rings, and pulse animation synchronized with the existing battle cinematic state.
- Added frame-specific tactical silhouettes for Asura, Spider, Ironclad, and Hound units.
- Kept the same attack handlers, damage rules, and skip behavior across the 2D and 3D battle views.

## 0.6.0 · 3D tactical battlefield

- Added a switchable 3D tactical stage for the existing hex battle rules.
- 3D hex tiles reflect movement range and terrain, while units, flagships, selected targets, and frame colors are rendered as interactive 3D objects.
- Clicking a 3D unit or highlighted hex calls the same movement and attack handlers as the 2D battlefield.
- Kept the 2D battle view available for dense tactical reading and added WebGL fallback messaging.

## 0.5.0 · 3D strategic theater

- Added a switchable 3D Mars theater beside the existing 2D strategic map.
- Rendered province terrain, city domes, fortresses, ruins, resource crystals, outposts, supply routes, player fleets, and hostile fleets as interactive 3D scene objects.
- Clicking a 3D node keeps the existing node selection, operations, and battle actions connected to the strategic engine.
- Added WebGL fallback messaging while preserving the 2D map as the reliable planning view.

## 0.4.0 · First 3D hangar pass

- Added a real Three.js 3D hangar viewer with orbit rotation, zoom, lighting, floor platform, emissive cores, thrusters, weapons, and overclock halo.
- The 3D model is assembled from the current frame, armor, thruster, and weapon loadout, so refitting updates the visible silhouette immediately.
- Kept the existing 2D preview as a fallback toggle and added a WebGL failure message for devices that cannot render the 3D view.
- Loaded Three.js as a deferred chunk so the strategic map keeps its existing initial bundle budget.

## 0.3.1 · Onboarding and ending polish

- Shortened and clarified the first-run tutorial, added current-campaign checklist feedback, and exposed the existing advisor mood and action jump more clearly.
- Unified auto-battle objective modifiers with the battle brief for defense and interception encounters.
- Activated the already-defined trade hegemony and council fall endings through existing economy, diplomacy, territory, and infamy conditions.

## 0.3.0 · Pilot bond formations

- Added battlefield bonds between pilots serving in the same fleet. Repeated sorties grow bonds from Lv.1 to Lv.5 and give a capped fleet coordination bonus.
- Added bond progression logs, save migration, and pilot-card display of each pilot's strongest partner.
- Bond gains work for victories and hard-fought defeats, while the bonus remains intentionally modest so mech loadouts and tactical play stay decisive.

## 0.2.9 · Expansion story linkage

- 其他势力首次扩张会触发“中立据点易帜”前线事件
- 玩家可以支援边境据点、派出侦察队或保持中立
- 扩张事件会记录扩张势力，事件选项会作用到真实前线据点
- 修复回合事件互相覆盖的问题

## 0.2.8 · Expansion pacing and faction icons

- 其他势力在前四旬进入整备期，之后按阶段争夺中立据点
- 中期扩张、后期全面战争的节奏会在外交界面明确显示
- 外交关系网加入协定、战争、军事互保和扩张趋势图标
- 势力扩张只会吞并中立据点，给玩家保留前期发育空间

## 0.2.7 · Diplomatic pacts and joint pressure

- 增加势力间战争、贸易协定和军事互保状态
- 共同敌人会触发协同军援并增强目标方向的军势压力
- 贸易协定会在回合结算时给双方提供持续资金收益
- 外交界面显示正式协定类型和当前关系值

## 0.2.6 · Faction interaction layer

- 增加独立的势力关系矩阵，保存并迁移旧存档
- 接壤势力会产生边境摩擦，影响据点守军和前线军势
- 关系良好的非接壤势力会触发贸易互保并获得资金补给
- 外交界面增加势力关系网和各方军势压力显示

## 0.2.5 · Campaign chapters and battle objectives

- 增加序章、赤土前线、曙光盆地危机、六方裂旗和铁旗升空五个战役章节
- 地图目标栏、阶段目标面板和回合简报会同步显示章节进度
- 战前简报和战棋标题增加夺取据点、守住据点、拦截目标和夺取残骸四类目标
- 章节状态支持旧存档自动迁移

## 0.2.4 · Visible enemy fronts

- 增加敌方独立军势实体，地图上可看到推进、袭扰和围攻状态
- 敌方军势会沿节点路线寻找玩家据点，并在抵达前线后持续削弱守军
- 旧存档自动补齐敌方军势数组，地图展示同步增加敌军标记

## 0.2.3 · Art and audio pass

- 新增火星指挥桥标题视觉，展示地面城市、补给道路和多骨架机甲编队
- 新增 20 秒战役主题音乐，并接入音频开关与主音量控制
- Smoke Check 增加新视觉和音频资源校验

## 0.2.2 · Quality of life fixes

- 修复顶部据点总数、胜利目标、存档摘要和回合结算中的总节点显示
- 将胜利据点目标集中到战役平衡配置
- 持久化音效开关、音量和音频引擎初始状态

## 0.2.1 · Strategy and presentation follow-up

- 增加机师个人事件和可续接的势力专属契约任务线
- 增加宣战、停战、军援和背盟操作
- 增加前线推进、围攻旬数和地图围攻标记
- 增加稀有度、套装效果和机师适配度的战力反馈
- 增加地图、机库、战斗和外交场景的程序化旋律层
- 增加性能检查并同步生产包版本号

## 0.2.0 · Campaign productization pass

- 完成全地表火星宏观战区，区域、地形、战略价值和补给通道可视化
- 加入运营行动点、连续征兵与探索压力、区域收益和地形补给修正
- 加入势力战略目标、外交状态、契约、区域事件和战役结局判定
- 机库支持骨架、装甲、推进器、武器和芯片联动预览
- 机甲机库显示载重、出力、散热和战斗弹药约束，并提供改装前后属性对比
- 战棋支持地形生成、部位损坏、弹药消耗、战斗演出速度和跳过演出
- 增加地图、机库、战斗和外交场景的程序化环境音、机械音、武器音与警报音
- 增加减少动画设置、存档版本迁移、运行时校验和构建冒烟检查

## Verification

Run `npm run check` inside `prototype` to execute the TypeScript build, Vite production build and smoke check.
