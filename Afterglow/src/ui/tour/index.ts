// The guided tour in one import: `import { Tour, TourOffer } from '../tour'`.
//
// Before changing it: the shell (src/ui/shell/Shell.tsx) mounts Tour and TourOffer and keeps the
// offered flag under TOUR_OFFERED_PREF; rename nothing here without changing it there.

export { Tour, TourOffer, type TourProps, type TourOfferProps } from './Tour';
export {
  TOUR_STEPS,
  TOUR_OFFERED_PREF,
  tourReducer,
  shouldOffer,
  placeCallout,
  placePhoneCard,
  stepLabel,
  type TourStep,
  type TargetSpec,
  type TourState,
  type TourAction,
  type Placement,
  type Rect,
  type Side,
} from './steps';
export { accessibleName, findTarget, findFirst, isShown, visibleBox, type Box } from './find';
