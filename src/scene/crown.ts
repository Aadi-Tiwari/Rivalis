import { DoubleSide, MeshStandardMaterial, type Texture, type WebGLProgramParametersWithUniforms } from 'three'
import { throughSmoke } from './haze.ts'
import type { Mood } from './mood.ts'

/** How a tree moves. `along` is 0 at the stalk of a sprig and 1 at its tip, and 0 all over the wood. */
const MOVES = `
  uniform float uTime, uWind, uRain, uHail, uHeat, uDry, uLoad;
  uniform vec3 uEye;
  varying float vGone, vGust;
  float chance(float n) { return fract(sin(n) * 43758.5453); }

  vec3 stirred(vec3 at, vec3 facing, float sprig, float along, mat4 stand) {
    vec3 root = vec3(stand[3]);
    // A tree between the camera and the beds would hide them, so it thins out while you look past it.
    vec2 way = -uEye.xz, off = root.xz - uEye.xz;
    float along01 = dot(off, way) / dot(way, way);
    float beside = length(off - way * along01) / (1. + 1.6 * max(along01, 0.));
    vGone = (1. - smoothstep(1.1, 2., beside)) * smoothstep(-.35, -.1, along01) * (1. - step(1., along01));

    // The wind blows the same way for every tree, whichever way the tree is turned.
    vec3 lee = normalize(vec3(1., 0., .18) * mat3(stand));
    float up = max(0., at.y), out2 = dot(at.xz, at.xz);
    float own = root.x * .9 + root.z * .6;

    // Water, heat and thirst pull the outside of a crown down, branches and all.
    at.y -= uLoad * (min(out2, 2.2) * .24 + along * .11);
    at.xz *= 1. - uLoad * .07 * min(1., up * .5);

    // A thirsty leaf rolls up from its tip.
    at -= (facing * .07 + vec3(0., .05, 0.)) * along * along * uDry * (.5 + fract(sprig * 5.7));

    // A gust is a wave that runs through the forest from left to right.
    float wave = .5 + .5 * sin(uTime * (.8 + uWind * 1.5) - root.x * .42 - root.z * .1);
    float gust = wave * wave;
    float thrash = sin(uTime * (1.9 + uWind * 4.6) + own + up * .7) * (.35 + .65 * gust);
    at += lee * up * up * (.004 * (gust + thrash) + uWind * (.052 + .046 * gust + .016 * thrash));
    vGust = uWind * (.35 + .65 * gust);
    at.y -= uWind * uWind * up * up * (.008 + .022 * gust);
    at += facing * along * sin(uTime * (1.7 + uWind * 11.) + sprig * 40. + own) * (.013 + uWind * .06 * (.4 + gust));
    // Leaves on the near side press into the crown, and those behind it stream out.
    at += lee * along * uWind * .2;

    // A drop lands on this sprig every second or so. It ducks, then swings back.
    float beat = fract(uTime * (.5 + .5 * fract(sprig * 7.3)) + sprig * 13.1);
    at.y -= along * uRain * (.04 + .11 * exp(-beat * 4.5) * (1. - cos(beat * 16.)));

    // Hailstones punch into one side of the crown at a time.
    for (int k = 0; k < 2; k++) {
      float turn = uTime * 2.4 + chance(own + float(k) * 3.7) * 9.;
      float n = floor(turn) + own * 7. + float(k) * 31., t = fract(turn);
      float a = chance(n) * 6.283;
      vec3 d = at - vec3(cos(a) * .75, 1.3 + 1.7 * chance(n + 1.3), sin(a) * .75);
      float hit = exp(-dot(d, d) * 3.6) * uHail;
      at += vec3(-cos(a), -1.3, -sin(a)) * hit * (.05 + along * .24) * exp(-t * 5.) * sin(min(t * 24., 18.8));
    }
    // Hot air wobbles whatever stands behind it.
    at.xz += uHeat * .010 * sin(at.y * 8. - uTime * 6. + own);
    return at;
  }`

const THIN = `
  if (vGone > .01 && vGone > fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))) discard;`

const LOOKS = `
  uniform float uTime, uWet, uDry, uDead, uHeat, uCold, uRime, uAsh, uSun, uTorn;
  varying float vGone, vGust;
  varying vec3 vSpot;
  varying float vUp;`

/** Leaves that stir, and that show what the weather does to them. The lower half of the picture has the same sprigs without leaves. */
export function leafy(map: Texture, mood: Mood) {
  const m = new MeshStandardMaterial({ map, vertexColors: true, side: DoubleSide, roughness: 0.78, alphaTest: 0.38, alphaToCoverage: true })
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, mood)
    throughSmoke(shader)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec2 uv1;\nvarying vec3 vSpot;\nvarying float vUp;\nvarying vec3 vSprig;${MOVES}`)
      .replace('#include <begin_vertex>', `
        vec3 transformed = stirred(position, normal, uv1.x, uv1.y, instanceMatrix);
        vSpot = (instanceMatrix * vec4(transformed, 1.)).xyz;
        vUp = normal.y;
        float tree = chance(instanceMatrix[3].x * 3.1 + instanceMatrix[3].z * 5.7);
        vSprig = vec3(fract(uv1.x * 7.31 + tree), uv1.y, fract(uv1.x * 23.7 + tree * 3.));`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${LOOKS}\nvarying vec3 vSprig;`)
      .replace('#include <map_fragment>', `
        // Frost, drought and hail strip one sprig after the other, the ones at the top first.
        bool bare = vSprig.x < (uCold * .74 + uDead * .42 + uTorn * .3) * (.72 + .4 * smoothstep(.6, 3., vSpot.y));
        vec4 sampledDiffuseColor = texture2D(map, vMapUv + vec2(0., bare ? .5 : 0.));
        // Twigs are so thin that the small versions of the picture lose them.
        if (bare) sampledDiffuseColor.a = min(1., sampledDiffuseColor.a * 2.6);
        // Rolled up leaves are narrower.
        else sampledDiffuseColor.a -= uDry * .2 * smoothstep(.2, 1., vSprig.y);
        diffuseColor *= sampledDiffuseColor;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${THIN}`)
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        vec3 c = diffuseColor.rgb;
        float light = dot(c, vec3(.3, .6, .1)), tip = vSprig.y;
        vec2 leaf = floor(vMapUv * 26.);
        float speck = fract(sin(dot(leaf, vec2(12.99, 78.23)) + vSprig.x * 40.) * 43758.5);
        if (!bare) {
          // Thirst: the green goes dull and greyish, the edges scorch, then sprig after sprig dies to the brown of dead leaves.
          c = mix(c, light * vec3(1.30, 1.13, .50), uDry * smoothstep(0., .5, uDry * 1.3 - vSprig.z * .5) * .85);
          c = mix(c, light * vec3(1.04, .74, .36), uDry * .7 * smoothstep(.55, 1., tip + speck * .35));
          c = mix(c, light * mix(vec3(1.26, .86, .40), vec3(.80, .52, .25), speck), smoothstep(0., .3, uDead * 1.2 - vSprig.z * .9));
          // Heat: bleached from the tips inwards.
          c = mix(c, light * vec3(2.15, 1.95, 1.1), uHeat * (.18 + .62 * smoothstep(.3, .95, tip + speck * .25)));
          c = mix(c, light * vec3(1., .98, .98), uCold * .8);
          // A gust turns the pale undersides out.
          c = mix(c, light * vec3(1.45, 1.6, 1.15), vGust * (.2 + .6 * smoothstep(.35, .75, fract(vSprig.z * 5.3))) * step(.35, speck));
        }
        else c = mix(c, light * vec3(.95, .74, .52), uDead * .8);
        // Rime sits on what faces the sky, and on every tip.
        c = mix(c, vec3(.74, .84, .92) * (.45 + .85 * min(light * 2.2, 1.)), uRime * clamp(.34 + .5 * smoothstep(-.1, .8, vUp) + .22 * tip + .3 * (speck - .5), 0., .92));
        // Ash takes the colour out and lies on top like dust.
        c = mix(c, vec3(.40, .34, .28) * (.35 + light * 1.8), uAsh * (.42 + .3 * smoothstep(0., .9, vUp)));
        // Wet leaves are darker, and the ones that face the sky mirror it.
        c *= mix(vec3(1.), vec3(.5, .62, .56), uWet);
        c += uWet * vec3(.5, .6, .68) * smoothstep(.1, .85, vUp) * (.05 + .34 * smoothstep(.72, 1., speck));
        // Stones that got caught between the leaves.
        vec2 spot = fract(vMapUv * 34.) - .5 + .22 * vec2(speck - .5, fract(speck * 7.) - .5);
        float stone = fract(sin(dot(floor(vMapUv * 34.), vec2(41.3, 17.7)) + vSprig.x * 90.) * 9143.7);
        c = mix(c, vec3(.85, .92, .97), step(.9, stone) * smoothstep(.34, .22, length(spot * vec2(1., 1.25))) * uTorn * smoothstep(-.3, .3, vUp) * float(!bare));
        // Sun that falls through moving branches.
        float d = sin(vSpot.x * 3.1 + uTime * .55) * sin(vSpot.z * 2.7 - uTime * .4 + vSpot.y * 1.3) + .6 * sin(vSpot.y * 3.7 + uTime * .7 + vSpot.x * 1.9);
        c *= 1. + uSun * (.62 * smoothstep(.15, 1.1, d) - .1);
        diffuseColor.rgb = c;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, .28, uWet);')
      // Both sides of a leaf catch the same light. Wet ones glint one by one instead of as a single smooth ball.
      .replace('#include <normal_fragment_begin>', `
        float faceDirection = 1.;
        vec3 normal = normalize(vNormal + uWet * 1.5 * vec3(sampledDiffuseColor.g - .3, sampledDiffuseColor.r - .16, 0.));
        vec3 nonPerturbedNormal = normal;`)
  }
  return m
}

/** Trunks and branches. They bend with the leaves, darken in the rain and get a white top side in a frost. */
export function woody(source: MeshStandardMaterial, mood: Mood) {
  const m = new MeshStandardMaterial({ map: source.map, normalMap: source.normalMap, vertexColors: true, roughness: 0.92 })
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, mood)
    throughSmoke(shader)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSpot;\nvarying float vUp;${MOVES}`)
      .replace('#include <begin_vertex>', `
        vec3 transformed = stirred(position, normal, 0., 0., instanceMatrix);
        vSpot = (instanceMatrix * vec4(transformed, 1.)).xyz;
        vUp = normal.y;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${LOOKS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${THIN}
        diffuseColor.rgb *= mix(vec3(1.), vec3(.42, .43, .46), uWet);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.66, .76, .84), uRime * (.22 + .6 * smoothstep(.05, .7, vUp)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34, .29, .24), uAsh * .45);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, .35, uWet);')
  }
  return m
}
