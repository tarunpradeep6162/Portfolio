/**
 * RC-01's themes. Each one is a complete setting - panel accent, stage light,
 * the robot's own lamps and the pitch of its sounds - so switching changes
 * the room, not just a colour. The CSS half lives in globals.css under
 * [data-rc01-theme]; keep the accents here and there in step.
 */
export const RC01_THEMES = {
  signal: {
    label: "Signal",
    accent: "#c9ff39",
    /** Light strips and visor. */
    glow: "#c9ff39",
    faceTint: "#ffffff",
    /** The hologram portrait is drawn in lime; other themes re-tint it from grey. */
    faceMono: 0,
    rim: "#5b9be6",
    edge: "#c9ff39",
    key: "#ffffff",
    /** Root of the room tone, Hz; cues are transposed to match. */
    root: 110,
  },
  midnight: {
    label: "Midnight",
    accent: "#7db4f5",
    glow: "#5b9be6",
    faceTint: "#8fc0ff",
    faceMono: 1,
    rim: "#2f6fc4",
    edge: "#7db4f5",
    key: "#dfe9ff",
    root: 98,
  },
  ivory: {
    label: "Ivory",
    accent: "#eeefe8",
    glow: "#f3efe2",
    faceTint: "#f3efe2",
    faceMono: 1,
    rim: "#c9d3e2",
    edge: "#fff4dc",
    key: "#fff6e8",
    root: 130.81,
  },
} as const;

export type Rc01Theme = keyof typeof RC01_THEMES;
export const rc01ThemeNames = Object.keys(RC01_THEMES) as Rc01Theme[];

export function isRc01Theme(value: unknown): value is Rc01Theme {
  return typeof value === "string" && (rc01ThemeNames as string[]).includes(value);
}
