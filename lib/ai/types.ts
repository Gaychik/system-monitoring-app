import type { WorkstationSpecs } from "@/lib/types";

export interface AiAnalysisInput {
  room: { id: number; number: string };
  workstations: Array<{
    id: number;
    label: string;
    api_url: string | null;
    specs: WorkstationSpecs;
  }>;
  raw_description: string;
}
