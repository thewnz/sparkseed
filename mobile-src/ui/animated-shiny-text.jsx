// Magic UI Animated Shiny Text, adapted for Sparkseed theme tokens.
// https://magicui.design/r/animated-shiny-text.json · MIT, see THIRD_PARTY_NOTICES.md
export function AnimatedShinyText({ children, shimmerWidth = 88, ...props }) {
  return <span {...props} className="shiny-status" style={{ '--shiny-width': shimmerWidth + 'px' }}>
    {children}
  </span>;
}
