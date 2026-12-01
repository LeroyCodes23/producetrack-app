export interface OrchardSeasonalSummary {
  Season: number;
  Pad_Producer: string;
  ProducerName: string | null;
  PUC: string | null;
  Orchard: string | null;
  FruitCode: string | null;
  FruitGroup: string | null;
  Cultivar: string | null;
  Age: number | null;
  TreeCount: number | null;
  U_Hectars: number | null;
  Bins_Delivered: number | null;
  Kg_Delivered: number | null;
  Actual_Ton: number | null;
  "Actual ton/Ha": number | null;
  "Actual kg/Tree": number | null;
  "Target ton/Ha": number | null;
  "Target Ton": number | null;
  "Target kg/Tree": number | null;
  "Difference Ton": number | null;
  "Difference ton/Ha": number | null;
  "Difference kg/Tree": number | null;
  "% of Target": number | null;
  Status: string | null;
  Tree_Stages: string | null;
}
