// A single editorial illustration, not a plot of research data.
export function IdeaPrint() {
  return <svg className="idea-print" viewBox="0 0 360 200" fill="none" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
    <circle cx="219" cy="82" r="56" fill="currentColor" opacity=".07" />
    <circle cx="219" cy="82" r="76" stroke="currentColor" strokeDasharray="1 5" opacity=".55" />
    <circle cx="219" cy="82" r="25" fill="var(--print-sun)" />
    {Array.from({length: 32}, (_, i) =>
      <path key={i} stroke="currentColor" strokeWidth=".85" opacity={.28 + i * .016}
        d={'M-10 ' + (124 + i * 2.2) + ' C90 ' + (140 - i * 3.6) + ' 104 ' + (36 + i * 3.8) + ' 196 ' + (116 + i * 1.7) + ' S311 ' + (20 + i * 3.4) + ' 390 ' + (37 + i * 3.8)} />)}
  </svg>;
}
