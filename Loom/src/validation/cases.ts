// Published cases the validation page checks against.

export interface DesignCase { name: string; rows: string[]; hangs: boolean; source: string }

/**
 * Designs: rows are wefts (top to bottom), columns warps (left to right), 1 = warp on top (black).
 * The three that fall apart are read from Hoskins and Thomas (1991), Figure 1.1, p. 36: "The
 * designs of the isonemal prefabrics of exact orders up to sixteen that fall apart". In each,
 * every strand goes both over and under, yet a set of strands lifts clean off the rest.
 */
const HT = 'J. A. Hoskins and R. S. D. Thomas, "The patterns of the isonemal two-colour two-way two-fold fabrics", Bull. Austral. Math. Soc. 44 (1991), Figure 1.1, p. 36.';

export const FALLS_APART: DesignCase[] = [
  { name: 'Plain weave', rows: ['10', '01'], hangs: true, source: 'Every thread changes sides at every crossing.' },
  { name: '2/2 twill', rows: ['1100', '0110', '0011', '1001'], hangs: true, source: 'A twill hangs together.' },
  { name: 'Five-shaft satin, step 2', rows: ['01111', '11011', '11110', '10111', '11101'], hangs: true, source: 'A satin hangs together.' },
  { name: 'Design 4-1-1*: every strand interlaces', rows: ['1101', '0001', '0111', '0100'], hangs: false, source: HT },
  { name: 'Design 4-1-2*, "the simplest houndstooth" as a structure', rows: ['1000', '1011', '1101', '0001'], hangs: false, source: `${HT} Houndstooth is woven as a colour effect on a 2/2 twill (the pattern book's Houndstooth), never as this structure.` },
  { name: 'Design 8-5-1*: every strand interlaces', rows: ['10111110', '10000010', '11111010', '00001010', '11101011', '00101000', '10101111', '10100000'], hangs: false, source: HT },
];

/**
 * A WIF file written for this page from the WIF 1.1 specification's section and key definitions
 * (Maple Hill Software, 1997, http://www.mhsoft.com/wif/wif1-1.txt): a sinking-shed draft with a
 * colour palette in the range 0-999, colours by thread, and spacing in inches. The specification
 * itself is not reproduced here; its terms allow implementing it, not redistributing it.
 */
export const WIF_SAMPLE: { name: string; text: string; expected: string; source: string } = {
  name: 'A WIF 1.1 file with a sinking shed, a 0-999 colour range and inches: read and converted',
  expected: '8 ends, 4 shafts, 4 treadles, 8 picks; lifts 3,4 / 1,4 / 1,2 / 2,3; 10 ends/cm',
  source: 'Section and key names as defined in the WIF 1.1 specification (Maple Hill Software, 1997).',
  text: [
    '[WIF]', 'Version=1.1', 'Date=April 20, 1997', 'Developers=wif@mhsoft.com', 'Source Program=Hand written', '',
    '[CONTENTS]', 'COLOR PALETTE=yes', 'WEAVING=yes', 'WARP=yes', 'WEFT=yes', 'COLOR TABLE=yes', 'THREADING=yes', 'TIEUP=yes', 'TREADLING=yes', 'WARP COLORS=yes', '',
    '[COLOR PALETTE]', 'Entries=2', 'Range=0,999', '',
    '[WEAVING]', 'Shafts=4', 'Treadles=4', 'Rising Shed=no', '',
    '[WARP]', 'Threads=8', 'Color=1', 'Units=Inches', 'Spacing=0.03937', 'Thickness=0.02', '',
    '[WEFT]', 'Threads=8', 'Color=2', 'Units=Inches', 'Spacing=0.03937', '',
    '[COLOR TABLE]', '1=999,999,999', '2=0,0,500', '',
    '[THREADING]', '1=1', '2=2', '3=3', '4=4', '5=1', '6=2', '7=3', '8=4', '',
    '[TIEUP]', '1=1,2', '2=2,3', '3=3,4', '4=1,4', '',
    '[TREADLING]', '1=1', '2=2', '3=3', '4=4', '5=1', '6=2', '7=3', '8=4', '',
    '[WARP COLORS]', '4=2', '',
  ].join('\r\n'),
};
