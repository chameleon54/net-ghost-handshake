// When the parts of a reload happen, shared by the sounds (src/audio/weaponSounds.ts) and the hands (viewmodel/timeline.ts).

/** Shares of the magazine swap: the old magazine comes out, the new one clicks in. */
export const reloadMagOutAt = 0.2;
export const reloadMagInAt = 0.82;
/** Shares of the rack that ends an empty reload: the slide or bolt is pulled back, and let go. */
export const rackPullAt = 0.15;
export const rackReleaseAt = 0.5;
