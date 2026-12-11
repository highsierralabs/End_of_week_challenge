import { xmlText, typeLicences } from '../press-credits/index.ts';
import regularFont from '@fontsource/eb-garamond/files/eb-garamond-latin-400-normal.woff2?url';
import titleFont from '@fontsource/im-fell-english/files/im-fell-english-latin-400-normal.woff2?url';
import { portrait, type Astronomy } from '../contracts.ts';
import { contact } from './optics.ts';
import { percentLit } from '../cabinet/geometry.ts';
import { exposure, formattedDate, isoDay, readingText, type Pin } from './model.ts';

async function embedded(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Plate material unavailable.');
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
const escape = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export async function paperRecord(pins: readonly Pin[], astro: Astronomy): Promise<string> {
  if (!pins.length) throw new Error('Pin an observation first.');
  const subjects = Array.from(new Set(pins.map((p) => p.body)));
  const images = new Map(
    await Promise.all(subjects.map(async (p) => [p, await embedded(portrait(p))] as const)),
  );
  const [serif, display, licences] = await Promise.all([
    embedded(regularFont),
    embedded(titleFont),
    typeLicences(['eb-garamond', 'im-fell-english']),
  ]);
  const cells = pins
    .map((pin, i) => {
      const ex = exposure(astro, pin.body, pin.time);
      const x = 70 + (i % 3) * 253,
        y = 159 + Math.floor(i / 3) * 245;
      const svg = contact(ex, 'record-' + i, pin.reading, images.get(pin.body)).replace(
        '<svg viewBox',
        '<svg x="0" y="33" width="127" height="127" viewBox',
      );
      return `<g transform="translate(${x} ${y})">
      <path d="M-6 0h227M-6 211h227" stroke="#ac956f" stroke-width=".8"/>
      <text y="23" class="title" font-size="21">${pin.body}</text>
      <text x="217" y="22" font-size="16" text-anchor="end">${formattedDate(ex.time)}</text>
      ${svg}
      <text x="139" y="69" font-size="20">${readingText(ex.width)}</text><text x="139" y="85" font-size="14">disc diameter</text>
      <text x="139" y="117" font-size="20">${escape(percentLit(ex.lit))}</text><text x="139" y="133" font-size="14">in sunlight</text>
      <text y="181" font-size="15">Earth distance · ${ex.distance.toFixed(3)} au</text>
      <text y="201" font-size="15">${pin.reading === null ? 'Computed observation' : 'Wire reading · ' + readingText(pin.reading)}</text>
    </g>`;
    })
    .join('');
  const height = pins.length > 3 ? 750 : 525;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${height}" viewBox="0 0 900 ${height}" role="img" aria-labelledby="t d">
<metadata>${xmlText(JSON.stringify({ fontLicences: licences, edition: 'The Observer’s Atlas · Dated Eyepiece' }))}</metadata><title id="t">The Observer’s Atlas — Dated Eyepiece</title><desc id="d">A comparative sheet of ${pins.length} modelled observations from Earth, drawn at a shared angular scale.</desc>
<style>@font-face{font-family:AtlasText;src:url("${serif}") format("woff2")}@font-face{font-family:AtlasDisplay;src:url("${display}") format("woff2")}text{font-family:AtlasText,Georgia,serif;fill:#423d32}.title{font-family:AtlasDisplay,Georgia,serif}svg[viewBox="0 0 100 100"] text{fill:#eddaac}</style>
<rect width="900" height="${height}" fill="#f4ebd3"/><rect x="19" y="19" width="862" height="${height - 38}" fill="none" stroke="#9c8052" stroke-width="1.6"/><rect x="24" y="24" width="852" height="${height - 48}" fill="none" stroke="#9c8052" stroke-width=".6"/>
<text x="450" y="59" text-anchor="middle" font-size="15" letter-spacing="3.4">THE OBSERVER’S ATLAS</text>
<text x="450" y="104" text-anchor="middle" font-size="45" class="title">The Dated Eyepiece</text>
<text x="450" y="131" text-anchor="middle" font-size="18">Comparative observations at the centre of Earth · 00:00 UTC</text>
${cells}
<path d="M65 ${height - 108} H835" stroke="#ad956e" stroke-width="1"/>
<text x="65" y="${height - 83}" font-size="17">Each blue field spans 80 arcseconds across. The short rule measures 10 arcseconds.</text>
<text x="65" y="${height - 60}" font-size="15">Mean spherical diameters from JPL · dates, phases and Earth distances from Astronomy Engine.</text>
<text x="65" y="${height - 39}" font-size="15">Bright limbs face right. Rings, atmospheric blurring and surface orientation are omitted.</text>
</svg>`;
}

export function recordName(pins: readonly Pin[]): string {
  const dates = pins.map((p) => p.time);
  return `observers-atlas-eyepiece-${isoDay(Math.min(...dates))}-to-${isoDay(Math.max(...dates))}.svg`;
}
