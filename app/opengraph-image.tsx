import { ImageResponse } from "next/og";

export const alt = "Workflow Friction Mapper — Find the friction before you automate";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

function SocialMark() {
  return (
    <svg width="96" height="96" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="18" fill="#ffb783" />
      <g transform="translate(8 8) scale(1.5)"><path d="M5 25V8l11 12L27 8v17" fill="none" stroke="#162226" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="5" cy="8" r="3.25" fill="#162226"/>
      <circle cx="16" cy="20" r="3.25" fill="#162226"/>
      <circle cx="27" cy="8" r="3.25" fill="#162226"/>
    </g>
    </svg>
  );
}

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "62px 70px 58px",
        background: "#f5f4ef",
        color: "#151515",
        fontFamily: "Arial, Helvetica, sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
        <SocialMark />
        <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
          <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.8px" }}>Workflow Friction Mapper</div>
          <div style={{ fontSize: 18, color: "#686863" }}>Chat agent for one workflow</div>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
        <div style={{ maxWidth: 980, fontSize: 72, lineHeight: 1.02, fontWeight: 700, letterSpacing: "-4px" }}>
          Find the friction before you automate.
        </div>
        <div style={{ maxWidth: 900, fontSize: 24, lineHeight: 1.45, color: "#686863" }}>
          Paste a process, attach a SOP, and get a grounded brief — friction, bottlenecks, first move.
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 18 }}>
        <div style={{ display: "flex", gap: 12, color: "#315c4d" }}>
          <span>Chat agent</span><span>·</span><span>Demo ready</span><span>·</span><span>Live model optional</span>
        </div>
        <div style={{ color: "#2167ff", fontWeight: 700 }}>workflow-friction-mapper.vercel.app</div>
      </div>
    </div>,
    size,
  );
}
