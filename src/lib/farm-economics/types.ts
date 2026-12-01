export type OrchardStatus =
  | "Critical"
  | "Young Orchard"
  | "Stable"
  | "Optimal"
  | "Under Production"
  | "No Delivery"
  | "No Target";

export interface OrchardRow {
  id: string;
  orchard: string;
  variety: string | null;
  age: number | null;
  totalHa: number | null;
  actualTonDelivered: number | null;
  actualTonHa: number | null;
  targetTonHa: number | null;
  pctTarget: number | null;
  status: OrchardStatus;
}

export interface OrchardGroup extends OrchardRow {
  pctTargetTonHa: number | null;
}

export interface ProducerOption {
  value: string;
  label: string;
}

export interface FarmEconomicsOptions {
  producers: ProducerOption[];
  seasons: string[];
  contexts: { producer: string; season: string }[];
}

export interface FarmEconomicsData {
  data: OrchardRow[];
  filterOptions: {
    pucs: string[];
    fruitGroups: string[];
    bigStatuses: string[];
  };
  warnings: string[];
}
