/**
 * Ray Tracing capability detection & safe fallback metadata.
 * Standard WebGL2 does not expose DXR/Vulkan hardware ray-tracing shaders directly,
 * so this module performs honest GPU/API detection and selects either:
 *  - `native` (reserved for future native RT extension / WebGPU RT support)
 *  - `enhanced` (hardware WebGL2 RT-style path: higher shadow res, multi-bounce fill, Fresnel/specular water & stone reflections, contact crevice AO & bounce bloom)
 *  - `software_fallback` (safe lightweight reflection & contrast boost without stalling CPU software rasterizers)
 */

export type RayTracingMode = 'off' | 'native' | 'enhanced' | 'software_fallback';
export type RayTracingGpuClass = 'rt_capable_gpu' | 'standard_gpu' | 'software_gl';

export interface RayTracingSupportInfo {
  nativeSupported: boolean;
  enhancedSupported: boolean;
  webgl2Supported: boolean;
  isSoftwareGl: boolean;
  gpuClass: RayTracingGpuClass;
  rendererLabel: string;
  recommendedModeWhenEnabled: Exclude<RayTracingMode, 'off'>;
  statusText: string;
  badgeText: string;
}

const RT_CAPABLE_GPU_RE =
  /\b(RTX\s?\d{3,4}|GeForce\s+RTX|Radeon\s+RX\s?[6789]\d{3}|Intel\(R\)\s+Arc\s?[AB]\d{3}|Apple\s+M[3-9]|Titan\s+RTX)\b/i;

const SOFTWARE_GL_RE = /swiftshader|llvmpipe|softpipe|software|mesa offscreen|basic render/i;

/**
 * Pure classifier so capability detection is deterministic and unit-testable in Node.
 */
export function classifyRayTracingSupport(params: {
  rendererLabel: string;
  webgl2Supported: boolean;
  hasNativeRtExtension?: boolean;
  isSoftwareGlOverride?: boolean;
}): RayTracingSupportInfo {
  const label = (params.rendererLabel ?? '').trim();
  const isSoftwareGl = params.isSoftwareGlOverride ?? SOFTWARE_GL_RE.test(label);
  const nativeSupported = Boolean(params.hasNativeRtExtension && !isSoftwareGl);
  const webgl2Supported = Boolean(params.webgl2Supported);

  let gpuClass: RayTracingGpuClass = 'standard_gpu';
  if (isSoftwareGl) {
    gpuClass = 'software_gl';
  } else if (RT_CAPABLE_GPU_RE.test(label)) {
    gpuClass = 'rt_capable_gpu';
  }

  if (nativeSupported) {
    return {
      nativeSupported: true,
      enhancedSupported: true,
      webgl2Supported,
      isSoftwareGl: false,
      gpuClass,
      rendererLabel: label,
      recommendedModeWhenEnabled: 'native',
      badgeText: '原生光追',
      statusText: '检测到硬件光线追踪支持，已启用实时光追光照与反射。',
    };
  }

  if (isSoftwareGl || !webgl2Supported) {
    return {
      nativeSupported: false,
      enhancedSupported: false,
      webgl2Supported,
      isSoftwareGl,
      gpuClass: isSoftwareGl ? 'software_gl' : gpuClass,
      rendererLabel: label,
      recommendedModeWhenEnabled: 'software_fallback',
      badgeText: '兼容降级',
      statusText: '当前环境为软渲染或不支持 WebGL2，无法启用原生光追，已安全降级为轻量增强光照。',
    };
  }

  const isRtGpu = gpuClass === 'rt_capable_gpu';
  return {
    nativeSupported: false,
    enhancedSupported: true,
    webgl2Supported: true,
    isSoftwareGl: false,
    gpuClass,
    rendererLabel: label,
    recommendedModeWhenEnabled: 'enhanced',
    badgeText: isRtGpu ? 'RTX/兼容增强' : '光追兼容增强',
    statusText: isRtGpu
      ? '已识别支持光追的独立显卡；受限于浏览器 WebGL2 暂未开放原生 RT 管线，已自动启用光追级兼容增强（高精度阴影、反弹补光、水面/湿地反射与接触 AO）。'
      : '当前浏览器 WebGL2 暂不支持原生光追，已安全切换为光追兼容增强（高精度阴影、反弹补光、增强反射与接触 AO）。',
  };
}

/**
 * Runtime probe executed once when ThreeStage initializes its WebGL context.
 * Never throws or leaks temporary contexts.
 */
export function probeRayTracingSupport(
  gl: WebGLRenderingContext | WebGL2RenderingContext | null,
  rendererLabel: string,
  isSoftwareGl: boolean
): RayTracingSupportInfo {
  if (!gl) {
    return classifyRayTracingSupport({
      rendererLabel,
      webgl2Supported: false,
      hasNativeRtExtension: false,
      isSoftwareGlOverride: true,
    });
  }
  const webgl2Supported =
    typeof WebGL2RenderingContext !== 'undefined'
      ? gl instanceof WebGL2RenderingContext
      : typeof (gl as WebGL2RenderingContext).fenceSync === 'function';

  let hasNativeRtExtension = false;
  try {
    // Future-proof check for any standardized browser ray-tracing WebGL extension
    hasNativeRtExtension = Boolean(
      gl.getExtension('WEBGL_ray_tracing') || gl.getExtension('EXT_ray_tracing')
    );
  } catch {
    hasNativeRtExtension = false;
  }

  return classifyRayTracingSupport({
    rendererLabel,
    webgl2Supported,
    hasNativeRtExtension,
    isSoftwareGlOverride: isSoftwareGl,
  });
}

/**
 * Resolves the active runtime ray-tracing mode given user toggle + hardware support + post-processing fallback flag.
 */
export function resolveActiveRayTracingMode(
  enabled: boolean,
  support: RayTracingSupportInfo,
  fallbackTriggered = false
): RayTracingMode {
  if (!enabled) return 'off';
  if (fallbackTriggered) return 'software_fallback';
  return support.recommendedModeWhenEnabled;
}
