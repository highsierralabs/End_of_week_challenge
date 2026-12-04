# Ergosphere

A black-hole physics sandbox in the browser. It is being built; this file is a stub and is
written at release.

- What it will be and how it is put together: [architecture.md](architecture.md)
- How to work on it: [AGENTS.md](AGENTS.md)
- The tasks: [plans/](plans/), and what comes after the first version: [plans/BACKLOG.md](plans/BACKLOG.md)

```sh
npm ci
npm run check    # typecheck, lint, GLSL rules, plan ownership, unit tests
npm run build    # static site in dist/
npm run smoke    # the built site in GPU Chromium
```
