# Drafts: what was read, where, and how sure

Companion to `drafts.json` (9 drafts: 8 from Atwater 1928, 1 from Worst 1918).
Everything below was read from page images of public-domain scans. Nothing was taken
from a modern website or from memory.

## Sources examined

| Book | Scan used | Status | Outcome |
|---|---|---|---|
| Mary Meigs Atwater, *The Shuttle-Craft Book of American Hand-Weaving*, Macmillan 1928 | https://archive.org/details/shuttlecraftbook028554mbp (PDF: https://archive.org/download/shuttlecraftbook028554mbp/shuttlecraftbook028554mbp.pdf) | Published Oct 1928 with notice; US public domain since 1 Jan 2024. HathiTrust marks its 1928 Minnesota copies `pd` (record 101714616). | **Main source.** About 300 numbered drafts in clean graphic notation (one black square per end), with a standard tie-up and written treadlings. 8 drafts transcribed. |
| Same book, Digital Library of India copy | https://archive.org/details/in.ernet.dli.2015.179553 | same | Page images are 99.99% pixel-identical to the copy above, so it is the same scan, not an independent check. |
| Edward F. Worst, *Foot-Power Loom Weaving*, Bruce 1918 | https://archive.org/details/loomweafootpower00worsrich | c1918, US public domain | Chapter III "Colonial Patterns" (pp. 59-100) has about 20 overshot drafts. 1 transcribed (The Big Diamond). Its notation differs: tabby on 1&2 and 3&4. |
| Eliza Calvert Hall, *A Book of Hand-Woven Coverlets*, 1912 | Griswold archive PDFs https://www2.cs.arizona.edu/patterns/weaving/books/hec_covl_1.pdf and `_2.pdf`; full text https://distantreader.org/stacks/trust/uc2/uc2_ark+=13960=t3vt1mf85.txt | PD | No transcribable drafts. The only drafts are a photograph, "Old Drafts used in the Kentucky Mountains" (facing p. 120), of tally-mark paper drafts with no pattern names or tie-ups. Not used. I did not find it on Project Gutenberg. |
| John Hargrove, *The Weavers Draft Book and Clothiers Assistant*, Baltimore 1792 | https://www2.cs.arizona.edu/patterns/weaving/books/hj_draft.pdf (27 pp.) | PD | No coverlet or overshot drafts. It has engraved drafts for cloth weaves (plain cord, denims, fustians, "Large M's and O's", birdseyes, dimities, thicksetts) in an old notation that would need its own decoding. Not used. |
| Luther Hooper | Griswold archive lists *Hand-Loom Weaving* (Pitman, 1925 printing; first edition 1910) | US PD by date | Not examined: the book is British and does not cover overshot. |

## Method (applies to every Atwater draft and to Worst)

1. Extracted the full-resolution page image from the PDF: 3617x4773 px, 1-bit, for Atwater. For Worst the PDF images are only 916x700, so I used archive.org's 2748x2098 page image `.../page/n69.jpg`.
2. Read each 4-row draft with a small pixel reader written for the purpose (not shipped). For each row it finds the white cell squares. The row with no white cell in a column is that column's shaft, and the bottom row is shaft 1. The reader reports any column where 0 or 2+ rows lack a white cell. In every draft, the only columns it flagged were the blank margins outside the grid.
3. Looked at the overlay images by eye and compared spans of columns against the scan. For short drafts this covered most columns. For the long ones (No. 20 at 302 ends, Whig Rose at 102) it covered parts only.
4. Checked counts against the printed tick labels (every 10 ends) and line-end labels.
5. Ran your two overshot checks on every junction and on the repeat wrap-around (last end to first): odd/even alternation, and blocks on 1-2/2-3/3-4/4-1. **Every junction in every overshot draft passes, so there was nothing to report or re-read.** Caveat: these checks cannot catch a 2<->4 or 1<->3 substitution inside a run (1,2,1 misread as 1,4,1 passes both). The pixel reader makes such a swap unlikely, because it would take two simultaneous cell errors and the reader flags single ones.
6. Cross-checked threading against treadling where the book prints both. Honeysuckle (p. 115), Turkey-Foot (p. 157) and Whig Rose (p. 183) all step through blocks in the same order and size as my threading reads. In Honeysuckle, for example, the 7-end 1-2 block is woven "1, 6 times" and the 4-end blocks "3 times".

## Conventions you need from Atwater (all confirmed on page images)

- **Shaft numbering:** harness 1 is the front harness (pp. 95-96: "treadle number one ... tied to the two front lamms"). Draft rows are labelled 4,3,2,1 top to bottom, so the bottom row is the front shaft.
- **Reading order:** start from the right, where the draft is marked "Begin". p. 115: "beginning with the first block on the right and weaving the blocks in succession".
- **Tie-up and shed:** one standard six-treadle tie-up serves all four-shaft overshot drafts. It is printed as "Tie-Up all Patterns" on Diagram 6 (p. 158) and described on pp. 95-96: 1=1&2, 2=2&3, 3=3&4, 4=1&4, A=2&4, B=1&3. The shed is **sinking**: "The crosses on the tie-up drafts indicate ties that cause the indicated harnesses to sink" (p. 97). For rising-shed looms, tie the blanks (p. 97). p. 115 spells this out for lever looms: "for '1,' read 3&4, for '2,' read 1&4, for '3' read 1&2, for '4' read 2&3." The JSON gives both forms. The rising-shed tabby pair (A->1&3, B->2&4) is my application of the same rule.
- **Tabby:** "Treadling directions, when written out, indicate the pattern shots only, the alternating tabby shots being understood" (p. 115). p. 113 gives the order: tabby B, pattern, tabby A, pattern.
- **All overshot drafts use tabby 1-3 against 2-4** (p. 149).

## Per draft

**No. 3 Turkey-Foot** (Diagram 6, p. 158; treadling p. 157)
- 24 ends, read by count. The left label is hand-lettered and could be taken for "27". The tick "20" falls 4 ends from the left end, which fits 24.
- Book: "Pattern 3 is on opposites and should be treadled as follows: Treadle 1, 6 times; 3, 6 times; 2, 6 times; 4, 6 times." The threading's blocks (1-2, 3-4, 2-3, 1-4) match that order.
- Confidence: high throughout.

**No. 6 Honeysuckle** (Diagram 6, p. 158; treadling p. 115)
- 26 ends; label "26" agrees.
- Atwater says it was "apparently unknown in colonial days" and calls it modern. It is included because it is the book's own worked example.
- The treadling is printed in full and matches the block sizes.
- Confidence: high throughout.

**No. 8 Butternut** (Diagram 6, p. 158)
- 36 ends; label "36" agrees.
- Two places in the top row had merged white cells. The reader split them, and I confirmed both by eye.
- Treadling: "woven as drawn in" (p. 159).
- Confidence: high.

**No. 20 "Lily of the Valley, also Rose in the Wilderness and Bonaparte's March"** (Diagram 7, p. 161)
- 302 ends in four lines of 80/80/80/62. Line-end labels 80, 160 and 240 agree. The last label reads "30?".
- On lines 3 and 4 the reader's row-band detection merged two rows. Its fall-back of splitting the grid height into four equal bands gave clean results with no flagged columns.
- Treadling: "All these patterns are woven as drawn in" (p. 160).
- Confidence: high, but not every one of the 302 ends was checked by eye.

**No. 65 Single Chariot-Wheels, Small** (Diagram 15, p. 175; note p. 173)
- 74 ends by count. The label reads "7?"; the second digit is unclear in the scan.
- "It should be woven as drawn in."
- Confidence: high.

**No. 91 Whig Rose, or Methodist Wheel** (Diagram 19, p. 182; treadling p. 183)
- 102 ends: 60 on line 1 and 42 on line 2.
- The block structure is symmetric about the large rose, as a rose pattern should be.
- Treadling is transcribed exactly. **Flag:** the opening group prints "1, 3 times" twice in a row. I confirmed it on the page image, so it is not an OCR error. The threading's diamond around the repeat boundary implies the turn 3,4,1,2,1,4,3, and the print gives 3,4,1,2,1,1,4,3. This is probably a misprint, but I did not correct it.
- Atwater also says (p. 180) that woven as drawn in, the same threading gives a "Lover's Knot".

**No. 121 Monk's Belt** (Diagram 25, p. 195; note p. 196)
- 44 ends; label "44" agrees.
- Atwater says it is not an American colonial pattern.
- No treadling sequence is printed. The book says only: two pattern sheds, so treadles 2 and 4 of the standard tie-up go unused. Treadling confidence is low for that reason.

**No. 291 Herring-Bone and Goose-Eye** (Diagram 47, p. 270; text p. 272) - a twill, included for the app's basic set
- 22 ends. The left label reads like "2?", and the tick "20" two columns from the left end fits 22.
- I read "Tie-up 291" off the drawing: it is the standard pairs tie-up with treadles 5 and 6 as tabby.
- Both treadlings are printed and transcribed exactly, verified on the page image.

**Worst, The Big Diamond** (Fig. 77, p. 60; text pp. 59-63)
- Read from Fig. 77 and cross-checked against Fig. 76, which is the same draft with the groups bracketed. The text's own walk-through matches the reading: the first threads go 3,2 ("third heddle sticks ... second heddle sticks ... repeated four times"), then the 3-1, 4-1 and 4-2 groups.
- **Notation difference:** Worst's Colonial drafts put plain weave on sticks 1&2 against 3&4 (p. 62). His threading therefore fails your odd/even check as printed, but passes the equivalent check in his own frame (alternation between {1,2} and {3,4}).
- The JSON also gives a relabelled list (1->1, 3->2, 2->3, 4->4). This is Atwater's p. 149 transposition, and it passes the standard checks. It is my derivation and it moves threads between physical shafts. Atwater's p. 149 sentence lists the resulting blocks as "1-2, 1-3, 1-4 and 2-4"; the "1-2" there must be a slip for 2-3.
- **Unresolved:** the text says the pattern repeat is 168 ends, and I count 130 drawn. The "108 up to the arrow" figure does match my count (84 on line 1 plus 24 on line 2). A "4X" brace sits under a 10-end group (in reading order 4,1,3,2,3,2,3,2,3,2) just right of the left selvage. I could not find a reading of that brace that reaches 168: 130+30=160, 130+24=154. I give the threading exactly as drawn and mark repeat-level confidence low.
- Selvages are 4,2,3,1 x2 drawn under "2X" braces. The 32 ends the text gives for both selvages fit "thread the braced 8 twice".
- Tie-up pairs are explicit in the text: 2&3, 1&3, 1&4, 2&4, with tabby 1&2 and 3&4. Treadle positions are only partly explicit, and Worst himself calls the 1&4 treadle both "the fifth" and "the fourth".

## Not done / open

- I did not read any of the other ~290 Atwater drafts or ~19 Worst drafts, though the same method would work on them. Candidates with printed rose-fashion treadlings: No. 92 Whig Rose on opposites, No. 93 Wreath Rose (pp. 183-184), No. 66 (p. 173).
- I had no independent second scan of Atwater 1928. HathiTrust's Minnesota copies sit behind a Cloudflare challenge that blocks automated download, so all Atwater transcriptions rest on one scan.
