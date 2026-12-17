import { ImageResponse } from "next/og";
import { LOGO_COMPACT } from "@/lib/brand/logo";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

/** Browser-tab icon: the compact monogram (thickened strokes survive 32 px). */
export default function Icon() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0b0b0c",
        borderRadius: 6,
      }}
    >
      <svg viewBox={LOGO_COMPACT.viewBox} width={22} height={28}>
        <path fill="#c9ff39" fillRule="evenodd" d={LOGO_COMPACT.d} />
      </svg>
    </div>,
    { ...size },
  );
}
