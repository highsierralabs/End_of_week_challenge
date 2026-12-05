// What embed mode shows instead of the shell (plan T32, backlog E8): the scene's name, a play
// button when the address asks for one, and a link that opens the full sandbox in a new tab.
//
// The one thing to know before changing anything: this is mounted by the app shell, not by the
// registry, and only when `readEmbed(location.search)` says so; it must stay small, because it is
// then part of the first load. It reads the scene's name from the store's `loaded` when the
// services carry it, as the editor does, and otherwise shows only the link.
import { type AppServices, type Readable } from '../contracts/ui';
import { type Scene } from '../contracts/scene';
import { IconButton } from '../ui/kit/Button';
import { useReadable } from '../ui/kit/util';
import { type EmbedOptions, withEmbed } from './embed';
import './capture.css';

const NO_SCENE: Readable<Scene | null> = { value: null, peek: () => null, subscribe: () => () => {} };

export function EmbedChrome({ app, options }: { readonly app: AppServices; readonly options: EmbedOptions }) {
  const loaded = useReadable((app as AppServices & { readonly loaded?: Readable<Scene | null> }).loaded ?? NO_SCENE);
  const time = useReadable(app.time);
  const full = typeof location !== 'undefined' ? withEmbed(location.href, false) : './';
  return (
    <div class="eg-embed" role="region" aria-label="Ergosphere">
      {options.controls && (
        <IconButton icon={time.paused ? 'play' : 'pause'} label={time.paused ? 'Play' : 'Pause'} onClick={() => app.setPaused(!time.paused)} />
      )}
      {loaded && <span class="eg-embed__name">{loaded.name}</span>}
      <a class="eg-embed__link" href={full} target="_blank" rel="noopener">Open in Ergosphere</a>
    </div>
  );
}
