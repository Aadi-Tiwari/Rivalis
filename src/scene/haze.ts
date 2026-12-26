import type { WebGLProgramParametersWithUniforms } from 'three'

/** `smoke` runs from 0 to 1, and `from` is how far from the camera the first trees stand. */
export const haze = { smoke: { value: 0 }, from: { value: 8 } }

/**
 * Plain fog would swallow the whole yard in smoke. Trees and fence fade one row after the other instead, the farthest first,
 * into something browner than the sky, so you can still tell they are there.
 */
export function throughSmoke(shader: WebGLProgramParametersWithUniforms) {
  shader.uniforms.uSmoke = haze.smoke
  shader.uniforms.uFrom = haze.from
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uSmoke, uFrom;')
    .replace('#include <fog_fragment>', `
      #ifdef USE_FOG
        float plain = smoothstep(fogNear, fogFar, vFogDepth);
        float brown = .3 + .62 * smoothstep(uFrom, uFrom + 6.5, vFogDepth);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * mix(vec3(1.), vec3(.86, .76, .68), uSmoke), mix(plain, brown, uSmoke));
      #endif`)
}
