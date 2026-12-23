// How photo materials hide that they repeat (5.5g, decision 303). Each picture is drawn twice at shifted spots and the
// two are blended by a smooth noise, so the same stain does not come back every tile; a slow light and dark variation
// over several metres makes large walls uneven (src/level/surfaceShader.ts).

export const surfaceConfig = {
  /** Size of the noise that picks which shifted copy shows, metres: patches of each copy are a fraction of this. */
  patchNoiseM: 1.6,
  /** How many shifted copies one noise cell runs through: more gives smaller patches. */
  copiesPerNoise: 8,
  /** Share of each patch spent blending into the next (0 a hard edge, 1 always blending, which looks blurred). */
  blendShare: 0.35,
  /** Size of the slow light and dark variation, metres. */
  variationM: 5,
  /** How much the variation brightens or darkens, as a share of the colour. */
  variationAmount: 0.24,
  /** How strongly a photo surface under a drawn material bumps (1 = as photographed). 0.45 hid it (owner, 5.5g follow-up). */
  surfaceBumpScale: 0.8,
  /** How much a photo surface's own light and dark shows in the drawn colour (0: none; 0.35: a plaster or concrete mottle). */
  surfaceDetailAmount: 0.35,
  /**
   * The most metallic a copied kit model's material may be until 5.6 gives the lab something to reflect: full metal with
   * nothing to reflect is drawn nearly black (the MegaKit's crates, the lockers).
   */
  metalnessUntilReflections: 0.35,
};
