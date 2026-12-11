// From ObserverAtlas, pack the JPL vectors used by the independent numerical tests.
import {readFileSync,writeFileSync} from 'node:fs';
const fixture=JSON.parse(readFileSync('tests/sky/horizons.json','utf8'));
const bodies=Object.entries(fixture.bodies).map(([body,record])=>'    '+JSON.stringify(body)+':'+JSON.stringify(record));
const output='{\n  "dates":'+JSON.stringify(fixture.dates)+',\n  "bodies":{\n'+bodies.join(',\n')+'\n  }\n}\n';
writeFileSync('src/almanac/horizons.json',output);
console.log(fixture.dates.length+' dates and '+bodies.length+' planet records, packed without numerical rounding.');
