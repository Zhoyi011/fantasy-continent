import * as THREE from 'three';
import type { ClassId } from '../../game/types';
import {
  buildSpriteFrameCacheKey,
  computeFootAlignedDrawRect,
  computeSpriteFrameRect,
  getActorSpriteConfig,
  resolveActorAction,
  resolveFacingDirection,
  resolveSpriteSheetFrame,
  type ActorActionInputState,
  type ActorSpriteConfig,
  type IdleSpriteAction,
  type ResolvedSpriteFrame,
} from './spriteSheetConfig';

type SheetLoadStatus = 'loading' | 'ready' | 'error';

interface LoadedSheetEntry {
  src: string;
  status: SheetLoadStatus;
  image: HTMLImageElement | null;
}

export interface CachedSpriteFrame {
  key: string;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  lastUsedTick: number;
}

export interface SpriteFrameResolveResult {
  key: string;
  texture: THREE.CanvasTexture;
  frame: ResolvedSpriteFrame;
  wasCacheHit: boolean;
}

const DEFAULT_MAX_CACHE_ENTRIES = 192;

/**
 * Runtime loader and bounded LRU cache for external actor sprite sheets.
 *
 * - Deduplicates image loads per URL and only requests images when a configured class is actually encountered.
 * - Caches cropped, foot-aligned offscreen canvases & `THREE.CanvasTexture` instances keyed by
 *   `classId + direction + actionRow + frameIndex + slotCanvasSize`.
 * - Never throws on missing/corrupt images; gracefully signals `null` so callers fall back to Canvas2D.
 * - Properly disposes every cached texture and detaches image handlers on `dispose()`.
 */
export class ActorSpriteSheetManager {
  private readonly sheets = new Map<string, LoadedSheetEntry>();
  private readonly frameCache = new Map<string, CachedSpriteFrame>();
  private readonly maxCacheEntries: number;
  private usageTick = 0;
  private disposed = false;

  constructor(opts?: { maxCacheEntries?: number }) {
    this.maxCacheEntries = Math.max(16, opts?.maxCacheEntries ?? DEFAULT_MAX_CACHE_ENTRIES);
  }

  public getStatus(src: string): SheetLoadStatus | 'idle' {
    return this.sheets.get(src)?.status ?? 'idle';
  }

  /**
   * Ensures all configured directional sheets for a class have begun loading (idempotent, lazy).
   */
  public ensureClassSheetsRequested(classId: ClassId): void {
    if (this.disposed) return;
    const cfg = getActorSpriteConfig(classId);
    if (!cfg) return;
    const sheetList = Object.values(cfg.sheets);
    for (let i = 0; i < sheetList.length; i++) {
      const sh = sheetList[i];
      if (!sh || this.sheets.has(sh.src)) continue;
      this.startLoadingSheet(sh.src);
    }
  }

  private startLoadingSheet(src: string): void {
    if (typeof Image === 'undefined') {
      this.sheets.set(src, { src, status: 'error', image: null });
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    const entry: LoadedSheetEntry = {
      src,
      status: 'loading',
      image: img,
    };
    this.sheets.set(src, entry);

    img.onload = () => {
      if (this.disposed || entry.status !== 'loading') return;
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        entry.status = 'ready';
      } else {
        entry.status = 'error';
        entry.image = null;
      }
    };
    img.onerror = () => {
      if (this.disposed || entry.status !== 'loading') return;
      entry.status = 'error';
      entry.image = null;
    };
    img.src = src;
  }

  private isSheetReady = (src: string): boolean => {
    const entry = this.sheets.get(src);
    return Boolean(entry && entry.status === 'ready' && entry.image);
  };

  /**
   * Attempts to resolve and retrieve a cached `THREE.CanvasTexture` for the hero's current state.
   * Returns `null` when:
   * - the class has no sprite sheet config,
   * - the needed sheet is still loading or failed to load, or
   * - the action has no configured mapping and no valid fallback.
   */
  public resolveFrame(params: {
    classId: ClassId;
    state: ActorActionInputState;
    lastHorizontalDir: 'left' | 'right';
    idleElapsedSec: number;
    idleOverride?: { action: IdleSpriteAction; elapsedSec: number } | null;
    slotWidthPx: number;
    slotHeightPx: number;
    slotAnchorX: number;
    slotFootY: number;
    texScale: number;
  }): SpriteFrameResolveResult | null {
    if (this.disposed) return null;
    const cfg: ActorSpriteConfig | null = getActorSpriteConfig(params.classId);
    if (!cfg) return null;

    // Lazy preload all 4 directional sheets on first encounter with this class
    this.ensureClassSheetsRequested(params.classId);

    const requestedDir = resolveFacingDirection(params.state.facingAng);
    const actionInfo = resolveActorAction(
      params.state,
      params.idleElapsedSec,
      cfg,
      params.idleOverride
    );
    const frame = resolveSpriteSheetFrame(
      cfg,
      requestedDir,
      actionInfo,
      params.lastHorizontalDir,
      this.isSheetReady
    );
    if (!frame) return null;

    const entry = this.sheets.get(frame.sheet.src);
    if (!entry || entry.status !== 'ready' || !entry.image) return null;

    const canvasW = params.slotWidthPx * params.texScale;
    const canvasH = params.slotHeightPx * params.texScale;
    const key = buildSpriteFrameCacheKey(
      frame.classId,
      frame.resolvedDir,
      frame.row,
      frame.col,
      canvasW,
      canvasH
    );

    const existing = this.frameCache.get(key);
    if (existing) {
      existing.lastUsedTick = ++this.usageTick;
      return {
        key,
        texture: existing.texture,
        frame,
        wasCacheHit: true,
      };
    }

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const img = entry.image;
    const source = computeSpriteFrameRect(
      frame.sheet,
      img.naturalWidth,
      img.naturalHeight,
      frame.actionConfig,
      frame.col
    );
    const dest = computeFootAlignedDrawRect({
      source,
      sheet: frame.sheet,
      imgH: img.naturalHeight,
      targetBodyHeightPx: cfg.targetBodyHeightPx,
      slotAnchorX: params.slotAnchorX,
      slotFootY: params.slotFootY,
      texScale: params.texScale,
    });

    ctx.clearRect(0, 0, canvasW, canvasH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      img,
      source.sx,
      source.sy,
      source.sw,
      source.sh,
      dest.dx,
      dest.dy,
      dest.dw,
      dest.dh
    );

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.anisotropy = 1;
    texture.needsUpdate = true;

    this.evictIfNeeded();
    this.frameCache.set(key, {
      key,
      canvas,
      texture,
      lastUsedTick: ++this.usageTick,
    });

    return {
      key,
      texture,
      frame,
      wasCacheHit: false,
    };
  }

  private evictIfNeeded(): void {
    if (this.frameCache.size < this.maxCacheEntries) return;
    let oldestKey: string | null = null;
    let oldestTick = Infinity;
    for (const [k, v] of this.frameCache) {
      if (v.lastUsedTick < oldestTick) {
        oldestTick = v.lastUsedTick;
        oldestKey = k;
      }
    }
    if (oldestKey) {
      const evicted = this.frameCache.get(oldestKey);
      evicted?.texture.dispose();
      this.frameCache.delete(oldestKey);
    }
  }

  public getDiagnostics(): {
    loadedSheets: number;
    errorSheets: number;
    cachedFrames: number;
  } {
    let loadedSheets = 0;
    let errorSheets = 0;
    for (const s of this.sheets.values()) {
      if (s.status === 'ready') loadedSheets++;
      else if (s.status === 'error') errorSheets++;
    }
    return {
      loadedSheets,
      errorSheets,
      cachedFrames: this.frameCache.size,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const entry of this.sheets.values()) {
      if (entry.image) {
        entry.image.onload = null;
        entry.image.onerror = null;
        entry.image.src = '';
        entry.image = null;
      }
    }
    this.sheets.clear();
    for (const cached of this.frameCache.values()) {
      cached.texture.dispose();
    }
    this.frameCache.clear();
  }
}
