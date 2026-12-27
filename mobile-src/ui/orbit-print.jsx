// SVG adaptation of Magic UI Orbiting Circles (MIT, THIRD_PARTY_NOTICES.md).
// https://magicui.design/r/orbiting-circles.json
export function OrbitPrint() {
  return <svg viewBox="0 0 320 140" className="orbit-print" aria-hidden="true">
    <g transform="translate(164 70) rotate(-19)" fill="none" stroke="currentColor">
      {[140, 116, 92, 68, 44].map((radius, index) => (
        <g key={radius} transform={'rotate(' + index * 6 + ') scale(1 .42)'}>
          <circle r={radius} opacity={.26 + index * .055} strokeWidth="1.3" strokeDasharray={index === 0 ? '2 5' : undefined} />
          <g className="orbit-satellite" style={{ '--angle': (index * 119 + 12) + 'deg', '--turn': (34 + index * 7) + 's' }}>
            <circle cx={radius} r={index === 1 ? 5 : 3} transform="scale(1 2.38)" stroke="none" fill="currentColor" />
          </g>
        </g>
      ))}
    </g>
    <circle cx="164" cy="70" r="30" fill="#dd8650" opacity=".12" />
    <circle cx="164" cy="70" r="19" fill="#dd8650" />
    <path d="M164 57 Q164 70 177 70 Q164 70 164 83 Q164 70 151 70 Q164 70 164 57" fill="#fff8e9"/>
  </svg>;
}
