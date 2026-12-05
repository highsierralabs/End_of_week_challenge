// The mission a side branch of the tour offers at its end (plan T29 Rev 4), and the way to it:
// the missions panel of plan T30, opened at that mission's brief.
//
// The one thing to know before changing anything: the tour does not play missions itself. It
// asks T30's one controller of the app (`controllerFor`) to show the mission's brief and opens
// the missions panel, exactly as choosing it in the list would; the visitor launches it there.
// Mission ids are checked against T30's list by tests/tour/stops.test.ts.
import { type AppServices } from '../contracts/ui';
import { controllerFor } from '../missions/controller';
import { MISSIONS } from '../missions/list';
import { type TourBranch } from './types';

/** Id of T30's panel (src/missions/panel.tsx). */
export const MISSIONS_PANEL_ID = 'missions';

export interface MissionOffer {
  readonly id: string;
  readonly title: string;
}

/** The first of the branch's missions this build can play, or null. */
export function missionOffer(app: AppServices, branch: TourBranch): MissionOffer | null {
  if (!app.has(MISSIONS_PANEL_ID) || !app.openPanel) return null;
  for (const id of branch.missions) {
    const m = MISSIONS.find((x) => x.id === id);
    if (m && m.needs.every((n) => app.has(n))) return { id: m.id, title: m.title };
  }
  return null;
}

/** Show the mission's brief in the missions panel. */
export function openMission(app: AppServices, id: string): void {
  controllerFor(app).choose(id);
  app.openPanel?.(MISSIONS_PANEL_ID);
}
