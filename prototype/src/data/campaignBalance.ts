export const CAMPAIGN_BALANCE = {
  victoryNodeTarget: 12,
  operationPointsPerXun: 3,
  conscription: {
    pilotCredits: 3200,
    militiaCredits: 2800,
    repeatCostStep: 0.2,
    maxRepeatCostBonus: 0.8,
    baseMoraleLoss: 6,
  },
  exploration: {
    baseCredits: 1500,
    repeatCostStep: 0.25,
    maxRepeatCostBonus: 1.0,
    repeatMoraleLoss: 2,
  },
  freeAdministration: {
    tariffPoints: 1,
    emergencyLevyPoints: 1,
    demolitionPoints: 1,
  },
} as const;
