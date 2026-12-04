// Placeholder entry from T00 so the toolchain builds. T14 replaces it.
import { render } from 'preact';
import { signal } from '@preact/signals';
import { SONG_VERSION } from '../contracts';

const taps = signal(0);

function App() {
  return (
    <main>
      <h1>Afterglow</h1>
      <p>Song format {SONG_VERSION}. The studio is being built.</p>
      <button type="button" onClick={() => taps.value++}>Taps: {taps}</button>
    </main>
  );
}

render(<App />, document.getElementById('app')!);
