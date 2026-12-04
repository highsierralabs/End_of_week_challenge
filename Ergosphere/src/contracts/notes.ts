// The shape of a physics note (architecture.md section 5.10). FROZEN: a change here is a
// contract change request recorded in plans/T00-foundation.md.
//
// The one thing to know before changing anything: notes are how the build keeps its promise to
// say what is approximate. Each physics plan writes its own, in its own folder, in a file named
// notes.ts; the notes panel only collects and shows them. Text is plain: the renderer never
// treats a note as HTML.

/** A published source. At least one of `doi`, `arxiv` or `url` says where to find it. */
export interface Source {
  /** Authors and year as cited: "Page and Thorne 1974". */
  readonly cite: string;
  /** Journal, volume and page, or the book. */
  readonly where: string;
  readonly doi?: string;
  readonly arxiv?: string;
  readonly url?: string;
}

export interface PhysicsNote {
  readonly id: string;
  /** The feature it explains, for grouping and for the "about the physics" page: 'picture', 'disk', 'motion', 'merger', 'fluid', 'ship', 'waves', 'sound', 'data', 'sky', 'overlays', 'general'. */
  readonly feature: string;
  readonly title: string;
  /** Position within its feature. */
  readonly order: number;
  /** Paragraphs separated by a blank line, in a visitor's words. `*emphasis*` and lines starting with "- " are the only markup. */
  readonly body: string;
  /** One sentence each: what this feature does not get exactly right. */
  readonly approximations: readonly string[];
  readonly sources: readonly Source[];
}
