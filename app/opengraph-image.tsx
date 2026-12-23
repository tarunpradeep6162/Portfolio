import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { site, hero } from "@/content/site";
import { LOGO_FULL } from "@/lib/brand/logo";

export const alt = `${site.name} - ${hero.primaryLine}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// The image renderer reads .woff but not the variable .woff2 the pages use,
// so the three static cuts it needs live in lib/brand/fonts.
const font = (file: string) => readFile(join(process.cwd(), "lib/brand/fonts", file));

export default async function OpengraphImage() {
  const [serif, serifItalic, sans] = await Promise.all([
    font("cormorant-garamond-latin-300-normal.woff"),
    font("cormorant-garamond-latin-300-italic.woff"),
    font("manrope-latin-500-normal.woff"),
  ]);
  const label = {
    display: "flex",
    alignItems: "center",
    fontFamily: "Manrope",
    fontSize: 17,
    letterSpacing: 5,
    textTransform: "uppercase",
    color: "#8c919a",
  } as const;

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        padding: 28,
        background: "radial-gradient(circle at 82% 45%, #0a2547 0%, #0b0b0c 58%)",
        color: "#eeefe8",
      }}
    >
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "44px 52px",
          border: "1px solid rgba(238,239,232,.16)",
        }}
      >
        <div style={{ position: "absolute", right: 84, top: 132, display: "flex" }}>
          <svg viewBox={LOGO_FULL.viewBox} width={210} height={270}>
            <path fill="#eeefe8" fillOpacity={0.92} fillRule="evenodd" d={LOGO_FULL.d} />
          </svg>
        </div>

        <div style={label}>
          <div style={{ width: 44, height: 1, marginRight: 20, background: "#c9ff39" }} />
          {hero.eyebrow}
        </div>

        <div style={{ display: "flex", flexDirection: "column", fontFamily: "Cormorant" }}>
          <div style={{ display: "flex", fontSize: 148, lineHeight: 0.84, textTransform: "uppercase" }}>Tarun</div>
          <div
            style={{
              display: "flex",
              fontSize: 148,
              lineHeight: 0.84,
              fontStyle: "italic",
              textTransform: "uppercase",
              color: "rgba(238,239,232,.8)",
            }}
          >
            Pradeep
          </div>
          <div style={{ display: "flex", marginTop: 34, fontSize: 38, fontStyle: "italic", color: "#b9bcc0" }}>
            {hero.primaryLine}
          </div>
        </div>

        <div style={label}>{site.location}</div>
      </div>
    </div>,
    {
      ...size,
      fonts: [
        { name: "Cormorant", data: serif, weight: 400, style: "normal" },
        { name: "Cormorant", data: serifItalic, weight: 400, style: "italic" },
        { name: "Manrope", data: sans, weight: 400, style: "normal" },
      ],
    },
  );
}
