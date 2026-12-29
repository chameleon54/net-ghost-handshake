import type { Camera } from 'three';
import { dialogueConfig } from '../config/dialogue';
import { roleNames, speakers, type DialogueLine } from '../data/dialogue';
import type { Shouter } from '../dialogue/dialogue';
import { bearingRad } from './bearing';

const textColour = '#ffffff';
// A dark edge all round the letters instead of a box (decision 349), so they can be read against pale walls and smoke.
const darkEdge = '0 0 2px #000, 0 0 2px #000, 0 0 4px #000, 0 1px 6px rgba(0,0,0,0.9)';
const shoutSizeShare = 0.85; // an enemy's line is a little smaller than PP's and Rook's

/** What a row of subtitles shows: a dialogue's line, and the enemy who shouts it. */
interface Said {
  readonly current: DialogueLine | null;
  readonly by: Shouter | null;
}

/** One line of subtitles: an arrow toward the speaker if he is in the room, his name in a colour of its own, the words. */
class Row {
  readonly element = document.createElement('div');
  private readonly arrow = document.createElement('span');
  private readonly name = document.createElement('span');
  private readonly text = document.createElement('span');
  private shown: DialogueLine | null = null;

  constructor(private readonly sizeShare: number) {
    this.element.style.cssText = `min-height:1.35em;font-size:${dialogueConfig.textSizePx * sizeShare}px;opacity:0`;
    this.arrow.style.cssText =
      'display:none;width:0.7em;height:0.85em;margin-right:0.5em;vertical-align:-0.08em;filter:drop-shadow(0 0 1px #000) drop-shadow(0 0 1px #000)';
    this.arrow.innerHTML = '<svg viewBox="0 0 14 17" width="100%" height="100%" style="display:block"><path d="M7 0 14 17 7 13 0 17Z" fill="currentColor"/></svg>';
    this.name.style.cssText = 'font-weight:700;margin-right:0.6em';
    this.element.append(this.arrow, this.name, this.text);
  }

  /** The page is only touched when the line changes; the arrow turns with the view. */
  update({ current: line, by }: Said, camera: Camera): void {
    if (line && by) this.arrow.style.transform = `rotate(${bearingRad(camera, by.xM, by.zM).toFixed(2)}rad)`;
    if (line === this.shown) return;
    this.shown = line;
    const { style } = this.element;
    style.transition = line ? 'none' : `opacity ${dialogueConfig.fadeSec}s`;
    style.opacity = line ? '1' : '0';
    if (!line) return; // the words stay while they fade
    const { name, colour } = speakers[line.speaker];
    style.fontSize = `${dialogueConfig.textSizePx * this.sizeShare}px`;
    this.arrow.style.display = by ? 'inline-block' : 'none';
    this.arrow.style.color = this.name.style.color = colour;
    this.name.textContent = by ? `${roleNames[by.role]} ${by.name}` : name;
    this.text.style.color = line.colour ?? textColour;
    this.text.textContent = line.text;
  }
}

// What is being said, bottom centre (ui.md): PP and Rook on the lowest row; above it, smaller, an enemy's
// shout and under it a squadmate's answer (6.2b). Each row keeps its place, so nothing jumps. Above the overlays, for PP's line on the death screen.
export class Subtitles {
  private readonly shouts = new Row(shoutSizeShare);
  private readonly answers = new Row(shoutSizeShare);
  private readonly comms = new Row(1);

  constructor() {
    const box = document.createElement('div');
    box.style.cssText =
      'position:fixed;z-index:1;left:50%;bottom:16%;transform:translateX(-50%);width:max-content;max-width:min(60vw,46em);text-align:center;' +
      `font-family:system-ui,sans-serif;font-weight:500;line-height:1.35;text-shadow:${darkEdge};pointer-events:none;user-select:none`;
    box.append(this.shouts.element, this.answers.element, this.comms.element);
    document.body.appendChild(box);
  }

  /** Once per screen frame. */
  update(comms: Said, shouts: Said, answers: Said, camera: Camera): void {
    this.comms.update(comms, camera);
    this.shouts.update(shouts, camera);
    this.answers.update(answers, camera);
  }
}
