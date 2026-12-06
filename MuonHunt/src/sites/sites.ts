import type { SiteDef, SiteId } from '../contracts';
import { BLOCK } from './block';
import { CONE } from './cone';
import { MINE } from './mine';
import { PYRAMID } from './pyramid';
import { VAULT } from './vault';

export const SITES: Record<SiteId, SiteDef> = {
  block: BLOCK,
  pyramid: PYRAMID,
  cone: CONE,
  mine: MINE,
  vault: VAULT,
};
