// The manifest module vite.config.ts serves (Rev 2 of plan T00): see `manifest.ts`.
//
// The one thing to know before changing anything: it exists only in a Vite build or dev server,
// not under vitest, so only `lazy.ts` imports it and no test imports `lazy.ts`.
// Typed `unknown` here (an ambient module cannot import a relative path); `lazy.ts` reads it as
// a `RegistryManifest`.
declare module 'virtual:ergosphere-registry' {
  const manifest: unknown;
  export default manifest;
}
