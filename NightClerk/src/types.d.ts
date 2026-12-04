export type Call = 'file' | 'watch' | 'wake';
export type Channel = {id: string, label: string, samples: number[]};
export type Reading = {id: string, label: string, instrument: string, result: string, value: string};
export interface Slip {
  id: string;
  family: string;
  storyKey?: string;
  changeover?: boolean;
  changeLog?: {time:string, entry:string}[];
  extraDuty?: boolean;
  title: string;
  time: string;
  entry: string;
  durationMs: number;
  channels: [Channel, Channel];
  traceNote: string;
  checks: Reading[];
  expected: Call;
  finding: string;
  decisive: string;
}
export type Edition = 'duty' | 'extended' | 'comparison' | 'relief' | 'changeover';
export type Shift = {version: 1, seed: number, edition?: Edition, calls: Call[], opened: string[][], margins?: {note:string, cited:string[]}[]};
