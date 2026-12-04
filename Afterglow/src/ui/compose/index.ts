// The composer in the studio (plan T19): `PartActions` puts "Write this part" and "Vary this
// part" in the clip editor's toolbar. The app mounts it as
//
//   <ClipEditor app={app} toolbarExtra={<PartActions app={app} />} />
//
// and it acts on the clip selected in the store.
//
// Before changing it: other views import only from here; add, do not rename.

export { PartActions, type PartActionsProps } from './PartActions';
export { type AppLike } from './types';
