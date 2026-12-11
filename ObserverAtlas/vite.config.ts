import { defineConfig } from 'vite';
import {offlineEdition} from './src/offline/plugin.mjs';
import {referenceTables} from './src/sources/plugin.mjs';
export default defineConfig({base:'./',plugins:[referenceTables(),offlineEdition()]});
