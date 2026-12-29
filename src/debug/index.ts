import * as THREE from 'three';
import GUI from 'lil-gui';
import { editorLookButton, inputConfig, inputConfigDefaults } from '../config/input';
import { playerConfig, playerConfigDefaults } from '../config/player';
import { casingConfig, casingConfigDefaults } from '../config/casing';
import { dummyConfig, dummyConfigDefaults } from '../config/dummy';
import { knifeConfig, knifeConfigDefaults } from '../config/knife';
import { pistolConfig, pistolConfigDefaults } from '../config/pistol';
import { rifleConfig, rifleConfigDefaults } from '../config/rifle';
import { standInConfig, standInConfigDefaults } from '../config/standInEnemy';
import type { StandInEnemy } from '../enemies/standInEnemy';
import type { Navigation } from '../level/navigation';
import { NavOverlay } from './navOverlay';
import { CoverOverlay } from './coverOverlay';
import type { CoverPoints } from '../level/cover';
import { coverConfig, coverConfigDefaults } from '../config/cover';
import { exposureConfig, exposureConfigDefaults } from '../config/exposure';
import type { Exposure } from '../player/exposure';
import { squadConfig, squadConfigDefaults } from '../config/squad';
import { roleConfig, roleConfigDefaults, roles } from '../config/roles';
import { aggressionConfig, aggressionConfigDefaults, aggressionSetting, tiers } from '../config/aggression';
import { enemyGunConfig, enemyGunConfigDefaults, enemyGuns } from '../config/enemyGuns';
import { enemyGrenadeConfig, enemyGrenadeConfigDefaults } from '../config/enemyGrenades';
import { pickupConfig, pickupConfigDefaults } from '../config/pickups';
import { enemySoundConfig, enemySoundConfigDefaults } from '../config/enemySounds';
import type { SquadCoordinator } from '../squad/squadCoordinator';
import { EnemyLabels } from './enemyLabels';
import { EnemySpeech } from './speech';
import { EditMode } from './editMode';
import type { LevelData } from '../level/levelData';
import { ReadoutBox } from './readoutBox';
import { formatPerf, PerfMeter } from './perf';
import { debugLogStartHeader, debugLogUrl, EventLog } from './eventLog';
import { LogWatch } from './logWatch';
import type { EventBus } from '../core/events';
import type { WeaponEvents } from '../weapons/events';
import type { LevelCollision } from '../level/collision';
import type { Input } from '../core/input';
import type { Player } from '../player/player';
import type { SoundTap } from '../audio/soundTap';
import { CaptionList, CaptionView, formatCaption } from './captions';
import type { PlayerHealth } from '../player/playerHealth';
import type { HealItems } from '../player/healItems';
import { difficultySetting } from '../config/difficulty';
import { smokeSetting } from '../config/smoke';
import { healthConfig, healthConfigDefaults } from '../config/health';
import { dialogueConfig, dialogueConfigDefaults } from '../config/dialogue';
import { healthFx, healthFxDefaults } from '../config/healthFx';
import { dialogueLines, type TriggerName } from '../data/dialogue';
import type { Dialogue } from '../dialogue/dialogue';
import type { Viewmodel } from '../weapons/viewmodel/viewmodel';
import type { WeaponSet } from '../weapons/weaponSet';
import type { AudioSystem } from '../audio/audioSystem';
import { grenadeConfig, grenadeConfigDefaults } from '../config/grenade';
import { noiseConfig, noiseConfigDefaults } from '../config/noise';
import type { GrenadeThrower } from '../weapons/grenade/thrower';
import { soundNames } from '../audio/recipes';
import { audioConfig, audioConfigDefaults } from '../config/audio';
import { viewmodelConfig, viewmodelConfigDefaults } from '../config/viewmodel';
import { weaponFeel, weaponFeelConfig, weaponFeelConfigDefaults } from '../config/weaponFeel';
import { FreeCamera } from './freeCamera';
import { movementConfig, movementConfigDefaults } from '../config/movement';
import { dialogueFolder, movementFolder, healthFxFolders, healthFolder, audioFolder, casingFolder, grenadeFolder, noiseFolder, changedValues, dummyFolder, viewmodelFolders, weaponFeelFolders, inputFolder, knifeFolder, pistolFolders, playerFolders, resetToDefaults, rifleFolders, standInFolder, coverFolder, exposureFolder, squadFolder, roleSliders, tierSliders, enemyGunSliders, enemyGrenadeFolder, pickupFolder, enemySoundFolder, toCodeSnippet } from './tuning';

// Developer tools: the tuning panel and the free camera. Loaded only by the dev server (see src/main.ts),
// so none of this, including lil-gui, is in the game players get.

export interface DebugTools {
  /** True while the free camera has taken over the view. */
  readonly freeCameraActive: boolean;
  /** Call once per screen frame before drawing. Returns true if the free camera placed the camera this frame. */
  beforeRender(camera: THREE.PerspectiveCamera): boolean;
  /** The performance readout (4.13b): the game hands it the AI's and the drawing's time. */
  readonly perf: PerfMeter;
}

interface Parts {
  scene: THREE.Scene;
  input: Input;
  player: Player;
  viewmodel: Viewmodel;
  weapons: WeaponSet;
  audio: AudioSystem;
  thrower: GrenadeThrower;
  health: PlayerHealth;
  heals: HealItems;
  /** Every sound the game plays goes through it, so the captions can list them. */
  soundTap: SoundTap;
  /** Every stand-in (A to D), and the ones in the room now (a list the game changes in place). */
  standIns: readonly StandInEnemy[];
  activeStandIns: readonly StandInEnemy[];
  squad: SquadCoordinator;
  /** Puts the squad back at its spawns, with the count from the Squad folder. */
  respawnSquad: () => void;
  /** Why the last flank attempt found nothing, or null (4.7 follow-up). */
  flankFailure: () => string | null;
  navigation: Navigation;
  coverPoints: CoverPoints;
  /** The game camera: Rook's eyes, for the cover overlay's colours. */
  camera: THREE.PerspectiveCamera;
  /** Rook's hidden exposure meter (4.5), and the hit chance it gives an enemy round right now. */
  exposure: Exposure;
  hitChance: () => number;
  /** For the performance readout (4.13b): draw calls and triangles, and the rays to count. */
  renderer: THREE.WebGLRenderer;
  collision: LevelCollision;
  /** The game's event bus, for the debug log (decision 260). */
  events: EventBus<WeaponEvents>;
  /** The level as loaded from its data file, and the meshes drawn for its boxes, for the level editor (5.2). */
  level: LevelData;
  levelBoxMeshes: readonly THREE.Mesh[];
  /** Tells the game the editor is on or off: while on, it runs with a free cursor (5.2d). */
  setEditing: (on: boolean) => void;
  dialogue: Dialogue<TriggerName>;
}

const maxFrameSec = 0.1; // a long pause must not fling the free camera across the room
const hiddenGapMs = 1000; // a gap this long is the tab being hidden, not a slow frame
const logFlushEverySec = 1;
const markKey = 'F8';
const readoutIntervalSec = 0.1;
const markerColour = 0x33ff66;
const eyeDotColour = 0xff4444;
const eyeDotRadiusM = 0.05;
const capsuleSegments = 12;
const freeCameraKey = 'Backquote';
const editModeKey = 'F2';

export function installDebugTools({ scene, input, player, viewmodel, weapons, audio, thrower, health, heals, soundTap, standIns, activeStandIns, squad, respawnSquad, flankFailure, navigation, coverPoints, camera, exposure, hitChance, renderer, collision, events, level, levelBoxMeshes, setEditing, dialogue }: Parts): DebugTools {
  const freeCamera = new FreeCamera();
  // The performance readout (4.13b): rays and route searches are counted by wrapping the shared collision and navigation.
  const perf = new PerfMeter();
  const perfState = { on: false };
  const rayDistance = collision.rayDistance.bind(collision);
  collision.rayDistance = (...args: Parameters<typeof rayDistance>) => {
    perf.countRay();
    return rayDistance(...args);
  };
  const raycast = collision.raycast.bind(collision);
  collision.raycast = (...args: Parameters<typeof raycast>) => {
    perf.countRay();
    return raycast(...args);
  };
  const findPath = navigation.findPath.bind(navigation);
  navigation.findPath = (...args: Parameters<typeof findPath>) => {
    perf.countRoute();
    return findPath(...args);
  };
  renderer.info.autoReset = false; // the frame draws twice (world, then gun): count both, reset once per frame
  // The debug log (decision 260): lines go to the dev server once a second, which writes debug-log.txt (vite.config.ts).
  const log = new EventLog();
  const logWatch = new LogWatch({ log, events, standIns, activeStandIns, squad, flankFailure });
  let logFlushSec = 0;
  let logSendFailed = false;
  const sendLog = (text: string, fresh: boolean) => {
    fetch(debugLogUrl, { method: 'POST', body: text, headers: fresh ? { [debugLogStartHeader]: '1' } : {} }).catch((error) => {
      if (!logSendFailed) console.warn('The debug log could not reach the dev server; debug-log.txt is not being written.', error);
      logSendFailed = true;
    });
  };
  let lastFrameMs = performance.now();
  let readoutTimerSec = 0;

  // ---- The capsule marker: shows where the player is and how tall, while the free camera is on.
  const marker = new THREE.Group();
  const eyeDot = new THREE.Mesh(new THREE.SphereGeometry(eyeDotRadiusM), new THREE.MeshBasicMaterial({ color: eyeDotColour }));
  marker.add(eyeDot);
  marker.visible = false;
  scene.add(marker);
  let capsule: THREE.Mesh | null = null;
  let capsuleBuiltFor = { heightM: -1, radiusM: -1 };

  function updateMarker(): void {
    const heightM = player.capsuleHeightM;
    const radiusM = playerConfig.capsuleRadiusM;
    if (!capsule || capsuleBuiltFor.heightM !== heightM || capsuleBuiltFor.radiusM !== radiusM) {
      if (capsule) {
        marker.remove(capsule);
        capsule.geometry.dispose();
      }
      // CapsuleGeometry takes the straight middle part; the two rounded ends add one radius each.
      const geometry = new THREE.CapsuleGeometry(radiusM, Math.max(heightM - 2 * radiusM, 0), capsuleSegments, capsuleSegments * 2);
      capsule = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: markerColour, wireframe: true }));
      marker.add(capsule);
      capsuleBuiltFor = { heightM, radiusM };
    }
    // The feet position is the player's position; the capsule is centred half its height above it.
    capsule.position.set(player.position.x, player.position.y + heightM / 2, player.position.z);
    eyeDot.position.set(player.position.x, player.position.y + player.eyeHeightNowM, player.position.z);
  }

  // ---- The tuning panel.
  const gui = new GUI({ title: 'Tuning (dev only, Esc to use)', width: 320 });
  gui.close();

  // The readouts: shown on the screen, top left (readoutBox.ts), so long lines are not cut off.
  const readouts = { health: '', position: '', speed: '', state: '', weapon: '', squad: '', flank: '', play: '', heard: '', hunt: '', grenade: '', exposure: '', freeCamera: 'off (press ` to toggle)', status: '' };
  let enemyLines: string[] = [];
  const readoutBox = new ReadoutBox();
  gui.add(readoutBox, 'shown').name('Show readouts (top left)');
  gui.add(perfState, 'on').name('Show performance (4.13b)');
  gui.add(weaponFeel, 'firing', ['new', 'before']).name('Firing feel (decision 345)');
  gui.add(weaponFeel, 'movement', ['new', 'before']).name('Movement feel (decision 346)');
  gui.add(smokeSetting, 'look', ['medium', 'high']).name('Smoke look (5.9)'); // until the settings screen, 7.3
  gui.add({ mark: () => log.mark() }, 'mark').name(`Debug log: add a mark (${markKey})`);
  gui.add(log, 'printToConsole').name('Debug log: also print in the console (F12)');
  // The level editor (5.2; its own panel bottom left since 5.2b): F2, with the free camera; Save writes the level file and
  // the page reloads with it.
  const editMode = new EditMode({ scene, camera, level, boxMeshes: levelBoxMeshes, setFreeCamera: (on) => setFreeCamera(camera, on), setEditing });
  gui.add({ toggle: () => editMode.toggle(!editMode.active) }, 'toggle').name(`Level editor on or off (${editModeKey})`);

  const actions = {
    resetAll: () => {
      resetToDefaults(playerConfig, playerConfigDefaults);
      resetToDefaults(inputConfig, inputConfigDefaults);
      resetToDefaults(rifleConfig, rifleConfigDefaults);
      resetToDefaults(dummyConfig, dummyConfigDefaults);
      resetToDefaults(pistolConfig, pistolConfigDefaults);
      resetToDefaults(knifeConfig, knifeConfigDefaults);
      resetToDefaults(viewmodelConfig, viewmodelConfigDefaults);
      resetToDefaults(weaponFeelConfig, weaponFeelConfigDefaults);
      resetToDefaults(casingConfig, casingConfigDefaults);
      resetToDefaults(audioConfig, audioConfigDefaults);
      resetToDefaults(grenadeConfig, grenadeConfigDefaults);
      resetToDefaults(noiseConfig, noiseConfigDefaults);
      resetToDefaults(healthConfig, healthConfigDefaults);
      resetToDefaults(healthFx, healthFxDefaults);
      resetToDefaults(dialogueConfig, dialogueConfigDefaults);
      resetToDefaults(movementConfig, movementConfigDefaults);
      resetToDefaults(standInConfig, standInConfigDefaults);
      resetToDefaults(coverConfig, coverConfigDefaults);
      resetToDefaults(exposureConfig, exposureConfigDefaults);
      resetToDefaults(squadConfig, squadConfigDefaults);
      for (const role of roles) resetToDefaults(roleConfig[role], roleConfigDefaults[role]);
      for (const tier of tiers) resetToDefaults(aggressionConfig[tier], aggressionConfigDefaults[tier]);
      for (const gun of enemyGuns) resetToDefaults(enemyGunConfig[gun], enemyGunConfigDefaults[gun]);
      resetToDefaults(enemyGrenadeConfig, enemyGrenadeConfigDefaults);
      resetToDefaults(pickupConfig, pickupConfigDefaults);
      resetToDefaults(enemySoundConfig, enemySoundConfigDefaults);
      gui.controllersRecursive().forEach((controller) => controller.updateDisplay());
      readouts.status = 'All values reset';
    },
    copyAsCode: () => {
      const snippet = toCodeSnippet(
        changedValues(playerConfig, playerConfigDefaults),
        changedValues(inputConfig, inputConfigDefaults),
        changedValues(rifleConfig, rifleConfigDefaults),
        changedValues(dummyConfig, dummyConfigDefaults),
        {
          'src/config/pistol.ts': changedValues(pistolConfig, pistolConfigDefaults),
          'src/config/knife.ts': changedValues(knifeConfig, knifeConfigDefaults),
          'src/config/viewmodel.ts': changedValues(viewmodelConfig, viewmodelConfigDefaults),
          'src/config/weaponFeel.ts': changedValues(weaponFeelConfig, weaponFeelConfigDefaults),
          'src/config/casing.ts': changedValues(casingConfig, casingConfigDefaults),
          'src/config/audio.ts': changedValues(audioConfig, audioConfigDefaults),
          'src/config/grenade.ts': changedValues(grenadeConfig, grenadeConfigDefaults),
          'src/config/noise.ts': changedValues(noiseConfig, noiseConfigDefaults),
          'src/config/health.ts': changedValues(healthConfig, healthConfigDefaults),
          'src/config/healthFx.ts': changedValues(healthFx, healthFxDefaults),
          'src/config/dialogue.ts': changedValues(dialogueConfig, dialogueConfigDefaults),
          'src/config/movement.ts': changedValues(movementConfig, movementConfigDefaults),
          'src/config/standInEnemy.ts': changedValues(standInConfig, standInConfigDefaults),
          'src/config/cover.ts': changedValues(coverConfig, coverConfigDefaults),
          'src/config/exposure.ts': changedValues(exposureConfig, exposureConfigDefaults),
          'src/config/squad.ts': changedValues(squadConfig, squadConfigDefaults),
          ...Object.fromEntries(roles.map((role) => [`src/config/roles.ts, ${role}`, changedValues(roleConfig[role], roleConfigDefaults[role])])),
          ...Object.fromEntries(tiers.map((tier) => [`src/config/aggression.ts, ${tier}`, changedValues(aggressionConfig[tier], aggressionConfigDefaults[tier])])),
          ...Object.fromEntries(enemyGuns.map((gun) => [`src/config/enemyGuns.ts, ${gun}`, changedValues(enemyGunConfig[gun], enemyGunConfigDefaults[gun])])),
          'src/config/enemyGrenades.ts': changedValues(enemyGrenadeConfig, enemyGrenadeConfigDefaults),
          'src/config/pickups.ts': changedValues(pickupConfig, pickupConfigDefaults),
          'src/config/enemySounds.ts': changedValues(enemySoundConfig, enemySoundConfigDefaults),
        },
      );
      navigator.clipboard.writeText(snippet).then(
        () => (readouts.status = 'Copied to the clipboard'),
        () => {
          readouts.status = 'Copy failed; the code is in the console';
          console.log(snippet);
        },
      );
    },
  };
  gui.add(actions, 'resetAll').name('Reset all values');
  gui.add(actions, 'copyAsCode').name('Copy changed values as code');

  for (const folder of playerFolders) {
    const f = gui.addFolder(folder.title);
    f.close();
    for (const s of folder.sliders) f.add(playerConfig, s.key, s.min, s.max, s.step).name(s.label);
  }
  const mouse = gui.addFolder(inputFolder.title);
  mouse.close();
  for (const s of inputFolder.sliders) mouse.add(inputConfig, s.key, s.min, s.max, s.step).name(s.label);

  for (const folder of rifleFolders) {
    const f = gui.addFolder(folder.title);
    f.close();
    for (const s of folder.sliders) f.add(rifleConfig, s.key, s.min, s.max, s.step).name(s.label);
  }

  for (const folder of pistolFolders) {
    const f = gui.addFolder(folder.title);
    f.close();
    for (const s of folder.sliders) f.add(pistolConfig, s.key, s.min, s.max, s.step).name(s.label);
  }
  const knifePanel = gui.addFolder(knifeFolder.title);
  knifePanel.close();
  for (const s of knifeFolder.sliders) knifePanel.add(knifeConfig, s.key, s.min, s.max, s.step).name(s.label);

  // Weapon animation: play each one on demand, slow it down to judge it, and tune its numbers.
  const animationFolder = gui.addFolder('Weapon animation');
  animationFolder.close();
  const previewSec = { check: 1.0 };
  animationFolder.add(viewmodelConfig, 'slowMotionScale', 0.05, 1, 0.05).name('Slow motion (kicks and previews)');
  const heldGun = () => (weapons.current === 'pistol' ? pistolConfig : rifleConfig); // a draw or reload preview takes the gun's real time
  animationFolder.add(previewSec, 'check', 0.3, 3, 0.05).name('Preview check time (s)');
  animationFolder.add({ play: () => viewmodel.preview('draw', heldGun().drawTimeSec) }, 'play').name('Play: draw');
  animationFolder.add({ play: () => viewmodel.preview('fire', 0) }, 'play').name('Play: fire');
  animationFolder.add({ play: () => viewmodel.preview('reload', heldGun().reloadTimeSec) }, 'play').name('Play: reload');
  animationFolder.add({ play: () => viewmodel.preview('emptyReload', heldGun().reloadTimeSec + heldGun().emptyReloadRackSec) }, 'play').name('Play: empty reload (with rack)');
  animationFolder.add({ play: () => viewmodel.preview('check', previewSec.check) }, 'play').name('Play: check magazine');
  animationFolder.add({ play: () => viewmodel.preview('inspect', 0) }, 'play').name('Play: inspect');
  const casingPanel = animationFolder.addFolder(casingFolder.title);
  casingPanel.close();
  for (const s of casingFolder.sliders) casingPanel.add(casingConfig, s.key, s.min, s.max, s.step).name(s.label);
  for (const folder of weaponFeelFolders) {
    const f = animationFolder.addFolder(folder.title);
    f.close();
    for (const s of folder.sliders) f.add(weaponFeelConfig, s.key, s.min, s.max, s.step).name(s.label);
  }
  for (const folder of viewmodelFolders) {
    const f = animationFolder.addFolder(folder.title);
    f.close();
    for (const s of folder.sliders) f.add(viewmodelConfig, s.key, s.min, s.max, s.step).name(s.label);
  }

  const dummyPanel = gui.addFolder(dummyFolder.title);
  dummyPanel.close();
  for (const s of dummyFolder.sliders) dummyPanel.add(dummyConfig, s.key, s.min, s.max, s.step).name(s.label);

  // The stand-in enemy (4.1): its starting values, and two testing aids.
  const standInPanel = gui.addFolder(standInFolder.title);
  standInPanel.close();
  const freeze = { frozen: false };
  standInPanel.add(freeze, 'frozen').name('Freeze all (stand still, hold fire)').onChange((on: boolean) => {
    for (const standIn of standIns) standIn.frozen = on;
  });
  const respawn = () => {
    respawnSquad();
    logWatch.reset();
  };
  standInPanel.add({ respawn }, 'respawn').name('Respawn all (idle, at their spots)');
  const navOverlay = new NavOverlay(scene, navigation, activeStandIns);
  standInPanel.add(navOverlay, 'meshShown').name('Show navigation mesh');
  standInPanel.add(navOverlay, 'pathShown').name('Show stand-in routes');
  const coverOverlay = new CoverOverlay(scene, coverPoints, activeStandIns, camera.position);
  standInPanel.add(coverOverlay, 'shown').name('Show cover points');
  const labels = new EnemyLabels(scene, activeStandIns, (standIn) => squad.holdsSlot(standIn));
  standInPanel.add(labels, 'shown').name('Show labels (orange: firing, blue: moving, purple: pinning, green: hunting)');
  // Callouts above heads (4.17): every callout, also those Rook does not get to hear, over the enemy who says it.
  const speech = new EnemySpeech(scene, activeStandIns);
  events.on('enemy:callout', ({ kind, speaker, about }) => speech.say(speaker, kind, about ?? null));
  standInPanel.add(speech, 'shown').name('Show callouts above heads');
  const squadPanel = standInPanel.addFolder(squadFolder.title);
  // The aggression tier (4.11): the game starts on Assertive; switch between the four here, even mid-fight.
  squadPanel
    .add(aggressionSetting, 'current', { '1 Cautious': 'cautious', '2 Assertive': 'assertive', '3 Aggressive': 'aggressive', '4 Relentless': 'relentless' })
    .name('Aggression tier');
  squadPanel.add({ flank: () => squad.forceFlank() }, 'flank').name('Flank now (if a spot qualifies)');
  squadPanel.add({ play: () => squad.forcePlay() }, 'play').name('Suppress and advance now (while you hide)');
  squadPanel.add({ hunt: () => squad.forceHunt() }, 'hunt').name('Hunt now (once they have lost you)');
  squadPanel.add({ grenade: () => squad.forceGrenade() }, 'grenade').name('Grenade now (if one can throw)');
  for (const s of squadFolder.sliders) squadPanel.add(squadConfig, s.key, s.min, s.max, s.step).name(s.label);
  const tiersPanel = standInPanel.addFolder('Aggression tiers (4.11)');
  tiersPanel.close();
  for (const tier of tiers) {
    const tierPanel = tiersPanel.addFolder(tier);
    tierPanel.close();
    for (const s of tierSliders) tierPanel.add(aggressionConfig[tier], s.key, s.min, s.max, s.step).name(s.label);
  }
  const rolesPanel = standInPanel.addFolder('Roles (4.8)');
  rolesPanel.close();
  for (const role of roles) {
    const rolePanel = rolesPanel.addFolder(role);
    rolePanel.close();
    for (const s of roleSliders) rolePanel.add(roleConfig[role], s.key, s.min, s.max, s.step).name(s.label);
  }
  // Enemy guns (4.12): the damage per gun (flankers carry the pistol, troopers and the leader the rifle, the heavy the lmg).
  const gunsPanel = standInPanel.addFolder('Enemy guns (4.12)');
  gunsPanel.close();
  for (const gun of enemyGuns) {
    const gunPanel = gunsPanel.addFolder(gun);
    gunPanel.close();
    for (const s of enemyGunSliders) gunPanel.add(enemyGunConfig[gun], s.key, s.min, s.max, s.step).name(s.label);
  }
  const enemyGrenadePanel = standInPanel.addFolder(enemyGrenadeFolder.title);
  enemyGrenadePanel.close();
  for (const s of enemyGrenadeFolder.sliders) enemyGrenadePanel.add(enemyGrenadeConfig, s.key, s.min, s.max, s.step).name(s.label);
  const pickupPanel = standInPanel.addFolder(pickupFolder.title);
  pickupPanel.close();
  for (const s of pickupFolder.sliders) pickupPanel.add(pickupConfig, s.key, s.min, s.max, s.step).name(s.label);
  const enemySoundPanel = standInPanel.addFolder(enemySoundFolder.title);
  enemySoundPanel.close();
  for (const s of enemySoundFolder.sliders) enemySoundPanel.add(enemySoundConfig, s.key, s.min, s.max, s.step).name(s.label);
  for (const s of standInFolder.sliders) standInPanel.add(standInConfig, s.key, s.min, s.max, s.step).name(s.label);
  const coverPanel = standInPanel.addFolder(coverFolder.title);
  coverPanel.close();
  for (const s of coverFolder.sliders) coverPanel.add(coverConfig, s.key, s.min, s.max, s.step).name(s.label);
  const exposurePanel = standInPanel.addFolder(exposureFolder.title);
  exposurePanel.close();
  for (const s of exposureFolder.sliders) exposurePanel.add(exposureConfig, s.key, s.min, s.max, s.step).name(s.label);

  const grenadePanel = gui.addFolder(grenadeFolder.title);
  grenadePanel.close();
  for (const s of grenadeFolder.sliders) grenadePanel.add(grenadeConfig, s.key, s.min, s.max, s.step).name(s.label);

  const healthPanel = gui.addFolder(healthFolder.title);
  healthPanel.close();
  for (const s of healthFolder.sliders) healthPanel.add(healthConfig, s.key, s.min, s.max, s.step).name(s.label);

  const fxPanel = gui.addFolder('Health on screen and HUD');
  fxPanel.close();
  for (const folder of healthFxFolders) {
    const f = fxPanel.addFolder(folder.title);
    f.close();
    for (const s of folder.sliders) f.add(healthFx, s.key, s.min, s.max, s.step).name(s.label);
  }

  // Dialogue: a button per trigger, until real events pull them (6.2, 6.3). Pressed while paused, a line comes on resuming.
  const dialoguePanel = gui.addFolder(dialogueFolder.title);
  dialoguePanel.close();
  const triggerNames = Object.keys(dialogueLines) as TriggerName[];
  const say = (names: readonly TriggerName[]) => ({
    say: () => {
      dialogue.clear(); // or a second press would do nothing until its pause is over
      names.forEach((name) => dialogue.trigger(name));
    },
  });
  for (const name of triggerNames) dialoguePanel.add(say([name]), 'say').name(`Say: ${name} (importance ${dialogueLines[name].priority})`);
  dialoguePanel.add(say([...triggerNames].reverse()), 'say').name('Say all at once (the least important first)');
  for (const s of dialogueFolder.sliders) dialoguePanel.add(dialogueConfig, s.key, s.min, s.max, s.step).name(s.label);

  const movementPanel = gui.addFolder(movementFolder.title);
  movementPanel.close();
  for (const s of movementFolder.sliders) movementPanel.add(movementConfig, s.key, s.min, s.max, s.step).name(s.label);
  // Sound captions: a line on screen for every sound the game plays (or would play), so placeholders can be checked by eye.
  const captionList = new CaptionList();
  const captionView = new CaptionView();
  const captionState = { on: false };
  movementPanel
    .add(captionState, 'on')
    .name('Show sound captions (all sounds)')
    .onChange((on: boolean) => {
      soundTap.onPlay = on ? (name, options, audible) => captionList.add(formatCaption(name, options, audible)) : null;
      if (!on) captionList.clear();
      captionView.show(captionList);
    });

  const noisePanel = gui.addFolder(noiseFolder.title);
  noisePanel.close();
  for (const s of noiseFolder.sliders) noisePanel.add(noiseConfig, s.key, s.min, s.max, s.step).name(s.label);

  // Sound: volumes, and a button for every sound so each can be heard on its own (works while paused).
  const audioPanel = gui.addFolder('Audio');
  audioPanel.close();
  for (const s of audioFolder.sliders) audioPanel.add(audioConfig, s.key, s.min, s.max, s.step).name(s.label);
  const soundButtons = audioPanel.addFolder('Play a sound');
  soundButtons.close();
  for (const name of soundNames) soundButtons.add({ play: () => audio.preview(name) }, 'play').name(name);

  // Testing aids that change the rules on purpose. Dev server only.
  const cheats = { infiniteAmmo: false };
  const cheatFolder = gui.addFolder('Testing aids');
  cheatFolder.add({ give: () => thrower.give(grenadeConfig.carryLimit) }, 'give').name('Give grenades (to the limit)');
  const hurtAmountHealth = 25;
  cheatFolder.add({ hurt: () => health.damage(hurtAmountHealth, 'debug') }, 'hurt').name('Hurt 25');
  cheatFolder.add({ kill: () => health.damage(Infinity, 'debug') }, 'kill').name('Kill');
  cheatFolder.add({ heal: () => health.reset() }, 'heal').name('Heal full (not when dead)');
  cheatFolder.add({ give: () => heals.give(healthConfig.healCarryLimit) }, 'give').name('Give heals (to the limit)');
  cheatFolder.add(difficultySetting, 'current', ['easy', 'normal', 'hard']).name('Difficulty (regeneration speed)');
  const healthSlider = { value: 100 };
  cheatFolder.add(healthSlider, 'value', 1, 100, 1).name('Set health (to see the screen effects)').onChange((value: number) => health.debugSet(value));
  cheatFolder.add(health, 'invulnerable').name('Invulnerable');
  cheatFolder.add(cheats, 'infiniteAmmo').name('Infinite ammo').onChange((on: boolean) => weapons.setInfiniteAmmo(on));

  const cameraFolder = gui.addFolder('Free camera');
  cameraFolder.close();
  cameraFolder.add(freeCamera, 'speedMps', 1, 30, 0.5).name('Speed (m/s)');
  cameraFolder.add(freeCamera, 'fastMultiplier', 1, 10, 0.5).name('Shift multiplier');

  function setFreeCamera(camera: THREE.PerspectiveCamera, on: boolean): void {
    if (on) freeCamera.enter(camera);
    else {
      freeCamera.exit();
      input.consumePress('KeyC'); // it flew the camera down: Rook must not crouch now
    }
    marker.visible = on;
    readouts.freeCamera = on ? 'ON (W A S D, Space up, C down, Shift fast)' : 'off (press ` to toggle)';
  }

  function updateReadouts(dtSec: number): void {
    readoutTimerSec += dtSec;
    if (readoutTimerSec < readoutIntervalSec) return;
    readoutTimerSec = 0;
    readouts.health = health.dead ? 'DEAD' : `${health.current.toFixed(0)}${health.invulnerable ? ' (invulnerable)' : ''}${health.regenerating ? ', regenerating' : ''}`;
    const p = player.position;
    readouts.position = `${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}`;
    readouts.speed = `${player.speedMps.toFixed(2)} m/s`;
    const flags = [player.stance.stance, player.grounded ? 'grounded' : 'in the air'];
    if (player.mantle.active) flags.push('climbing');
    if (player.isSprinting) flags.push('sprinting');
    if (player.slowed) flags.push('slowed by a fall');
    readouts.state = flags.join(', ');
    const gun = weapons.gun;
    const letter = (i: number) => 'ABCDEFGH'[i] ?? '?';
    enemyLines = activeStandIns.map(
      (s, i) =>
        `${letter(i)} ${s.role.padEnd(8)}${s.gun.padEnd(7)}${s.grenades > 0 ? 'G ' : '  '}${s.state}${s.isThrowing ? ', THROWING' : ''}${s.flinching ? ', FLINCHING' : ''}${s.crouched ? ', crouched' : ''}${s.wounded ? ', wounded' : ''}${s.frozen ? ', frozen' : ''}${s.reloading ? ', RELOADING' : ''}${s.holdingPush ? ', HOLDING PUSH (no cover)' : ''}, mag ${s.rounds}/${s.magazineRounds}` +
        `, health ${s.health.current.toFixed(0)}${squad.holdsSlot(s) ? ', FIRING SLOT' : ''}`,
    );
    const firing = activeStandIns.flatMap((s, i) => (squad.holdsSlot(s) ? [letter(i)] : []));
    const flankLetters = activeStandIns.flatMap((s, i) => (squad.flankers.includes(s) ? [letter(i)] : []));
    readouts.squad =
      `tier ${aggressionSetting.current}, slots ${squad.slotsHeld}/${squadConfig.firingSlots}${firing.length > 0 ? ` (${firing.join(', ')})` : ''}` +
      `${squad.disorganised ? ', DISORGANISED (leader down)' : ''}`;
    // Why a flank is or is not under way, in the order the rules are checked.
    const held = `held your spot ${squad.heldSec.toFixed(1)} of ${squad.tier.holdBeforeFlankSec} s`;
    readouts.flank =
      flankLetters.length > 1 ? `${flankLetters.join(' and ')} flanking: PINCER`
      : flankLetters.length > 0 ? `${flankLetters[0]} flanking`
      : squad.disorganised ? 'none while the squad is disorganised'
      : squad.heldSec < squad.tier.holdBeforeFlankSec ? `none yet: ${held}`
      : flankFailure() !== null ? `${flankFailure()}, tries again in ${squad.flankWaitSec.toFixed(1)} s`
      : `next one in ${squad.flankWaitSec.toFixed(1)} s`;
    readouts.exposure = `${exposure.value.toFixed(2)}, hit chance ${(hitChance() * 100).toFixed(0)}% per round${exposure.pinned ? ', a side of your cover is PINNED' : ''}`;
    // Suppress and advance (4.9): who pins, who moves up, or why none is on.
    const suppressorIndex = activeStandIns.findIndex((s) => s === squad.suppressor);
    const movingLetters = activeStandIns.flatMap((s, i) => (squad.advancers.includes(s) || squad.repositioner === s ? [letter(i)] : []));
    const pinning = suppressorIndex >= 0 ? `${letter(suppressorIndex)} pins your cover` : '';
    const moving = movingLetters.length > 0 ? `${movingLetters.join(', ')} move${movingLetters.length > 1 ? '' : 's'} up` : '';
    // Hearing his gun (4.10): what the squad heard, and when it pushes.
    const heardNames = { dry: 'your gun run dry', reload: 'you reload', jam: 'your gun jam' } as const;
    const heard = squad.heardKind;
    readouts.heard = !heard ? 'nothing'
      : squad.pushIgnored ? `${heardNames[heard]}: ignored (this tier reacts ${(squad.tier.hearChance * 100).toFixed(0)}% of the time)`
      : squad.pushedAlready ? `${heardNames[heard]}: pushed`
      : `${heardNames[heard]}: push in ${squad.pushInSec.toFixed(1)} s`;
    readouts.play =
      pinning || moving ? [pinning, moving].filter(Boolean).join(', ')
      : squad.disorganised ? 'none while the squad is disorganised'
      : !squad.suppressionAllowed ? 'none at this tier (no suppressing fire)'
      : squad.playFailure ? `${squad.playFailure}, tries again in ${squad.playWaitSec.toFixed(1)} s`
      : `next chance in ${squad.playWaitSec.toFixed(1)} s (only while you hide)`;
    // The hunt (decision 235): who leads, follows and watches, or how long until one starts, or how the last one ended.
    const huntLetter = (member: object | null) => {
      const i = activeStandIns.findIndex((s) => s === member);
      return i >= 0 ? letter(i) : null;
    };
    const huntFollowing = squad.huntFollowers.map(huntLetter).filter(Boolean);
    const huntWatching = huntLetter(squad.huntWatcher);
    const looking = squad.huntLookingSec;
    readouts.hunt = squad.hunting
      ? [
          `${huntLetter(squad.huntLeader) ?? '?'} ${looking === null ? 'leading' : `looking (${looking.toFixed(1)} s left)`}`,
          huntFollowing.length > 0 ? `${huntFollowing.join(', ')} following` : '',
          huntWatching ? `${huntWatching} watching` : '',
        ].filter(Boolean).join(', ')
      : squad.searching ? 'over, nothing found: holding carefully until they see or hear you'
      : squad.tier.hunt <= 0 ? 'never at this tier'
      : squad.staleForSec <= 0 ? (squad.huntResult === 'found' ? 'found you: they fight' : 'none (they know where you are, or are not awake)')
      : squad.huntFailure ? `${squad.huntFailure}, tries again soon`
      : squad.disorganised ? 'none while the squad is disorganised'
      : `knowledge old ${squad.staleForSec.toFixed(1)} s, starts at ${squad.tier.huntAfterSec} s`;
    // Enemy grenades (4.12): who throws, or why none is coming yet.
    const throwerLetter = huntLetter(squad.thrower);
    const grenadeHeld = `held your spot ${squad.grenadeHeldSec.toFixed(1)} of ${squad.tier.holdBeforeGrenadeSec} s`;
    readouts.grenade =
      throwerLetter ? `${throwerLetter} throwing`
      : squad.tier.throwsGrenades <= 0 ? 'never at this tier'
      : squad.disorganised ? 'none while the squad is disorganised'
      : squad.grenadeWaitSec > 0 ? `${squad.grenadeFailure ? `${squad.grenadeFailure}, ` : ''}next chance in ${squad.grenadeWaitSec.toFixed(1)} s`
      : squad.grenadeHeldSec < squad.tier.holdBeforeGrenadeSec ? `none yet: ${grenadeHeld}`
      : squad.flankers.length > 0 ? 'waits while a flank is on'
      : 'due (one at a time: waits while one is live)';
    readouts.weapon = gun ? `${gun.magazines.loadedRounds}/${gun.magazines.capacityRounds} rounds, ${gun.magazines.spareCount} spare, heat ${gun.heat.toFixed(0)}, jam chance ${(gun.jamChanceNow * 100).toFixed(1)}% per shot${gun.jammed ? ', JAMMED' : ''}` : weapons.current;
    if (editMode.active) {
      readoutBox.show(editMode.lines(), true); // the editor's lines in place of the usual ones, shown even when the tick hides them
      return;
    }
    readoutBox.show([
      ...(perfState.on ? formatPerf(perf.report) : []),
      `health    ${readouts.health}`,
      `position  ${readouts.position}`,
      `speed     ${readouts.speed}`,
      `state     ${readouts.state}`,
      `weapon    ${readouts.weapon}`,
      `exposure  ${readouts.exposure}`,
      `squad     ${readouts.squad}`,
      `flank     ${readouts.flank}`,
      `advance   ${readouts.play}`,
      `heard     ${readouts.heard}`,
      `hunt      ${readouts.hunt}`,
      `grenade   ${readouts.grenade}`,
      ...enemyLines,
      `camera    ${readouts.freeCamera}`,
      ...(readouts.status ? [`status    ${readouts.status}`] : []),
    ]);
  }

  return {
    get freeCameraActive() {
      return freeCamera.active;
    },
    perf,
    beforeRender(camera) {
      const now = performance.now();
      const frameMs = now - lastFrameMs;
      if (frameMs < hiddenGapMs) {
        perf.frame(frameMs, renderer.info.render.calls, renderer.info.render.triangles);
        log.slowFrame(frameMs, perf.lastFrame);
      }
      renderer.info.reset();
      logWatch.update();
      if (input.consumePress(markKey)) log.mark();
      logFlushSec += frameMs / 1000;
      if (logFlushSec >= logFlushEverySec) {
        logFlushSec = 0;
        log.flush(sendLog);
      }
      const dtSec = Math.min((now - lastFrameMs) / 1000, maxFrameSec);
      lastFrameMs = now;

      if (input.consumePress(editModeKey)) editMode.toggle(!editMode.active);
      if (input.consumePress(freeCameraKey)) {
        if (editMode.active) editMode.toggle(false); // leaving the free camera leaves the editor too
        else setFreeCamera(camera, !freeCamera.active);
      }
      editMode.update(input, dtSec);
      updateReadouts(dtSec);
      navOverlay.update();
      coverOverlay.update(dtSec);
      labels.update();
      speech.update(dtSec);
      if (captionState.on) {
        captionList.update(dtSec);
        captionView.show(captionList);
      }
      if (!freeCamera.active) return false;
      updateMarker();
      // In the editor the cursor is free, so the view turns only while the right button is held (5.2d).
      freeCamera.update(dtSec, input, camera, !editMode.active || input.isButtonDown(editorLookButton));
      return true;
    },
  };
}
