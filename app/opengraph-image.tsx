import { ImageResponse } from "next/og";
import { site, hero } from "@/content/site";
import { LOGO_FULL } from "@/lib/brand/logo";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        overflow: "hidden",
        padding: 68,
        background: "#0b0b0c",
        color: "#f8f8f3",
        fontFamily: "sans-serif",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          opacity: 0.12,
          background: "linear-gradient(125deg, #093e78 0%, #0b0b0c 58%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 520,
          height: 520,
          right: -40,
          top: 52,
          display: "flex",
          border: "1px solid rgba(201,255,57,.25)",
          borderRadius: 999,
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 340,
          height: 340,
          right: 50,
          top: 142,
          display: "flex",
          border: "1px dashed rgba(91,155,230,.35)",
          borderRadius: 999,
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 340,
          height: 340,
          right: 50,
          top: 142,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg viewBox={LOGO_FULL.viewBox} width={196} height={252}>
          <path fill="#c9ff39" fillRule="evenodd" d={LOGO_FULL.d} />
        </svg>
      </div>

      <div
        style={{
          position: "relative",
          width: 760,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            color: "#c9ff39",
            fontSize: 13,
            letterSpacing: 3,
            textTransform: "uppercase",
          }}
        >
          <div
            style={{
              display: "flex",
              width: 34,
              height: 2,
              background: "#c9ff39",
            }}
          />
          {hero.eyebrow}
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              display: "flex",
              fontSize: 84,
              fontWeight: 800,
              lineHeight: 0.88,
              letterSpacing: -6,
              textTransform: "uppercase",
            }}
          >
            Tarun
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 84,
              fontWeight: 800,
              lineHeight: 0.88,
              letterSpacing: -6,
              textTransform: "uppercase",
              color: "#c9ff39",
            }}
          >
            Pradeep
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 30,
              maxWidth: 660,
              fontSize: 28,
              lineHeight: 1.2,
              color: "#8c919a",
            }}
          >
            {hero.primaryLine}
          </div>
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 12,
            letterSpacing: 2,
            color: "#8c919a",
            textTransform: "uppercase",
          }}
        >
          {site.location} / Infrastructure atlas v4
        </div>
      </div>
    </div>,
    { ...size },
  );
}
