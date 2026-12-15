"use client";

import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { composeDraft } from "@/lib/guidance";
import type { WorkflowIntent } from "@/lib/agent-protocol";
import { Sheet } from "./Sheet";

export function QuickStart({
  intent,
  existing,
  close,
  apply,
}: {
  intent: WorkflowIntent;
  existing: string;
  close: () => void;
  apply: (draft: string) => void;
}) {
  const [start, setStart] = useState("");
  const [action, setAction] = useState("");
  const [finish, setFinish] = useState("");
  const draft = composeDraft(start, action, finish);
  const combined = composeDraft(existing, draft, "");
  return (
    <Sheet title="Sketch your workflow" close={close}>
      <p>Use your own words. You’ll review the draft before sending anything.</p>
      <form
        className="sketch"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft && combined.length <= 4000) apply(combined);
        }}
      >
        <label>
          What starts it?
          <input
            value={start}
            onChange={(e) => setStart(e.target.value)}
            placeholder="A new client signs"
            maxLength={450}
          />
        </label>
        <label>
          {intent === "diagnose" ? "Where does it get stuck?" : "What happens next?"}
          <textarea
            value={action}
            onChange={(e) => setAction(e.target.value)}
            placeholder={
              intent === "diagnose" ? "The brief sits in my inbox" : "Collect their brief and agree on scope"
            }
            maxLength={900}
          />
        </label>
        <label>
          What counts as done?
          <input
            value={finish}
            onChange={(e) => setFinish(e.target.value)}
            placeholder="A kickoff date is confirmed"
            maxLength={450}
          />
        </label>
        {combined.length > 4000 && <p role="alert">Shorten the draft to fit 4,000 characters.</p>}
        <button type="submit" className="control primary" disabled={!draft || combined.length > 4000}>
          {existing ? "Add to draft" : "Use this draft"} <ArrowRight />
        </button>
      </form>
    </Sheet>
  );
}
