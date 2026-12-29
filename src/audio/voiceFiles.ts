import type { Role } from '../config/roles';
import { surnames } from '../data/contractors';
import { answerLines, contractorLines, dialogueLines, type DialogueLine, type DialogueTrigger } from '../data/dialogue';

// Which recording belongs to which line and to whose voice (6.4, decision 356). A clip is known by its path inside
// src/assets/voice/ without the ending: `pp_health_low_01`, or `contractor-1/name_kemp` in an actor's folder.

/** Every line there is, by its id. */
const linesById = new Map<string, DialogueLine>();
for (const script of [dialogueLines, contractorLines, answerLines] as Record<string, DialogueTrigger>[]) {
  for (const line of Object.values(script).flatMap((trigger) => trigger.lines)) {
    linesById.set(line.id, line);
    if (line.reply) linesById.set(line.reply.id, line.reply);
  }
}

const leaderFolder = 'leader';
const nameClip = (surname: string): string => `name_${surname.toLowerCase()}`;
const nameClips = new Set(surnames.map(nameClip));

/** The clip in the file at `path`, or null if its name or folder fits no line. */
export function clipOfFile(path: string): string | null {
  const match = /\/voice\/(?:(leader|contractor-\d+)\/)?([a-z0-9_]+)\.ogg$/.exec(path);
  if (!match) return null;
  const [, folder, name] = match;
  const speaker = linesById.get(name)?.speaker;
  if (folder) return speaker === 'contractor' || nameClips.has(name) ? `${folder}/${name}` : null;
  return speaker && speaker !== 'contractor' ? name : null;
}

/** The actors' folders that `clips` come from, in order of their number. */
export function foldersOf(clips: Iterable<string>): string[] {
  const folders = new Set([...clips].filter((clip) => clip.includes('/')).map((clip) => clip.split('/')[0]));
  return [...folders].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

/** Whose folder an enemy speaks from: the leader has his own; else his surname decides, so Kemp is always the same man. */
export function folderFor({ name, role }: { name: string; role: Role }, folders: readonly string[]): string | null {
  if (role === 'leader' && folders.includes(leaderFolder)) return leaderFolder;
  const actors = folders.filter((folder) => folder !== leaderFolder);
  return actors[rosterPlace(name) % actors.length] ?? null;
}

/** How much higher (above 1) or lower a surname speaks, up to `share`, so two men with one actor differ. */
export const pitchFor = (name: string, share: number): number => 1 + share * ((2 * rosterPlace(name)) / (surnames.length - 1) - 1);

const rosterPlace = (name: string): number => Math.max((surnames as readonly string[]).indexOf(name), 0);

/** The clips that make up `line`, in order: the surname first if the line begins with one. `folder`: an enemy's. */
export function clipsFor(line: DialogueLine, folder: string | null, about: { readonly name: string } | null): string[] {
  const at = (clip: string): string => (folder ? `${folder}/${clip}` : clip);
  // The line being said has the surname filled in already, so ask the script whether there was one.
  const named = about && linesById.get(line.id)?.text.startsWith('{name}');
  return named ? [at(nameClip(about.name)), at(line.id)] : [at(line.id)];
}
