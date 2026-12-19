/**
 * SpeedTwin Feature Flags
 *
 * Isolates experimental or deferred capabilities without deleting their underlying
 * implementation. When disabled, gated components are never imported or mounted so
 * they consume zero runtime or WebGL rendering resources.
 */
export const FEATURE_FLAGS = {
  ENABLE_3D_DIGITAL_TWIN: false,
};
