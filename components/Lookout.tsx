"use client";

import { ArrowUpRight, Check, Link2 } from "lucide-react";
import { useState } from "react";
import { BOOKING, REFERRAL } from "@/lib/route-plan";
import { captureProductEvent } from "@/lib/product-analytics";

export function Lookout() {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  async function refer() {
    try {
      await navigator.clipboard.writeText(REFERRAL);
      setState("copied");
      captureProductEvent("referral_copied", { destination: "calcom" });
    } catch {
      setState("manual");
    }
  }
  return (
    <footer className="lookout">
      <div>
        <span className="folio">Work with Yonis Diriye</span>
        <h2>Need a hand building it?</h2>
        <a
          href={BOOKING}
          target="_blank"
          rel="noreferrer"
          onClick={() => captureProductEvent("contact_clicked", { destination: "calcom" })}
        >
          Book a 20-min call <ArrowUpRight />
        </a>
        <button type="button" onClick={refer}>
          {state === "copied" ? <Check /> : <Link2 />}Copy referral link
        </button>
        <p role="status">
          {state === "copied"
            ? "Booking link copied without workflow details."
            : "Only the booking link is shared."}
        </p>
        {state === "manual" && (
          <input
            aria-label="Copy this booking link manually"
            readOnly
            value={REFERRAL}
            onFocus={(event) => event.target.select()}
          />
        )}
      </div>
    </footer>
  );
}
