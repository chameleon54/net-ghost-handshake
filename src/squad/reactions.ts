import type { CalloutKind } from '../weapons/events';

/** What the reactions need to know of an enemy. */
export interface Reacting {
  readonly awake: boolean;
  readonly seesPlayer: boolean;
  readonly knowsFresh: boolean;
  readonly wounded: boolean;
  readonly state: string;
  readonly peekOut: number;
}

type Reaction = Extract<CalloutKind, 'contact' | 'contact_again' | 'badly_hurt'>;

// What the squad calls out because something became so, not because somebody decided it (6.2c, decision 353). Contact
// belongs to the whole squad: single enemies lose and find Rook with every peek. Only sight counts, not hearing. Badly
// hurt, an enemy calls it once, when he really goes back: one who is hurt on his way to Rook may still come on for a while.
export class Reactions<Member extends Reacting> {
  private contact: 'none' | 'seen' | 'lost' = 'none';
  private readonly calledHurt = new Set<Member>();

  constructor(private readonly callout: (kind: Reaction, by: Member) => void) {}

  /** Once per game update, after the enemies. */
  update(squad: readonly Member[]): void {
    const seer = squad.find((member) => member.awake && member.seesPlayer);
    if (seer) {
      if (this.contact !== 'seen') this.callout(this.contact === 'none' ? 'contact' : 'contact_again', seer);
      this.contact = 'seen';
    } else if (this.contact === 'seen' && !squad.some((member) => member.awake && member.knowsFresh)) {
      this.contact = 'lost';
    }
    for (const member of squad) {
      if (!member.wounded) this.calledHurt.delete(member);
      else if (member.awake && !this.calledHurt.has(member) && (member.state === 'retreat' || (member.state === 'cover' && member.peekOut === 0))) {
        this.calledHurt.add(member);
        this.callout('badly_hurt', member);
      }
    }
  }

  /** A new squad: it has not seen Rook yet. */
  reset(): void {
    this.contact = 'none';
    this.calledHurt.clear();
  }
}
