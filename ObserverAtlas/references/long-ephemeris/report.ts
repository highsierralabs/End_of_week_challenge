import {writeFileSync} from 'node:fs';
import {measure,render} from './measure.ts';

const report=render(measure());
if(process.argv.includes('--write'))writeFileSync(new URL('./RESULTS.md',import.meta.url),report);
else process.stdout.write(report);
