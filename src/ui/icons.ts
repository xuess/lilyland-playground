const paths: Record<string, string> = {
  leaf: `<path d="M20 4C11 4 5 9 5 16c0 2 1 3 3 3 7 0 12-5 12-15Z"/><path d="M5 20c2-6 6-9 11-11"/>`,
  music: `<path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>`,
  puzzle: `<path d="M9 4h4a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V6a2 2 0 0 1 2-2h1v6h-1a2 2 0 0 0 0 4h1v6h-5v-1a2 2 0 0 0-4 0v1H4v-5h2a2 2 0 0 0 0-4H4V4h5Z"/>`,
  brush: `<path d="m14 4 6 6-8.5 8.5a3 3 0 0 1-2.1.9H6v-3.4c0-.8.3-1.6.9-2.1L14 4Z"/><path d="m12 6 6 6"/><path d="M6 20c-1 1-3 1-4 0 0-2 1-3 3-3"/>`,
  lantern: `<path d="M12 3v3"/><path d="M8 6h8l2 4v5l-2 4H8l-2-4V10l2-4Z"/><path d="M8 6c0 1.5 1.8 3 4 3s4-1.5 4-3"/><path d="M8 19c0-1.5 1.8-3 4-3s4 1.5 4 3"/><path d="M9 21h6"/>`,
  treehouse: `<path d="M12 3 4 10v11h16V10l-8-7Z"/><path d="M9 21v-6h6v6"/><path d="M4 10h16"/><path d="M2 8l3-3M22 8l-3-3"/>`,
  star: `<path d="m12 2.8 2.8 5.7 6.3.9-4.6 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.4l6.2-.9L12 2.8Z"/>`,
  sparkle: `<path d="M12 2c.6 5.5 2.5 7.4 8 8-5.5.6-7.4 2.5-8 8-.6-5.5-2.5-7.4-8-8 5.5-.6 7.4-2.5 8-8Z"/><path d="M19 15c.3 2 1 2.7 3 3-2 .3-2.7 1-3 3-.3-2-1-2.7-3-3 2-.3 2.7-1 3-3Z"/>`,
  speaker: `<path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="M16 8a5 5 0 0 1 0 8"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>`,
  mute: `<path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="m16 9 5 6M21 9l-5 6"/>`,
  home: `<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>`,
  book: `<path d="M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3V4Z"/><path d="M18 7h2v13H7"/><path d="M8 8h6M8 12h6"/>`,
  moon: `<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z"/><path d="M17 3v2M20 6h2M16 7l1.5-1.5"/>`,
  sun: `<circle cx="12" cy="12" r="4.2"/><path d="M12 2v2.4M12 19.6V22M4.2 4.2l1.7 1.7M18.1 18.1l1.7 1.7M2 12h2.4M19.6 12H22M4.2 19.8l1.7-1.7M18.1 5.9l1.7-1.7"/>`,
  play: `<path d="M8 5.5v13l10-6.5L8 5.5Z"/>`,
  back: `<path d="m14.5 5-7 7 7 7"/><path d="M8 12h11"/>`,
  refresh: `<path d="M20 8V3l-2.2 2.2A8 8 0 1 0 20 12"/><path d="M20 3h-5"/>`,
  check: `<path d="m4 12 5 5L20 6"/>`,
  close: `<path d="m6 6 12 12M18 6 6 18"/>`,
  undo: `<path d="M9 7 4 12l5 5"/><path d="M4 12h9a6 6 0 0 1 0 12h-1"/>`,
  trash: `<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/><path d="M10 11v5M14 11v5"/>`,
  download: `<path d="M12 3v11"/><path d="m7 10 5 5 5-5"/><path d="M4 19h16"/>`,
  hint: `<path d="M9 18h6"/><path d="M10 21h4"/><path d="M8.5 14.5A6 6 0 1 1 15.5 14.5c-.9.7-1.5 1.5-1.5 2.5h-4c0-1-.6-1.8-1.5-2.5Z"/>`,
  camera: `<path d="M4 8h3l1.5-2h7L17 8h3v11H4V8Z"/><circle cx="12" cy="13.2" r="3.4"/>`,
  hand: `<path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10"/><path d="M12 10V4.5a1.5 1.5 0 0 1 3 0V10"/><path d="M15 10V6.5a1.5 1.5 0 0 1 3 0V13c0 4-2 7-6 7-3 0-5-1.5-6.5-4L4 12.5a1.5 1.5 0 0 1 2.5-1.7L9 13"/>`,
  heart: `<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z"/>`,
  flower: `<circle cx="12" cy="12" r="2.4"/><path d="M12 9.6C12 6 10.6 3 8.5 3 6.5 3 5 5 5 7c0 2.5 2.5 3.8 4.6 3.9M14.4 12c3.6 0 6.6-1.4 6.6-3.5 0-2-2-3.5-4-3.5-2.5 0-3.8 2.5-3.9 4.6M12 14.4C12 18 13.4 21 15.5 21c2 0 3.5-2 3.5-4 0-2.5-2.5-3.8-4.6-3.9M9.6 12c-3.6 0-6.6 1.4-6.6 3.5 0 2 2 3.5 4 3.5 2.5 0 3.8-2.5 3.9-4.6"/>`,
  paw: `<circle cx="7" cy="8" r="1.8"/><circle cx="12" cy="6" r="1.8"/><circle cx="17" cy="8" r="1.8"/><path d="M8 14c0-2 1.8-3.5 4-3.5s4 1.5 4 3.5c0 2.5-2 4.5-4 4.5s-4-2-4-4.5Z"/>`,
  eye: `<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>`,
  lock: `<rect x="5" y="10" width="14" height="10" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>`,
  bubble: `<circle cx="11" cy="13" r="7.5"/><path d="M7.2 10.6a4.6 4.6 0 0 1 3-2.3"/><circle cx="18.5" cy="5.5" r="1.6"/>`,
  eraser: `<path d="m15 4 5 5-9.5 9.5H6l-3-3L15 4Z"/><path d="m9 9.5 5.5 5.5"/><path d="M11 20h10"/>`,
  arrowLeft: `<path d="M19 12H5M11 6l-6 6 6 6"/>`,
  arrowRight: `<path d="M5 12h14M13 6l6 6-6 6"/>`,
};

export function icon(name: string, size = 24, cls = ''): string {
  const p = paths[name] ?? paths.star;
  return `<svg class="icon ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

export function starIcon(size = 24, filled = true): string {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">${paths.star}</svg>`;
}
