import {
  applyGraphicsDetailChange,
  DEFAULT_GRAPHICS_DETAILS,
  DEFAULT_GRAPHICS_PRESET,
  resolveGraphicsPresetFromDetails,
} from '../game/graphics';
import type {
  GameSettings,
  GraphicsDetailsConfig,
  GraphicsPresetId,
  PortalWindowMode,
} from '../game/types';

export const GRAPHICS_PREFS_STORAGE_KEY = 'fantasy_rpg_graphics_prefs_v1';

export interface PersistedGraphicsPrefs extends GraphicsDetailsConfig {
  graphicsPreset: GraphicsPresetId;
  rayTracingEnabled: boolean;
  portalWindowMode: PortalWindowMode;
  showFps: boolean;
}

const VALID_EFFECT_LEVELS = new Set(['off', 'low', 'medium', 'high', 'ultra']);
const VALID_SHADOW_LEVELS = new Set(['off', 'blob', 'directional', 'soft_long']);
const VALID_LIGHTING_LEVELS = new Set(['off', 'basic', 'enhanced', 'high', 'cinematic']);

export function sanitizeGraphicsPrefs(raw: unknown): PersistedGraphicsPrefs {
  const obj = raw && typeof raw === 'object' ? (raw as Partial<PersistedGraphicsPrefs>) : {};
  const particleQuality =
    typeof obj.particleQuality === 'string' && VALID_EFFECT_LEVELS.has(obj.particleQuality)
      ? obj.particleQuality
      : DEFAULT_GRAPHICS_DETAILS.particleQuality;
  const weatherQuality =
    typeof obj.weatherQuality === 'string' && VALID_EFFECT_LEVELS.has(obj.weatherQuality)
      ? obj.weatherQuality
      : DEFAULT_GRAPHICS_DETAILS.weatherQuality;
  const shadowQuality =
    typeof obj.shadowQuality === 'string' && VALID_SHADOW_LEVELS.has(obj.shadowQuality)
      ? obj.shadowQuality
      : DEFAULT_GRAPHICS_DETAILS.shadowQuality;
  const lightingQuality =
    typeof obj.lightingQuality === 'string' && VALID_LIGHTING_LEVELS.has(obj.lightingQuality)
      ? obj.lightingQuality
      : DEFAULT_GRAPHICS_DETAILS.lightingQuality;

  const details: GraphicsDetailsConfig = {
    particleQuality,
    weatherQuality,
    shadowQuality,
    lightingQuality,
  };

  return {
    ...details,
    graphicsPreset: resolveGraphicsPresetFromDetails(details),
    rayTracingEnabled: typeof obj.rayTracingEnabled === 'boolean' ? obj.rayTracingEnabled : false,
    portalWindowMode:
      obj.portalWindowMode === 'on' || obj.portalWindowMode === 'off' || obj.portalWindowMode === 'auto'
        ? obj.portalWindowMode
        : 'auto',
    showFps: typeof obj.showFps === 'boolean' ? obj.showFps : false,
  };
}

export function loadGraphicsPrefs(): PersistedGraphicsPrefs | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(GRAPHICS_PREFS_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeGraphicsPrefs(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveGraphicsPrefs(settings: Pick<
  GameSettings,
  | 'graphicsPreset'
  | 'particleQuality'
  | 'weatherQuality'
  | 'shadowQuality'
  | 'lightingQuality'
  | 'rayTracingEnabled'
  | 'portalWindowMode'
  | 'showFps'
>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const clean = sanitizeGraphicsPrefs(settings);
    localStorage.setItem(GRAPHICS_PREFS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota or SSR unavailability
  }
}

export function mergeStoredGraphicsPrefsIntoSettings(settings: GameSettings): GameSettings {
  const stored = loadGraphicsPrefs();
  if (!stored) {
    return applyGraphicsDetailChange(
      {
        ...settings,
        graphicsPreset: settings.graphicsPreset ?? DEFAULT_GRAPHICS_PRESET,
        rayTracingEnabled:
          typeof settings.rayTracingEnabled === 'boolean' ? settings.rayTracingEnabled : false,
        portalWindowMode:
          settings.portalWindowMode === 'on' || settings.portalWindowMode === 'off'
            ? settings.portalWindowMode
            : 'auto',
        showFps: typeof settings.showFps === 'boolean' ? settings.showFps : false,
      },
      {}
    );
  }
  return {
    ...settings,
    graphicsPreset: stored.graphicsPreset,
    particleQuality: stored.particleQuality,
    weatherQuality: stored.weatherQuality,
    shadowQuality: stored.shadowQuality,
    lightingQuality: stored.lightingQuality,
    rayTracingEnabled: stored.rayTracingEnabled,
    portalWindowMode: stored.portalWindowMode,
    showFps: stored.showFps,
  };
}
