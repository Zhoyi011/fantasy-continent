import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyRayTracingSupport,
  resolveActiveRayTracingMode,
} from './rayTracing';

test('classifyRayTracingSupport honestly distinguishes native RT, RT-capable GPU, standard GPU, and software GL', () => {
  const nativeInfo = classifyRayTracingSupport({
    rendererLabel: 'NVIDIA GeForce RTX 4080',
    webgl2Supported: true,
    hasNativeRtExtension: true,
  });
  assert.equal(nativeInfo.nativeSupported, true);
  assert.equal(nativeInfo.enhancedSupported, true);
  assert.equal(nativeInfo.gpuClass, 'rt_capable_gpu');
  assert.equal(nativeInfo.recommendedModeWhenEnabled, 'native');

  const rtxCompat = classifyRayTracingSupport({
    rendererLabel: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)',
    webgl2Supported: true,
    hasNativeRtExtension: false,
  });
  assert.equal(rtxCompat.nativeSupported, false);
  assert.equal(rtxCompat.enhancedSupported, true);
  assert.equal(rtxCompat.gpuClass, 'rt_capable_gpu');
  assert.equal(rtxCompat.recommendedModeWhenEnabled, 'enhanced');

  const stdGpu = classifyRayTracingSupport({
    rendererLabel: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)',
    webgl2Supported: true,
    hasNativeRtExtension: false,
  });
  assert.equal(stdGpu.nativeSupported, false);
  assert.equal(stdGpu.enhancedSupported, true);
  assert.equal(stdGpu.gpuClass, 'standard_gpu');
  assert.equal(stdGpu.recommendedModeWhenEnabled, 'enhanced');

  const swGl = classifyRayTracingSupport({
    rendererLabel: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))',
    webgl2Supported: true,
    hasNativeRtExtension: false,
  });
  assert.equal(swGl.isSoftwareGl, true);
  assert.equal(swGl.nativeSupported, false);
  assert.equal(swGl.enhancedSupported, false);
  assert.equal(swGl.gpuClass, 'software_gl');
  assert.equal(swGl.recommendedModeWhenEnabled, 'software_fallback');

  const noWebgl2 = classifyRayTracingSupport({
    rendererLabel: 'NVIDIA GeForce RTX 3080',
    webgl2Supported: false,
    hasNativeRtExtension: false,
  });
  assert.equal(noWebgl2.enhancedSupported, false);
  assert.equal(noWebgl2.recommendedModeWhenEnabled, 'software_fallback');
});

test('resolveActiveRayTracingMode handles off toggle and runtime fallback cleanly', () => {
  const rtx = classifyRayTracingSupport({
    rendererLabel: 'NVIDIA GeForce RTX 4090',
    webgl2Supported: true,
  });
  const sw = classifyRayTracingSupport({
    rendererLabel: 'SwiftShader',
    webgl2Supported: true,
  });

  assert.equal(resolveActiveRayTracingMode(false, rtx), 'off');
  assert.equal(resolveActiveRayTracingMode(true, rtx), 'enhanced');
  assert.equal(resolveActiveRayTracingMode(true, rtx, true), 'software_fallback');
  assert.equal(resolveActiveRayTracingMode(true, sw), 'software_fallback');
  assert.equal(resolveActiveRayTracingMode(false, sw), 'off');
});
