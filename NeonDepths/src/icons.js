const shapes={
  play:'<path d="M6 4.5a1 1 0 0 1 1.5-.86l12 7.5a1 1 0 0 1 0 1.72l-12 7.5A1 1 0 0 1 6 19.5Z" fill="currentColor" stroke="none"/>',
  stop:'<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" stroke="none"/>',
  audioOff:'<path d="M11 4 5.5 9H2v6h3.5l5.5 5Z M16 9l6 6m0-6-6 6"/>',
  audioOn:'<path d="M11 4 5.5 9H2v6h3.5l5.5 5Z M15 8q4 4 0 8m3-11q7 7 0 14"/>',
  camera:'<path d="M3 7h4l2-3h6l2 3h4q1 0 1 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 1-2Z"/><circle cx="12" cy="13" r="4"/>',
  help:'<circle cx="12" cy="12" r="9.3"/><path d="M9.3 9a2.8 2.8 0 1 1 4.4 2.4Q12 12.4 12 14m0 3h.01"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.2"/>',
  full:'<path d="M3 9V4q0-1 1-1h5m6 0h5q1 0 1 1v5m0 6v5q0 1-1 1h-5m-6 0H4q-1 0-1-1v-5"/>',
  exit:'<path d="M3 9h6V3m6 0v6h6m0 6h-6v6m-6 0v-6H3"/>',
  sliders:'<path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h3m4 0h11"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  reset:'<path d="M3 5v5h5M3.5 10a8.5 8.5 0 1 1 .8 6"/>',
  dice:'<g transform="rotate(-14 12 12)"><rect x="3" y="3" width="18" height="18" rx="4"/><path stroke-width="2.7" d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01"/></g>',
  plus:'<path d="M5 12h14m-7-7v14"/>',minus:'<path d="M5 12h14"/>',
  orbit:'<circle cx="12" cy="12" r="7"/><path d="M5 12c-6 4-5 8 6 4s15-12 7-10M16 3l2 3-3 2"/>',
  back:'<path d="m9 4-7 7 7 7M2 11h12q7 0 7 8"/>',
  eye:'<path d="M2 12q10-15 20 0-10 15-20 0Z"/><circle cx="12" cy="12" r="3"/>',
  drag:'<path d="M12 2v20M2 12h20M9 5l3-3 3 3M5 9l-3 3 3 3m14-6 3 3-3 3M9 19l3 3 3-3"/>',
  scroll:'<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 6v4"/>',
  focus:'<circle cx="12" cy="12" r="7.5"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>'
}
export const icon=key=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+shapes[key]+'</svg>'
