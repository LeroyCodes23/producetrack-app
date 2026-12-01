import type { StatusKey } from './model';

export interface ProductionIndicatorsRow {
  totalOrchards: number;
  totalHa: number;
  currentTonPerHa: number;
  targetTonPerHa: number;
  varianceTonPerHa: number;
  percentOfTarget: number;
  currentTons: number;
  targetTons: number;
  varianceTons: number;
}

export interface SeasonProductionRow extends ProductionIndicatorsRow {
  season: number;
}

export interface OrchardProductionRow extends Omit<ProductionIndicatorsRow, 'totalOrchards'> {
  orchardNo: number;
  cultivar: string;
  status: StatusKey;
}

export interface ProductionIndicatorsReport {
  keyProductionIndicators: SeasonProductionRow[];
  productionLastFourYears: SeasonProductionRow[];
  orchardProduction: OrchardProductionRow[];
}
