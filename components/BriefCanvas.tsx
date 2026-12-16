"use client";

import { useState } from "react";
import { ReportCard } from "./ReportCard";
import type { AgentReport } from "@/lib/agent-protocol";
import type { WorkingPlan } from "@/lib/route-plan";

export interface Revision {
  id: string;
  report: AgentReport;
  source: string;
  createdAt: string;
  usedExample: boolean;
}

// Keep only the active report mounted. Local edits stay attached to their
// revision and are never added to the chat payload or the original export.
export function BriefCanvas({
  revision,
  version,
  onRefine,
}: {
  revision: Revision;
  version: number;
  onRefine: () => void;
}) {
  const [plans, setPlans] = useState<Record<string, WorkingPlan>>({});
  return (
    <section className="brief-canvas" aria-label="Workflow workspace">
      <ReportCard
        key={revision.id}
        {...revision}
        version={version}
        plan={plans[revision.id]}
        savePlan={(plan) => setPlans((all) => ({ ...all, [revision.id]: plan }))}
        onRefine={onRefine}
      />
    </section>
  );
}
