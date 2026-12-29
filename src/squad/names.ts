/** `list` in a random order, as a new list. */
function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Who is called what (6.2d, decision 354). A squad draws its names from the front of the line and they go to the back of it,
// so nobody shares a name within a squad, and one who just fell does not stand up again until the others have had a turn.
export class Names {
  private line: string[];

  constructor(
    roster: readonly string[],
    private readonly random: () => number = Math.random,
  ) {
    this.line = shuffled(roster, random);
  }

  /** The names of a new squad of `count`, which must not be more than the roster. */
  draw(count: number): string[] {
    const drawn = this.line.splice(0, count);
    this.line.push(...shuffled(drawn, this.random));
    return drawn;
  }
}
