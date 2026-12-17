import { ImageResponse } from "next/og";

export const alt = "Workflow Friction Mapper";
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    <div
      aria-label="Workflow Friction Mapper"
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 42,
        background: "#ffb783",
      }}
    >
      <svg width="180" height="180" viewBox="0 0 64 64">
        <g transform="translate(8 8) scale(1.5)"><path d="M5 25V8l11 12L27 8v17" fill="none" stroke="#162226" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="5" cy="8" r="3.25" fill="#162226"/>
      <circle cx="16" cy="20" r="3.25" fill="#162226"/>
      <circle cx="27" cy="8" r="3.25" fill="#162226"/>
    </g>
    </svg>
    </div>,
    size,
  );
}
