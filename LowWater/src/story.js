export const plates = {
  cover: {
    caption: 'Bellstrand from the east bank',
    description: 'A winding stone causeway cuts across green shallows toward a huddle of roofs.',
    label: 'East bank', time: '06:12', tide: .78,
    title: 'Low Water', subtitle: 'A walk on the old coast road.',
    text: 'The tide has gone out farther than it has all winter. From the east bank you can see a road that usually belongs to the sea. In your pocket, a tin of rubbing wax and three sheets of thin paper.',
  },
  quay: {
    caption: 'The lower quay', label: 'Lower quay', time: '06:28', tide: .43,
    description: 'Old quay blocks and a rusted mooring ring stand above the rippled flats.',
    title: 'The first stone',
    text: 'You step from shingle onto paving. The soles of your shoes make a different sound here. A mooring ring lies flat in a bed of shells. Beside it, on a block too heavy for anyone to pocket, someone has cut a circle in two.',
    details: [
      ['Mooring ring', 'The iron has worn an oval hollow in the stone. It used to swing with every boat that came alongside. Now one small limpet holds it fast.', .29, .70],
      ['Stone joint', 'The circle runs across the seam between two blocks. One half on each. Whoever set these stones wanted to be able to put them together again.', .66, .68],
    ],
    foundTitle: 'Two halves of a circle',
    found: 'The wax skips over the join. On your paper the circle has a thin white line through its middle. You fold the sheet with the wax facing inward.',
    markDescription: 'A circle split down the middle by a narrow joint.', object: 'The joining mark', instruction: 'Lay the first sheet across the mason’s mark.',
  },
  orchard: {
    caption: 'The orchard stair', label: 'Orchard stair', time: '06:43', tide: .19,
    description: 'A flight of salt-stained steps climbs past a low stone wall and the remnants of the orchard.',
    title: 'Where the pears grew',
    text: 'Four steps go up to a garden with no gate. At the turn of the stair is a pear cut into a post, its leaf cocked to one side. Even under a thumb of grey salt you can feel a bite missing from the fruit.',
    details: [
      ['Garden wall', 'A piece of blue crockery is mortared into the wall. The chip is turned inward so a hand running along the top would meet only the glaze.', .28, .55],
      ['Last step', 'There is room for two small feet on the top step. From here the path looks almost straight. Down at shoe height it was full of turns.', .65, .71],
    ],
    foundTitle: 'A pear with a bite out',
    found: 'The notch in the fruit comes through first. The leaf is the last part to take the wax. It curls left, as if a wind were blowing across the paper.',
    markDescription: 'A pear with one small bite missing and a single leaf curled left.', object: 'The orchard pear', instruction: 'Spread the second sheet against the gatepost.',
  },
  slipway: {
    caption: 'The boatbuilders’ slip', label: 'Old slipway', time: '06:43', tide: .19,
    description: 'Weathered boat-launching rails and the curved ribs of a wooden hull rest above the waterline.',
    title: 'Where the boats slid out',
    text: 'Two rails run down the beach until the water covers them. Beside them, a long timber carries the shallow carving of a swallow. One tail feather is longer than the other. A bead of sea water hangs at its tip.',
    details: [
      ['Launch rails', 'The rails are still smooth along their crowns. You imagine a hull moving the last few feet in a rush, the whole weight of it suddenly gone.', .35, .72],
      ['Hull rib', 'The rib curves like a hand held out for change. On its inner edge a builder made five pencil strokes. Three are still dark enough to count.', .69, .57],
    ],
    foundTitle: 'An uneven tail',
    found: 'The bird looks quick even in wax. The long feather leaves a blue stroke almost to the edge of the sheet. You fold it carefully clear of the crease.',
    markDescription: 'A swallow with one tail feather longer than the other.', object: 'The slipway swallow', instruction: 'Lay the second sheet along the boatbuilder’s timber.',
  },
  school: {
    caption: 'The school threshold', label: 'School lane', time: '07:02', tide: .27,
    description: 'The remains of a low school wall frame a quiet lane; beyond it the water is beginning to return.',
    title: 'A door the sea can open',
    text: 'The two paths meet at a doorway. Nothing hangs on its hinges now. On the upright, alongside a row of short cuts, there is that divided circle again. One cut is so low you have to kneel to touch it.',
    details: [
      ['Height marks', 'Some are neat as the edge of a ruler. Others rise at one end, as though the person being measured had stood on tiptoe at the last moment.', .34, .56],
      ['Empty sill', 'Two square sockets are full of clear water. There was a timber here once. Somebody lifted it cleanly out, without breaking the stone.', .67, .75],
    ],
    foundTitle: 'The height of a child',
    found: 'The little cuts come through as a ladder of light. Between them sits the mason’s circle. Another marked piece, meant to find its way back to its neighbour. Water taps the bottom of the lane. Time to cross.',
    markDescription: 'Child-height notches flank the same divided circle found on the quay.', object: 'The school marks', instruction: 'Smooth your last sheet over the school doorpost.',
  },
  'return-orchard': {
    caption: 'Morning at the new school', label: 'Upper village', time: '08:10', tide: .86,
    description: 'On the dry hillside the new school has a pear carved above its entrance.',
    title: 'The pear is still in season',
    text: 'In the upper village a child holds the school door for you. Above her head is a pear. One bite missing. One leaf curled left. You open your second sheet and hold it up. The gate is gone, but someone carried its other post up the hill.',
    after: 'Halfway through the door, the child looks up to see what you are looking at. She smiles as if you have just learned somebody’s name.',
  },
  'return-slipway': {
    caption: 'The morning ferry', label: 'Upper village', time: '08:10', tide: .86,
    description: 'A working ferry rides at the new landing, a fork-tailed swallow carved across its stern.',
    title: 'The swallow still goes to sea',
    text: 'The morning ferry turns at the new landing. A swallow slides across the water on its stern. One tail feather longer than the other. You open your second sheet. The boatbuilder had a pair of birds. One stayed to watch the slip. One went afloat.',
    after: 'The ferryman catches the rope. The swallow comes to rest against the landing, ready for the next crossing.',
  },
};
export const routeNames = { orchard: 'Orchard stair', slipway: 'Old slipway' };
export function sceneFor(s) {
  if (s.phase === 'cover') return 'cover';
  if (['shore','ending'].includes(s.phase)) return 'return-' + s.route;
  return ['quay', s.route, 'school'][s.index];
}
