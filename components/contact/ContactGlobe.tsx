/**
 * Static wireframe globe for the contact section ("the route to you").
 *
 * The cinema stage draws a 3D globe at this anchor, but the stage only runs
 * on capable desktops (never with reduced motion, low-power mode, missing
 * WebGL or slow frames). This SVG is what everyone else sees; CSS hides it
 * while the stage is live so the two never double up.
 */
const MERIDIANS = [18, 36, 54, 72, 90];
const PARALLELS = [-60, -30, 0, 30, 60];

export function ContactGlobe() {
  return (
    <svg viewBox="-110 -110 220 220" className="contact-globe h-full w-full" aria-hidden focusable="false">
      <defs>
        <radialGradient id="contact-globe-body" cx="38%" cy="34%" r="70%">
          <stop offset="0%" stopColor="#0f5aa8" stopOpacity="0.55" />
          <stop offset="55%" stopColor="#093e78" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#0b0b0c" stopOpacity="0.1" />
        </radialGradient>
      </defs>
      <circle r="88" fill="url(#contact-globe-body)" />
      <g fill="none" stroke="#5b9be6" strokeWidth="0.8" strokeOpacity="0.55">
        <circle r="88" strokeOpacity="0.8" />
        <g className="contact-globe-spin">
          {MERIDIANS.map((rx) => (
            <ellipse key={rx} rx={rx} ry="88" />
          ))}
        </g>
        {PARALLELS.map((lat) => {
          const y = 88 * Math.sin((lat * Math.PI) / 180);
          const rx = 88 * Math.cos((lat * Math.PI) / 180);
          return <ellipse key={lat} cy={y} rx={rx} ry={rx * 0.16} />;
        })}
      </g>
      <g transform="rotate(-22)">
        <ellipse rx="106" ry="30" fill="none" stroke="#c9ff39" strokeWidth="0.9" strokeOpacity="0.7" />
        <circle className="contact-globe-packet-still" cx="106" cy="0" r="3.4" fill="#c9ff39" />
        <circle className="contact-globe-packet" r="3.4" fill="#c9ff39">
          <animateMotion dur="9s" repeatCount="indefinite" path="M106,0 A106,30 0 1,1 -106,0 A106,30 0 1,1 106,0" />
        </circle>
      </g>
    </svg>
  );
}
