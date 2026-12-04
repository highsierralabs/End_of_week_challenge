const paths = {
  ridge: 'M2 19 9 5l4 7 3-5 6 12H2Zm5-6 2-4 2 4m2 6 3-6 3 6',
  book: 'M3 4h6c2 0 3 1 3 2 0-1 1-2 3-2h6v15h-6c-2 0-3 1-3 2 0-1-1-2-3-2H3V4Zm9 2v14',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-5v6l4 2',
  file: 'M3 7h7l2 2h9v10H3V7Zm0 0V5h7l2 2h7v2',
  watch: 'M3 11s3-5 9-5 9 5 9 5-3 6-9 6-9-6-9-6Zm12 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  wake: 'M7 3 4 5c-2 3 1 8 5 12s9 6 11 3l1-3-5-3-2 3c-3-1-6-5-7-7l3-2-3-5Z',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  check: 'm4 12 5 5L20 6',
  close: 'm6 6 12 12M18 6 6 18',
  list: 'M7 3h13v18H4V6h3V3Zm1 6h8m-8 4h8m-8 4h5',
  signal: 'M2 13h5l3-7 4 13 3-9 2 3h3',
  expand: 'm6 9 6 6 6-6',
  sun: 'M2 18h20M6 17a6 6 0 0 1 12 0M12 2v4M3 7l3 3m15-3-3 3',
};
export function icon(name, size = 18) {
  return (
    '<svg aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    (paths[name] || paths.signal) +
    '"></path></svg>'
  );
}
