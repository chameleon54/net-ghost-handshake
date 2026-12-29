import { clipOfFile, foldersOf } from './voiceFiles';

// Every recording dropped into src/assets/voice/ is found here and bundled with the game. With no files the list is empty.
const voiceUrls = import.meta.glob<string>('../assets/voice/**/*.ogg', { query: '?url', import: 'default', eager: true });
const loadsAtOnce = 6; // the rest wait their turn, so a thousand clips do not hold up the rest of the game's files

// The recorded voices (6.4). The files are fetched in the background and kept as they are, and a clip is decoded only when
// it is spoken: that takes about 5 ms, while all of them decoded at once would fill some 450 MB.
export class VoiceBank {
  /** The actors' folders there are. */
  readonly folders: readonly string[];
  private readonly urls = new Map<string, string>();
  private readonly files = new Map<string, ArrayBuffer>();

  constructor(private readonly context: BaseAudioContext) {
    for (const [path, url] of Object.entries(voiceUrls)) {
      const clip = clipOfFile(path);
      if (clip) this.urls.set(clip, url);
      else console.warn(`Voice file ignored (its name fits no line, see src/assets/voice/README.md): ${path}`);
    }
    this.folders = foldersOf(this.urls.keys());
  }

  /** Fetches the files. A clip that is not there (yet) is not spoken: `has` says so. */
  async load(): Promise<void> {
    const waiting = this.urls.entries();
    const fetchNext = async (): Promise<void> => {
      for (const [clip, url] of waiting) {
        try {
          const response = await fetch(url);
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          this.files.set(clip, await response.arrayBuffer());
        } catch (error) {
          console.warn(`Could not load the voice recording "${clip}".`, error);
        }
      }
    };
    await Promise.all(Array.from({ length: loadsAtOnce }, fetchNext));
  }

  has(clips: readonly string[]): boolean {
    return clips.every((clip) => this.files.has(clip));
  }

  /** The clips as one sound, one after another. Fails if one of them is broken; that one is not offered again. */
  async decode(clips: readonly string[]): Promise<AudioBuffer> {
    const parts = await Promise.all(clips.map((clip) => this.decodeOne(clip)));
    if (parts.length === 1) return parts[0];
    const whole = this.context.createBuffer(1, parts.reduce((sum, { length }) => sum + length, 0), this.context.sampleRate);
    let at = 0;
    for (const part of parts) {
      whole.copyToChannel(part.getChannelData(0), 0, at);
      at += part.length;
    }
    return whole;
  }

  private async decodeOne(clip: string): Promise<AudioBuffer> {
    try {
      return await this.context.decodeAudioData(this.files.get(clip)!.slice(0)); // a copy: decoding uses the data up
    } catch (error) {
      this.files.delete(clip);
      throw new Error(`the recording "${clip}" is broken`, { cause: error });
    }
  }
}
