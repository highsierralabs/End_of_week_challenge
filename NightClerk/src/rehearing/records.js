import {assess,callFor} from '../comparison/model.js';
import {formFor} from '../comparison/forms.js';
import {issuePaper} from '../relief/paper.js';
import {issueRing} from '../relief/ring.js';

// Each experiment is a matched pair. The signed hut observations stay fixed.
// Only the named variable differs BETWEEN the two hypothetical records. Their
// common setup can differ from the signed history on several receipts.
const experiments = {
  clock: {
    paper:'clock',
    setup:'In both sets the key feeds the isolated load. Juniper keeps a local pair and its transfer card bounds the timing error. The second raw stamp moves 1 ms later in set B.',
    change(r,b) {
      r.source='local';
      r.serviceRoute='load';
      r.error=Math.min(r.error,r.limit-1);
      r.raw=[r.hut[0]+r.offset-1,r.hut[1]+r.offset+r.limit-r.error+b];
    }
  },
  gate: {
    paper:'service',
    setup:'Both switch tickets route the contact into the shared hut input. Juniper is on its test reference. The contact closes one 4 ms sample after the hut rises. In set B it reopens one sample earlier than in set A.',
    change(r,b) {
      r.serviceRoute='input';
      r.outpost='reference';
      r.returnEdges=[];
      r.edges=[r.hut[0]+4,r.hut[1]-r.limit-4*b];
    }
  },
  counter: {
    paper:'health',
    setup:'Both sets use two fresh unmasked batches. The first arrives complete and loses one beat in storage. The second batch sends one extra beat. Its stored count stays fixed while its input-tap count rises by one in set B.',
    change(r,b) {
      const first=r.rounds[0].sent, second=r.rounds[1].sent+1;
      r.rounds=[{sent:first,input:first,stored:first-1},{sent:second,input:second-1+b,stored:second-1}];
    }
  },
  gain: {
    paper:'health',
    setup:'Both fresh shots use the metered full input. The first return sits one division above the upper limit. The second stored height in set B is one division lower than in set A.',
    change(r,b) {
      const want=r.signal*r.south;
      r.checks=[{meter:r.signal,stored:want+r.limit+1},{meter:r.signal,stored:want-r.limit-b}];
    }
  },
  coverage: {
    paper:'clock',
    setup:'Both sets route the service key to the isolated load. Juniper retains both local field marks. The first aperture covers its full bracket. In set B the second aperture opens 1 ms later. The gate edges appear on all three sampler receipts.',
    change(r,b) {
      r.serviceRoute='load';
      r.wire='field';
      r.retained=[...r.hut];
      r.windows=r.hut.map((t,i)=>[t-r.error+(i===1?b:0),t+r.error]);
    }
  },
  paper: {
    paper:'health',
    setup:'Both sets keep the original capstan card, dwell times and ruler punches. A new first pull travels 2 mm beyond its target. The second pull travels 1 mm farther in set B.',
    change(r,b) {
      const first=r.trials[0].want+1, second=r.trials[1].want;
      r.trials=[{want:first,measured:first+2},{want:second,measured:second+1+b}];
    }
  },
  ring: {
    paper:'health',
    setup:'Both sets keep the original frozen ring and raw pull tickets. The first immediate read returns the serial just before the fresh write. Only the second read changes between sets. Compare it with the serial written to that slot.',
    change(r,b) {
      const first=r.tests[0].issued, second=r.tests[1].issued;
      r.tests=[{issued:first,returned:first-1},{issued:second,returned:b?second-r.capacity:second}];
    }
  }
};

function issue(record) {
  if (record.kind==='paper') return issuePaper(record);
  if (record.kind==='ring') return issueRing(record);
  const reason=assess(record);
  return {...formFor(record,reason),expected:callFor(reason)};
}

export function rehearingsFor(slip) {
  if (!slip?.comparison || !Object.hasOwn(experiments,slip.comparison.kind)) return null;
  const experiment=experiments[slip.comparison.kind];
  const acceptance=slip.checks.find(check=>check.id==='health')?.exhibit?.receipt;
  const sets=[0,1].map(b=>{
    const record=structuredClone(slip.comparison);
    experiment.change(record,b);
    const form=issue(record);
    if (acceptance) form.checks.find(check=>check.id==='health').exhibit.receipt=acceptance;
    const changed=form.checks.filter(check=>{
      const original=slip.checks.find(signed=>signed.id===check.id);
      return JSON.stringify(check)!==JSON.stringify(original);
    }).map(check=>check.id);
    return {...form,comparison:record,channels:slip.channels,traceNote:slip.traceNote,changed};
  });
  return {paper:experiment.paper,setup:experiment.setup,sets};
}
