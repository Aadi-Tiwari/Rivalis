import { Plane, Raycaster, Vector2, Vector3, type Camera } from 'three'

/** Where the mouse or finger was last seen, in page pixels. */
const mouse = { x: innerWidth / 2, y: innerHeight / 2 }
export const activity = { at: performance.now() }
addEventListener('pointermove', (e) => {
  mouse.x = e.clientX
  mouse.y = e.clientY
  activity.at = performance.now()
}, { passive: true })
for (const kind of ['pointerdown', 'keydown', 'wheel']) {
  addEventListener(kind, () => { activity.at = performance.now() }, { passive: true })
}

const caster = new Raycaster()
const spot = new Vector2()
const facing = new Vector3()
const plane = new Plane()

/** Call once a frame, before anything looks. */
export function aimGaze(camera: Camera, canvas: HTMLCanvasElement) {
  const box = canvas.getBoundingClientRect()
  spot.set(((mouse.x - box.left) / box.width) * 2 - 1, 1 - ((mouse.y - box.top) / box.height) * 2)
  caster.setFromCamera(spot, camera)
  camera.getWorldDirection(facing).negate()
}

/** The point under the mouse, a little in front of this face. */
export function gazeFrom(face: Vector3, out: Vector3): Vector3 {
  plane.setFromNormalAndCoplanarPoint(facing, face)
  if (!caster.ray.intersectPlane(plane, out)) out.copy(face)
  return out.addScaledVector(facing, 0.55)
}
