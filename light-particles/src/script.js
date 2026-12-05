// An emitter of light that follows the pointer: its particles live a while, fall, bounce on the mirror
// floor and twinkle, each a random colour from a gradient. Click for a burst, space to pause.
import {
  BufferAttribute,
  Color,
  CustomBlending,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  NoColorSpace,
  NoToneMapping,
  NodeMaterial,
  OneFactor,
  PerspectiveCamera,
  Plane,
  Raycaster,
  RenderPipeline,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  TextureLoader,
  Vector2,
  Vector3,
  WebGPURenderer,
} from "three/webgpu"
import * as TSL from "three/tsl"
import { bloom } from "three/addons/tsl/display/BloomNode.js"
import { OrbitControls } from "three/addons/controls/OrbitControls.js"
import { Pane } from "tweakpane"

const TEXTURE_BASE = "https://01a1e10b-d16d-7029-9970-a4e7b4cd3e86.codepenusercontent.com/"

const {
  attribute,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  dot,
  exp,
  float,
  Fn,
  length,
  mix,
  normalize,
  pass,
  positionGeometry,
  screenUV,
  smoothstep,
  sqrt,
  texture,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} = TSL

// ---------------------------------------------------------------- bokeh material

// How much of the light a point under the floor comes back: little looking straight down, all of it at a glancing angle.
const shine = (at, m) => {
  const down = normalize(at.sub(cameraPosition)).y.abs()
  return mix(float(1), float(1).sub(down).pow(5), float(1).sub(m.mirror)).mul(exp(at.y.abs().mul(m.deep).negate()))
}

function createBokehMaterial(u, mirrorUniforms) {
  const m = new NodeMaterial()
  m.transparent = true
  m.depthTest = false
  m.depthWrite = false
  m.blending = CustomBlending
  m.blendSrc = OneFactor
  m.blendDst = OneFactor
  m.blendSrcAlpha = OneFactor
  m.blendDstAlpha = OneFactor
  m.side = DoubleSide

  const dA = attribute("dA", "vec4") // where, radius
  const dB = attribute("dB", "vec4") // brightness, phase, hue
  const corner = positionGeometry.xy
  const flip = vec3(1, mirrorUniforms ? -1 : 1, 1)
  const phase = dB.y.mul(6.2832)
  const sway = vec3(phase.add(u.time.mul(0.3)).sin(), phase.mul(2.7).add(u.time.mul(0.2)).sin().mul(0.5), phase.mul(1.3).add(u.time.mul(0.25)).cos()).mul(u.drift)
  const centre = dA.xyz.add(sway).mul(flip)
  const cv = cameraViewMatrix.mul(vec4(centre, 1)).xyz
  const depth = cv.z.negate().max(0.05)

  // the radius of the disc a point of light at this depth spreads into, plus the pixel's own softness
  let soft2 = u.aperture
    .mul(depth.sub(u.focus).abs())
    .pow2()
    .add(
      depth
        .mul(mirrorUniforms ? mirrorUniforms.pixelBelow : u.pixel)
        .mul(0.55)
        .pow2(),
    )
  if (mirrorUniforms) soft2 = soft2.add(dA.y.add(sway.y).mul(mirrorUniforms.rough).pow2())
  const r0 = dA.w
  const eb = sqrt(r0.pow2().add(soft2))
  const sharpness = r0.div(eb) // 1 in focus, towards 0 far out of it
  const REACH = mix(float(1.2), float(2.6), sharpness)
  m.vertexNode = cameraProjectionMatrix.mul(vec4(cv.add(vec3(corner.mul(eb).mul(REACH), 0)), 1))

  const q = varying(corner.mul(REACH))
  // the same light over a bigger disc is dimmer
  let gain = r0.pow2().div(eb.pow2()).mul(dB.x).mul(u.brightness)
  if (mirrorUniforms) gain = gain.mul(shine(centre, mirrorUniforms))
  const power = varying(gain)
  const sharp = varying(sharpness)
  const own = varying(attribute("dC", "vec3"))

  m.fragmentNode = Fn(() => {
    const t = length(q)
    // in focus a bead with a soft edge; out of focus a flat disc with a crisp, slightly brighter one
    const edge = mix(float(0.1), float(0.45), sharp)
    const disc = float(1).sub(smoothstep(float(1).sub(edge), float(1).add(edge), t))
    const rim = smoothstep(0.5, 1, t).mul(u.bokeh).mul(float(1).sub(sharp)).add(1)
    const halo = exp(t.mul(t).mul(-0.9)).mul(u.halo).mul(sharp)
    const rgb = own.mul(disc.mul(rim)).add(own.mul(0.2).mul(halo))
    return vec4(rgb.mul(power), 1)
  })()
  return m
}

// The same particles, upside down under the floor (y = 0), drawn in its own scene.
class BokehParticlesReflection extends Mesh {
  constructor(source, { mirror = 0.3, rough = 0.14, deep = 0.12, resolution = 0.5 } = {}) {
    const uniforms = { mirror: uniform(mirror), rough: uniform(rough), deep: uniform(deep), pixelBelow: uniform(0.002) }
    super(source.geometry, createBokehMaterial(source.uniforms, uniforms))
    this.uniforms = uniforms
    this.resolution = resolution
    this.frustumCulled = false
  }

  update(camera, pixelsHigh) {
    this.uniforms.pixelBelow.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / pixelsHigh / this.resolution
  }

  // the geometry belongs to the source
  dispose() {
    this.material.dispose()
  }
}

// ---------------------------------------------------------------- particle emitter

const dummyVa = new Vector3()
const dummyVb = new Vector3()
const dummyColor = new Color()

// Emits particles of light from `origin`: they live a while, fall, bounce on the floor (y = 0) and twinkle.
class ParticleEmitter extends Mesh {
  origin = new Vector3()
  last = new Vector3()
  started = false
  carry = 0
  cursor = 0
  gradient = []

  constructor({ max = 16384, aperture = 0.015, bokeh = 0.5, halo = 0.5, brightness = 3, colors = ["#ff2a6d", "#ff9e3d", "#fff275", "#4fd8ff"], ...rest } = {}) {
    const dA = new InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(DynamicDrawUsage)
    const dB = new InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(DynamicDrawUsage)
    const dC = new InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(DynamicDrawUsage)
    const geometry = new InstancedBufferGeometry()
    geometry.setAttribute("position", new BufferAttribute(Float32Array.of(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0), 3))
    geometry.setIndex([0, 1, 2, 0, 2, 3])
    geometry.setAttribute("dA", dA)
    geometry.setAttribute("dB", dB)
    geometry.setAttribute("dC", dC)
    geometry.instanceCount = max

    const uniforms = {
      focus: uniform(10),
      aperture: uniform(aperture),
      pixel: uniform(0.001),
      bokeh: uniform(bokeh),
      halo: uniform(halo),
      brightness: uniform(brightness),
      drift: uniform(0),
      time: uniform(0),
    }
    super(geometry, createBokehMaterial(uniforms))
    this.frustumCulled = false
    this.uniforms = uniforms
    this.max = max
    this.dA = dA
    this.dB = dB
    this.dC = dC
    this.params = {
      max,
      rate: 1000,
      lifeMin: 1.5,
      lifeMax: 8,
      speed: 4,
      cone: 0.9,
      gravity: 9,
      bounce: 0.6,
      friction: 0.95,
      inherit: 0.25,
      size: 0.045,
      twinkle: 0.7,
      twinkleRate: 9,
      ...rest,
    }
    this.pos = new Float32Array(max * 3)
    this.vel = new Float32Array(max * 3)
    this.age = new Float32Array(max)
    this.life = new Float32Array(max) // 0 while the slot is free
    this.phase = new Float32Array(max)
    this.flicker = new Float32Array(max)
    this.radius = new Float32Array(max)
    this.setColors(colors)
  }

  setColors(stops) {
    this.gradient = stops.map((c) => new Color(c))
  }

  colorAt(t, out = new Color()) {
    const g = this.gradient
    const f = t * (g.length - 1)
    const i = Math.min(g.length - 2, Math.floor(f))
    return g.length === 1 ? out.copy(g[0]) : out.lerpColors(g[i], g[i + 1], f - i)
  }

  spawn(i, at, carried) {
    const p = this.params
    const tilt = Math.acos(1 - Math.random() * (1 - Math.cos(p.cone))),
      turn = Math.random() * Math.PI * 2,
      speed = p.speed * (0.4 + 0.8 * Math.random())
    at.toArray(this.pos, i * 3)
    this.vel[i * 3] = Math.sin(tilt) * Math.cos(turn) * speed + carried.x * p.inherit
    this.vel[i * 3 + 1] = Math.cos(tilt) * speed + carried.y * p.inherit
    this.vel[i * 3 + 2] = Math.sin(tilt) * Math.sin(turn) * speed + carried.z * p.inherit
    this.age[i] = 0
    this.life[i] = p.lifeMin + Math.random() * (p.lifeMax - p.lifeMin)
    this.phase[i] = Math.random() * Math.PI * 2
    this.flicker[i] = 0.5 + Math.random()
    this.radius[i] = p.size * (0.5 + Math.random() * Math.random() * 1.5)
    this.colorAt(Math.random(), dummyColor)
    dummyColor.toArray(this.dC.array, i * 3)
  }

  freeSlot() {
    for (let tries = 0; tries < this.max; tries++) {
      const i = (this.cursor + tries) % this.max
      if (this.life[i] === 0) {
        this.cursor = i + 1
        return i
      }
    }
    return -1
  }

  // Throws `count` particles out from `at` in every direction.
  burst(at, count, speed) {
    const none = dummyVa.set(0, 0, 0)
    for (let k = 0; k < count; k++) {
      const i = this.freeSlot()
      if (i < 0) break
      this.spawn(i, at, none)
      const up = 2 * Math.random() - 1,
        turn = Math.random() * Math.PI * 2,
        flat = Math.sqrt(1 - up * up),
        s = speed * (0.2 + 0.8 * Math.cbrt(Math.random()))
      this.vel[i * 3] = flat * Math.cos(turn) * s
      this.vel[i * 3 + 1] = up * s
      this.vel[i * 3 + 2] = flat * Math.sin(turn) * s
    }
  }

  // Call once per frame, after the camera and `origin` have moved.
  update(dt, camera, pixelsHigh, seconds) {
    dt = Math.min(dt, 0.05)
    const p = this.params
    if (!this.started) {
      this.last.copy(this.origin)
      this.started = true
    }
    const carried = dummyVa.subVectors(this.origin, this.last).divideScalar(dt || 1)

    // emit, spread along the way the emitter has just moved
    this.carry += p.rate * dt
    const n = Math.floor(this.carry)
    this.carry -= n
    const at = dummyVb
    for (let k = 0; k < n; k++) {
      const slot = this.freeSlot()
      if (slot < 0) break
      this.spawn(slot, at.lerpVectors(this.last, this.origin, (k + 1) / n), carried)
    }
    this.last.copy(this.origin)

    const A = this.dA.array,
      B = this.dB.array

    for (let i = 0; i < this.max; i++) {
      const i3 = i * 3
      const i4 = i * 4

      if (this.life[i] === 0) {
        A[i4 + 3] = 0
        B[i4] = 0
        continue
      }
      this.age[i] += dt
      const u = this.age[i] / this.life[i]
      if (u >= 1) {
        this.life[i] = 0
        A[i4 + 3] = 0
        B[i4] = 0
        continue
      }
      let vy = this.vel[i3 + 1] - p.gravity * dt
      let vx = this.vel[i3],
        vz = this.vel[i3 + 2]

      const r = this.radius[i] * (1 - u)
      A[i4 + 3] = r

      let y = this.pos[i3 + 1] + vy * dt
      if (y < r) {
        y = r
        vy = -vy * p.bounce
        if (vy < 0.4) vy = 0
        vx *= p.friction
        vz *= p.friction
      }
      this.vel[i3] = vx
      this.vel[i3 + 1] = vy
      this.vel[i3 + 2] = vz
      const x = (this.pos[i3] += vx * dt),
        z = (this.pos[i3 + 2] += vz * dt)
      this.pos[i3 + 1] = y
      A[i4] = x
      A[i4 + 1] = y
      A[i4 + 2] = z

      // lights up at once, fades towards the end, and flickers throughout
      const fade = Math.min(1, this.age[i] / 0.06) * Math.pow(1 - u, 1.5)
      const spark = 0.5 + 0.5 * Math.sin(seconds * p.twinkleRate * this.flicker[i] + this.phase[i])
      B[i4] = fade * (1 - p.twinkle + p.twinkle * 2 * spark * spark * spark)
    }
    this.dA.needsUpdate = true
    this.dB.needsUpdate = true
    this.dC.needsUpdate = true

    this.uniforms.time.value = seconds
    this.uniforms.pixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / pixelsHigh
  }
}

// ---------------------------------------------------------------- sketch

const look = {
  fov: 24,
  height: 2, // how high above the floor the emitter moves
  follow: 10, // how quickly it catches up with the pointer
}

const lens = {
  bloomStrength: 0.5,
  bloomRadius: 0.4,
  bloomTreshold: 0,
  pale: 0.3,
  exposure: 1.15,
}

const palette = ["#ff2a6d", "#ff9e3d", "#fff275", "#4fd8ff"]

const floor = {
  bump: 0.5, // how far the normal map bends the reflection
  metal: 1, // how much the metalness map decides how strong the reflection is (0: the same everywhere)
  tile: 4, // world size of one repeat of the maps
}

const sketch = async () => {
  let width = innerWidth
  let height = innerHeight
  const pixelRatio = 0.25

  const surface = document.createElement("canvas")
  document.body.append(surface)
  const renderer = new WebGPURenderer({ canvas: surface, antialias: false })
  renderer.setPixelRatio(pixelRatio)
  renderer.setSize(width, height)
  renderer.setClearColor(new Color(0x000000), 1)
  renderer.toneMapping = NoToneMapping
  await renderer.init()

  const camera = new PerspectiveCamera(look.fov, width / height, 0.5, 400)
  camera.position.set(0, 20, 30)
  const controls = new OrbitControls(camera, surface)
  controls.target.set(0, 1, 0)
  controls.enableDamping = true
  controls.maxPolarAngle = Math.PI / 2 - 0.02 // stay above the floor
  controls.minDistance = 2
  controls.maxDistance = 60
  controls.update()

  const loader = new TextureLoader()
  loader.setCrossOrigin("anonymous")
  const normalMap = loader.load(TEXTURE_BASE + "terrain-normal.webp", (map) => {
    map.wrapS = map.wrapT = RepeatWrapping
  })
  const metalnessMap = loader.load(TEXTURE_BASE + "terrain-metalness.webp", (map) => {
    map.wrapS = map.wrapT = RepeatWrapping
  })

  const scene = new Scene()
  const below = new Scene() // the reflection: drawn on its own, smaller, and added
  const emitter = new ParticleEmitter({ colors: palette })
  const reflection = new BokehParticlesReflection(emitter)
  emitter.origin.set(0, look.height, 0)
  scene.add(emitter)
  below.add(reflection)

  // The emitter goes where the pointer is, on a horizontal plane at its height.
  const raycaster = new Raycaster()
  const plane = new Plane(new Vector3(0, 1, 0), -look.height)
  const goal = emitter.origin.clone()
  const hit = new Vector3()
  const ndc = new Vector2()
  surface.addEventListener("pointermove", (e) => {
    const box = surface.getBoundingClientRect()
    ndc.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2)
    raycaster.setFromCamera(ndc, camera)
    plane.constant = -look.height
    // a ray towards the horizon lands far away: keep it within reach
    if (raycaster.ray.intersectPlane(plane, hit) && hit.length() < 30) goal.copy(hit)
  })

  // A click (not an orbit drag) sets off a burst at the emitter.
  const burst = { count: 800, speed: 9 }
  const press = new Vector2()
  surface.addEventListener("pointerdown", (e) => press.set(e.clientX, e.clientY))
  surface.addEventListener("pointerup", (e) => {
    if (e.button === 0 && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) {
      emitter.burst(emitter.origin, burst.count, burst.speed)
    }
  })

  let paused = false
  addEventListener("keydown", (e) => {
    if (e.code !== "Space" || e.repeat) return
    e.preventDefault()
    paused = !paused
  })

  const wide = uniform(width / height)
  const tanHalf = uniform(Math.tan((look.fov * Math.PI) / 360))
  // the camera nodes of TSL see the full-screen quad's camera here, so the scene camera is passed by hand
  const eye = uniform(new Vector3())
  const eyeToWorld = uniform(new Matrix4())
  const worldToEye = uniform(new Matrix4())
  const u = {
    exposure: uniform(lens.exposure),
    pale: uniform(lens.pale),
    bump: uniform(floor.bump),
    metal: uniform(floor.metal),
    tile: uniform(floor.tile),
  }

  const pipeline = new RenderPipeline(renderer)
  const compose = () => {
    const picture = pass(scene, camera)
    const reflected = pass(below, camera)
    reflected.setResolutionScale(reflection.resolution)
    const above = picture.getTextureNode("output"),
      under = reflected.getTextureNode("output")
    // where the floor is under each pixel: the maps are read there, and bend and weigh what is reflected
    const sight = vec2(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2))) // screenUV runs down in WebGPU
    const ray = eyeToWorld.mul(vec4(sight.x.mul(wide).mul(tanHalf), sight.y.mul(tanHalf), -1, 0)).xyz
    const landing = eye.add(ray.mul(eye.y.div(ray.y.negate().max(1e-3))))
    const onFloor = vec2(landing.x, landing.z.negate()).div(u.tile)
    const tilt = texture(normalMap, onFloor).xy.mul(2).sub(1)
    const bend = worldToEye.mul(vec4(tilt.x, 0, tilt.y.negate(), 0)).xy.mul(vec2(1, -1)).mul(u.bump).mul(0.3)
    // the metalness map sits in a narrow band of greys, so it is stretched over the whole range
    const shiny = mix(float(1), smoothstep(0.0, 0.5, texture(metalnessMap, onFloor).r), u.metal)
    const reflect = (at) => under.sample(at.add(bend)).mul(shiny)
    const drawn = { sample: (at) => above.sample(at).add(reflect(at)) }
    const glow = bloom(above.add(reflect(screenUV)), lens.bloomStrength, lens.bloomRadius, lens.bloomTreshold)
    pipeline.outputNode = Fn(() => {
      let rgb = vec3(drawn.sample(screenUV))
      rgb = rgb.add(glow.rgb)
      // each colour saturates on its own, as film does, mixed with a version that keeps the colour
      const each = float(1).sub(exp(rgb.mul(u.exposure).negate()))
      const most = rgb.r.max(rgb.g).max(rgb.b).max(1e-5)
      const kept = rgb.div(most).mul(float(1).sub(exp(most.mul(u.exposure).negate())))
      rgb = mix(kept, each, u.pale)
      return vec4(rgb, 1)
    })()
    pipeline.needsUpdate = true
  }
  compose()

  const refresh = () => {
    u.exposure.value = lens.exposure
    u.pale.value = lens.pale
  }

  const pane = new Pane({ title: "debug", expanded: innerWidth >= 700 })
  const p = emitter.params
  const parts = pane.addFolder({ title: "particles", expanded: false })
  parts.addBinding(p, "rate", { label: "per second", min: 0, max: 2000, step: 1 })
  parts.addBinding(p, "lifeMin", { min: 0.1, max: 10, step: 0.1 })
  parts.addBinding(p, "lifeMax", { min: 0.1, max: 10, step: 0.1 })
  parts.addBinding(p, "speed", { min: 0, max: 12, step: 0.1 })
  parts.addBinding(p, "cone", { label: "spray angle", min: 0, max: Math.PI, step: 0.01 })
  parts.addBinding(p, "gravity", { min: 0, max: 30, step: 0.1 })
  parts.addBinding(p, "bounce", { min: 0, max: 1, step: 0.01 })
  parts.addBinding(p, "friction", { min: 0, max: 1, step: 0.01 })
  parts.addBinding(p, "inherit", { label: "carry the pointer's movement", min: 0, max: 1.5, step: 0.01 })
  parts.addBinding(p, "size", { min: 0.01, max: 0.15, step: 0.001 })
  parts.addBinding(p, "twinkle", { min: 0, max: 1, step: 0.01 })
  parts.addBinding(p, "twinkleRate", { min: 0, max: 30, step: 0.1 })
  parts.addBinding(burst, "count", { label: "click burst: particles", min: 0, max: 4000, step: 10 })
  parts.addBinding(burst, "speed", { label: "click burst: speed", min: 0, max: 30, step: 0.1 })
  parts.addBinding(look, "height", { label: "emitter height", min: 0, max: 6, step: 0.05 })
  parts.addBinding(look, "follow", { label: "pointer: how fast it follows", min: 1, max: 40, step: 0.5 })

  const colours = pane.addFolder({ title: "colours", expanded: false })
  palette.forEach((_, i) => {
    colours.addBinding(palette, i, { label: `${i + 1}` }).on("change", () => emitter.setColors(palette))
  })
  colours.addButton({ title: "Random" }).on("click", () => {
    palette.forEach((_, i) => {
      palette[i] = "#" + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0")
    })
    emitter.setColors(palette)
    colours.refresh()
  })

  const bokehFolder = pane.addFolder({ title: "bokeh", expanded: false })
  bokehFolder.addBinding(emitter.uniforms.aperture, "value", { label: "strength", min: 0, max: 0.15, step: 0.001 })
  bokehFolder.addBinding(emitter.uniforms.bokeh, "value", { label: "edge", min: 0, max: 2, step: 0.01 })
  bokehFolder.addBinding(emitter.uniforms.halo, "value", { label: "halo", min: 0, max: 2, step: 0.01 })
  bokehFolder.addBinding(emitter.uniforms.brightness, "value", { label: "brightness", min: 0, max: 4, step: 0.01 })

  const lensFolder = pane.addFolder({ title: "reflections", expanded: false })
  lensFolder.addBinding(reflection.uniforms.mirror, "value", { label: "mirror", min: 0, max: 1, step: 0.01 })
  lensFolder.addBinding(reflection.uniforms.rough, "value", { label: "roughness", min: 0, max: 0.6, step: 0.005 })
  lensFolder.addBinding(reflection.uniforms.deep, "value", { label: "dimming", min: 0, max: 1, step: 0.01 })
  lensFolder.addBinding(u.bump, "value", { label: "normal strength", min: 0, max: 6, step: 0.01 })
  lensFolder.addBinding(u.metal, "value", { label: "metalness strength", min: 0, max: 1, step: 0.01 })
  lensFolder.addBinding(u.tile, "value", { label: "tile", min: 1, max: 40, step: 0.1 })

  const film = pane.addFolder({ title: "postprocessing", expanded: false })
  const finished = (ev) => ev.last && compose()
  film.addBinding(lens, "bloomStrength", { min: 0, max: 2, step: 0.01 }).on("change", finished)
  film.addBinding(lens, "bloomRadius", { min: 0, max: 1, step: 0.01 }).on("change", finished)
  film.addBinding(lens, "bloomTreshold", { min: 0, max: 1, step: 0.01 }).on("change", finished)
  film.addBinding(lens, "exposure", { min: 0.3, max: 4, step: 0.01 }).on("change", refresh)
  film.addBinding(lens, "pale", { min: 0, max: 1, step: 0.01 }).on("change", refresh)

  let seconds = 0
  let focused = false
  const forward = new Vector3()
  const render = (dt) => {
    const live = paused ? 0 : dt
    seconds += live
    wide.value = width / height
    tanHalf.value = Math.tan((camera.fov * Math.PI) / 360)

    controls.update()
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    eye.value.copy(camera.position)
    eyeToWorld.value.copy(camera.matrixWorld)
    worldToEye.value.copy(camera.matrixWorldInverse)

    goal.y = look.height
    emitter.origin.lerp(goal, 1 - Math.exp(-look.follow * dt))

    // the focus stays on the emitter
    camera.getWorldDirection(forward)
    const depth = hit.copy(emitter.origin).sub(camera.position).dot(forward)
    const focus = emitter.uniforms.focus
    focus.value = focused ? focus.value + (depth - focus.value) * (1 - Math.exp(-5 * dt)) : depth
    focused = true

    emitter.update(live, camera, height * pixelRatio, seconds)
    reflection.update(camera, height * pixelRatio)
    pipeline.render()
  }

  addEventListener("resize", () => {
    width = innerWidth
    height = innerHeight
    renderer.setSize(width, height)
  })

  let last = performance.now()
  const tick = (now) => {
    requestAnimationFrame(tick)
    const dt = Math.min(now - last, 100) / 1000
    last = now
    render(dt)
  }
  requestAnimationFrame(tick)
}

sketch()
