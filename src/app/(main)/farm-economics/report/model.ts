export type StatusKey = 'critical' | 'optimal' | 'stable' | 'youngBlock' | 'underProduction';

export interface ReportHeaderData {
  titleLines: string[];
  companyName: string;
  tagline: string;
  logoUrl?: string;
}

export interface FarmDetailsData {
  farm: string;
  season: string;
}

export interface KeyPerformanceOverviewData {
  totalOrchards: number;
  criticalOrchards: number;
  totalHa: number;
  totalBearingHa: number;
  totalBinsDelivered: number;
  avgTonPerHa: number;
  avgTargetTonPerHa: number;
  avgKgPerTree: number;
  avgTargetKgPerTree: number;
  percentOfTarget: number;
}

export interface StatusSummaryRow {
  status: StatusKey;
  blockCount: number;
  percentOfTotal: number;
  recommendedFocus: string;
}

export interface OrchardPerformanceRow {
  orchardNo: number;
  cultivar: string;
  totalHa: number;
  currentTonPerHa: number;
  targetTonPerHa: number;
  currentKgPerTree: number;
  targetKgPerTree: number;
  percentOfTarget: number;
  status: StatusKey;
}

export interface EconomicsReport {
  header: ReportHeaderData;
  farmDetails: FarmDetailsData;
  keyPerformanceOverview: KeyPerformanceOverviewData;
  statusSummary: StatusSummaryRow[];
  orchardPerformance: OrchardPerformanceRow[];
}
