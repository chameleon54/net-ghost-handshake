import { dialogueConfig } from '../config/dialogue';
import { speakers, type DialogueLine } from '../data/dialogue';

const textColour = '#ffffff';
// A dark edge all round the letters instead of a box (decision 349), so they can be read against pale walls and smoke.
const darkEdge = '0 0 2px #000, 0 0 2px #000, 0 0 4px #000, 0 1px 6px rgba(0,0,0,0.9)';

// The line being said, bottom centre (ui.md): the speaker's name in a colour of their own, then the line.
export class Subtitles {
  private readonly element = document.createElement('div');
  private readonly name = document.createElement('span');
  private readonly text = document.createElement('span');
  private shown: DialogueLine | null = null;

  constructor() {
    this.element.style.cssText =
      'position:fixed;left:50%;bottom:16%;transform:translateX(-50%);width:max-content;max-width:min(60vw,46em);text-align:center;' +
      `color:${textColour};font-family:system-ui,sans-serif;font-weight:500;line-height:1.35;text-shadow:${darkEdge};` +
      'pointer-events:none;user-select:none;opacity:0';
    this.name.style.cssText = 'font-weight:700;margin-right:0.6em';
    this.element.append(this.name, this.text);
    document.body.appendChild(this.element);
  }

  /** Once per screen frame. The page is only touched when the line changes. */
  update(line: DialogueLine | null): void {
    if (line === this.shown) return;
    this.shown = line;
    const { style } = this.element;
    style.transition = line ? 'none' : `opacity ${dialogueConfig.fadeSec}s`;
    style.opacity = line ? '1' : '0';
    if (!line) return; // the words stay while they fade
    style.fontSize = `${dialogueConfig.textSizePx}px`;
    this.name.textContent = speakers[line.speaker].name;
    this.name.style.color = speakers[line.speaker].colour;
    this.text.textContent = line.text;
  }
}
