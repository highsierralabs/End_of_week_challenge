const graphics:Record<string,string>={
print:'<path d="M6 8V2h12v6M6 17H3V8h18v9h-3m-12-3h12v8H6zM17 11h1"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4M4 4l3 3m10 10 3 3M4 20l3-3M17 7l3-3"/>',
book:'<path d="M2 4q5-2 10 1 5-3 10-1v15q-5-2-10 1-5-3-10-1zM12 5v15m-7-12 4 1m6 0 4-1"/>',
cabinet:'<path d="M3 5h18v14H3zM6 5V3h12v2M3 11h18M9 8h6m-6 7h6M5 19v2m14-2v2"/>',
expand:'<path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/>',
arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',left:'<path d="m14 5-7 7 7 7"/>',right:'<path d="m10 5 7 7-7 7"/>',
play:'<path d="m7 3 14 9-14 9z" fill="currentColor" stroke="none"/>',pause:'<path d="M7 4v16m10-16v16" stroke-width="4"/>',
back:'<path d="M4 5v14m15-14L8 12l11 7z"/>',ahead:'<path d="M20 5v14M5 5l11 7-11 7z"/>',
reverse:'<path d="M20 17a8 8 0 0 0-14-8l-3 3m0-7v7h7"/>',
time:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 3"/>', calendar:'<rect x="3" y="5" width="18" height="16" rx="1"/><path d="M7 2v6m10-6v6M3 10h18"/>',
zoom:'<circle cx="10" cy="10" r="6"/><path d="m14.5 14.5 6 6M7 10h6m-3-3v6"/>',minus:'<path d="M5 12h14"/>',plus:'<path d="M5 12h14m-7-7v14"/>',
tilt:'<path d="m2 15 11-8 9 4-11 8zM4 9a8 8 0 0 1 12-5m-5 0 5 0-1-3"/>', reset:'<path d="M5 7a8 8 0 1 1-1 9M3 3v6h6"/>',
fold:'<path d="M2 5l6 2 8-3 6 2v13l-6-2-8 3-6-2zM8 7v13m8-16v13"/>',close:'<path d="m5 5 14 14M5 19 19 5"/>',down:'<path d="m5 9 7 6 7-6"/>',
quill:'<path d="M3 21c6-9 8-14 16-18q2 8-7 14l-5 1m1-4 5-1"/>', ruler:'<path d="m2 16 14-14 6 6L8 22zM7 12l3 3m1-7 2 2m1-6 3 3"/>',
sight:'<circle cx="12" cy="12" r="6"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/>', star:'<path d="m12 1 2.5 8.5L23 12l-8.5 2.5L12 23l-2.5-8.5L1 12l8.5-2.5z"/>'};
export function icon(name:string,size=18){return `<svg class="ico" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">${graphics[name]||''}</svg>`}
