"use client";

import { useState, type ComponentProps } from "react";
import { ReportCard } from "./ReportCard";
import type { AgentReport } from "@/lib/agent-protocol";
import type { AuditIntake } from "@/lib/audit-model";
import { initialRoute, type WorkingPlan } from "@/lib/route-plan";

export interface Revision {
  id: string;
  report: AgentReport;
  source: string;
  createdAt: string;
  usedExample: boolean;
  /** The structured context behind this report, when it came from the guided intake. */
  audit?: AuditIntake;
}

// Keep only the active report mounted. Local edits stay attached to their
// revision and are never added to the chat payload or the original export.
export function BriefCanvas({
  revision,
  version,
  onRefine,
  onSharpen,
  showing,
  requestedStep,
  onPlanChange,
}: {
  revision: Revision;
  version: number;
  showing: boolean;
  requestedStep?: number;
  onPlanChange: () => void;
  onRefine: () => void;
  onSharpen?: ComponentProps<typeof ReportCard>["onSharpen"];
}) {
  const [plans, setPlans] = useState<Record<string, WorkingPlan>>({});
  if (!showing) return null;
  const saved = plans[revision.id];
  const steps = saved?.steps ?? initialRoute(revision.report);
  const active = !saved?.finished && steps.find(step => step.id === requestedStep);
  const plan = active ? { steps, selected: active.id, finished: false } : saved;
  return (
    <section className="brief-canvas" aria-label="Workflow workspace">
      <ReportCard
        key={revision.id}
        {...revision}
        version={version}
        plan={plan}
        savePlan={(next) => {
          onPlanChange();
          setPlans((all) => ({ ...all, [revision.id]: next }));
        }}
        onRefine={onRefine}
        onSharpen={onSharpen}
      />
    </section>
  );
}
