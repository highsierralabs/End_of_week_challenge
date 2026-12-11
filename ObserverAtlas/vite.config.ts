import { defineConfig } from 'vite';
import {offlineEdition} from './src/offline/plugin.mjs';
export default defineConfig({base:'./',plugins:[offlineEdition()]});
