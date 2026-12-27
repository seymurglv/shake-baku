// Starts the program written in Blood and answers its calls to WebGL. Everything else happens in globe.wasm.
const find = id => document.getElementById(id)
const canvas = find('globe'), words = find('words'), hint = find('hint')
const fail = error => {
  document.body.classList.add('failed')
  hint.textContent = 'This browser cannot show the globe. It needs WebGL 2 and WebAssembly.'
  throw error
}
const gl = canvas.getContext('webgl2', { antialias: true, alpha: false }) ?? fail(new Error('no WebGL 2'))
const things = [null]
const keep = thing => things.push(thing) - 1
const paper = document.createElement('canvas')
let exports, program, caret = false

const floats = (at, n) => new Float32Array(exports.memory.buffer, at >>> 0, n)
const bytes = (at, n) => new Uint8Array(exports.memory.buffer, at >>> 0, n)
const text = (at, n) => new TextDecoder().decode(bytes(at, n))

function shader(type, source) {
  const s = gl.createShader(type)
  gl.shaderSource(s, source)
  gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + source.slice(0, 200))
  return s
}

// Where a program keeps a value; asking WebGL every time is slow.
function place(name, n) {
  const key = text(name, n)
  if (!program.places.has(key)) program.places.set(key, gl.getUniformLocation(program.it, key))
  return program.places.get(key)
}

function image(width, height, channels, at, n) {
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  const [inner, format] = channels === 1 ? [gl.R8, gl.RED] : [gl.RGBA8, gl.RGBA]
  gl.texImage2D(gl.TEXTURE_2D, 0, inner, width, height, 0, format, gl.UNSIGNED_BYTE, bytes(at, n))
}

function soft() {
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE)
  for (const way of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, way, gl.LINEAR)
}

const env = {
  gl_program(v, vn, f, fn) {
    const p = gl.createProgram()
    gl.attachShader(p, shader(gl.VERTEX_SHADER, text(v, vn)))
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, text(f, fn)))
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p))
    return keep({ it: p, places: new Map() })
  },
  gl_mesh(v, vn, f, fn, l, ln) {
    const layout = [...bytes(l, ln)], stride = layout.reduce((a, b) => a + b) * 4
    const mesh = { array: gl.createVertexArray(), data: gl.createBuffer(), count: fn, stride }
    gl.bindVertexArray(mesh.array)
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.data)
    gl.bufferData(gl.ARRAY_BUFFER, floats(v, vn), gl.STATIC_DRAW)
    let from = 0
    layout.forEach((size, i) => {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, from)
      from += size * 4
    })
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(exports.memory.buffer, f >>> 0, fn), gl.STATIC_DRAW)
    return keep(mesh)
  },
  gl_points(id, v, vn) {
    const mesh = things[id]
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.data)
    gl.bufferData(gl.ARRAY_BUFFER, floats(v, vn), gl.STREAM_DRAW)
    mesh.points = vn * 4 / mesh.stride
  },
  gl_draw(id) {
    const mesh = things[id]
    gl.bindVertexArray(mesh.array)
    if (mesh.points) gl.drawArrays(gl.POINTS, 0, mesh.points)
    else gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0)
  },
  gl_texture(width, height, channels, at, n) {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    image(width, height, channels, at, n)
    soft()
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
    return keep({ texture })
  },
  gl_repaint(id, width, height, channels, at, n) {
    gl.bindTexture(gl.TEXTURE_2D, things[id].texture)
    image(width, height, channels, at, n)
  },
  gl_numbers(id, size, at, n) {
    gl.bindTexture(gl.TEXTURE_2D, things[id].texture)
    for (const way of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, way, gl.NEAREST)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, size, size, 0, gl.RGBA, gl.FLOAT, floats(at, n))
  },
  gl_letters(id, at, n, faint) {
    const line = text(at, n), wide = 4096, high = 256
    paper.width = wide
    paper.height = high
    const pen = paper.getContext('2d')
    pen.fillRect(0, 0, wide, high)
    pen.fillStyle = faint ? '#500' : '#f00'
    pen.strokeStyle = faint ? '#050' : '#0f0'
    pen.lineWidth = 13
    pen.lineJoin = 'round'
    pen.globalCompositeOperation = 'lighter'
    pen.textAlign = 'center'
    pen.textBaseline = 'alphabetic'
    let size = 208
    const font = () => { pen.font = `700 ${size}px "Alegreya", serif` }
    font()
    size *= Math.min(1, wide * .92 / Math.max(1, pen.measureText(line).width))
    font()
    const base = high / 2 + size * .30
    pen.strokeText(line, wide / 2, base)
    pen.fillText(line, wide / 2, base)
    if (caret) pen.fillRect(wide / 2 + (faint ? -pen.measureText(line).width / 2 - 36 : pen.measureText(line).width / 2 + 12), base - size * .68, 12, size * .86)
    gl.bindTexture(gl.TEXTURE_2D, things[id].texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, paper)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    return pen.measureText(line).width / wide
  },
  gl_target(width, height, smooth) {
    const t = { width, height, texture: gl.createTexture(), frame: gl.createFramebuffer(), buffers: [] }
    gl.bindTexture(gl.TEXTURE_2D, t.texture)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height)
    soft()
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.texture, 0)
    if (smooth) {
      t.rough = gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.rough)
      for (const [format, place] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
        const b = gl.createRenderbuffer()
        gl.bindRenderbuffer(gl.RENDERBUFFER, b)
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, format, width, height)
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, place, gl.RENDERBUFFER, b)
        t.buffers.push(b)
      }
    }
    return keep(t)
  },
  gl_drop_target(id) {
    const t = things[id]
    gl.deleteTexture(t.texture)
    gl.deleteFramebuffer(t.frame)
    if (t.rough) gl.deleteFramebuffer(t.rough)
    t.buffers.forEach(b => gl.deleteRenderbuffer(b))
    things[id] = null
  },
  gl_into(id, width, height) {
    const t = things[id]
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.rough ?? t.frame : null)
    gl.viewport(0, 0, width, height)
    gl.depthMask(true)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
  },
  gl_settle(id) {
    const t = things[id]
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.rough)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.frame)
    gl.blitFramebuffer(0, 0, t.width, t.height, 0, 0, t.width, t.height, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT])
  },
  gl_use(id) { gl.useProgram((program = things[id]).it) },
  gl_set(name, nn, v, vn) {
    const at = place(name, nn), value = floats(v, vn)
    if (vn === 16) gl.uniformMatrix4fv(at, false, value)
    else gl[`uniform${vn > 4 ? 2 : vn}fv`](at, value)
  },
  gl_bind(name, nn, slot, id) {
    gl.activeTexture(gl.TEXTURE0 + slot)
    gl.bindTexture(gl.TEXTURE_2D, things[id].texture)
    gl.uniform1i(place(name, nn), slot)
  },
  gl_blend(on) {
    gl[on ? 'enable' : 'disable'](gl.BLEND)
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA)
    gl.depthMask(!on)
  },
  gl_depth(on) { gl[on ? 'enable' : 'disable'](gl.DEPTH_TEST) },
}

const query = new URLSearchParams(location.search)
const coarse = matchMedia('(pointer: coarse)').matches
// How fine the picture is: flakes, pixels for one of the screen, and the most pixels along a side of the inside of the ball.
const FINE = { preview: [30000, 1, 1024], high: [60000, 2, 1792], ultra: [100000, 3, 2880] }
const [many, sharpest, most] = FINE[query.get('quality')] ?? [coarse ? 24000 : 60000, 2, 1792]
const FLAKES = Math.min(Math.max(+query.get('flakes') || many, 1000), 200000)
const less = matchMedia('(prefers-reduced-motion: reduce)')

const [module] = await Promise.all([
  WebAssembly.instantiateStreaming(fetch('globe.wasm'), { env }),
  document.fonts.load('700 104px "Alegreya"', 'Aə').catch(() => {}),
]).catch(fail)
exports = module.instance.exports
exports.__wasm_call_ctors?.()

// The arrays live in the program's memory; a pair is an address and a length.
const array = (i, unit) => {
  const n = exports.globe_bytes(i, FLAKES), at = exports.blood_alloc(n, 16)
  bytes(at, n).fill(0)
  return [at, unit ? n / unit : 1]
}
const world = array(0), flakes = array(1, 4), field = array(2, 4), next = array(3, 4), work = array(4, 4)
const roofs = array(5, 4), piles = array(6, 4), bay = array(7, 4), fire = array(8, 4), picture = array(9, 1)
const sheet = array(10, 4), spray = array(11, 4), hangs = array(12, 4)
const send = exports.blood_alloc(4096, 16), back = exports.blood_alloc(256, 16)
exports.globe_open(...world, ...flakes, ...roofs, ...piles, ...bay, ...fire, ...picture)

// Slow devices get fewer pixels first and fewer flakes after that.
const SHARP = [2, 1.5, 1.25, 1, .8], MANY = [1, 1, .6, .6, .35]
let level = 0
const step = dt => exports.globe_step(...world, ...flakes, ...field, ...next, ...work, ...roofs, ...piles, ...bay, ...fire, ...spray, ...hangs, dt, less.matches)
const draw = () => {
  const scale = Math.min(devicePixelRatio, sharpest, level ? SHARP[level] : 9)
  const width = Math.round(canvas.clientWidth * scale), height = Math.round(canvas.clientHeight * scale)
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
  exports.globe_draw(...world, ...flakes, ...field, ...piles, ...bay, ...fire, ...spray, ...hangs, ...sheet, ...picture, width, height, most)
}

// The inscription. It lives in the address after #, which browsers never send to a server.
const clean = raw => {
  const { written } = new TextEncoder().encodeInto(raw, bytes(send, 4096))
  return text(back, exports.globe_greeting(send, written, back, 256))
}
const engrave = () => {
  const line = clean(words.value), focus = document.activeElement === words
  caret = focus && (less.matches || Date.now() % 1000 < 550)
  const { written } = new TextEncoder().encodeInto(line || 'Write a wish here', bytes(send, 4096))
  exports.globe_letters(...world, send, written, !line, focus ? 1 : 0)
}
const read = () => {
  let raw = ''
  try { raw = decodeURIComponent(location.hash.slice(1)) } catch {}
  words.value = clean(raw)
  engrave()
}
words.addEventListener('input', () => {
  const line = clean(words.value)
  history.replaceState(null, '', line ? '#' + encodeURIComponent(line) : location.pathname + location.search)
  engrave()
})
words.addEventListener('focus', engrave)
words.addEventListener('blur', () => { words.value = clean(words.value); engrave() })
words.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') canvas.focus({ preventScroll: true }) })
setInterval(() => { if (document.activeElement === words) engrave() }, 250)
addEventListener('hashchange', read)
read()

const link = find('link')
link.addEventListener('click', async () => {
  const say = line => { link.textContent = line; setTimeout(() => { link.textContent = 'Copy link' }, 1800) }
  try {
    await navigator.clipboard.writeText(location.href)
    say('Link copied')
  } catch {
    if (navigator.share) navigator.share({ title: document.title, url: location.href }).catch(() => {})
    else say('Copy it from the address bar')
  }
})

// The hand.
const known = () => document.body.classList.add('known')
const spot = e => {
  const box = canvas.getBoundingClientRect()
  return [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height, box.width / box.height]
}
let finger = null, tapped = false
// Two fingers come closer and look around; the first one lets go of the globe.
const fingers = new Map()
const pinch = () => {
  const [a, b] = fingers.values(), box = canvas.getBoundingClientRect()
  return [(a.x + b.x) / 2 / box.width, (a.y + b.y) / 2 / box.height, Math.hypot(a.x - b.x, a.y - b.y)]
}
const near = (x, y, by, dx = 0, dy = 0) => document.body.classList.toggle('near', !!exports.globe_near(...world, x, y, by, dx, dy))
const touch = e => {
  if (e.pointerType !== 'touch') return false
  if (e.type === 'pointerup' || e.type === 'pointercancel') { const two = fingers.size > 1; fingers.delete(e.pointerId); return two }
  if (e.type === 'pointerdown') fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (fingers.size !== 2 || !fingers.has(e.pointerId)) return fingers.size > 1
  if (finger !== null) { exports.globe_release(...world); finger = null; tapped = false }
  const old = pinch()
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  const now = pinch()
  near(now[0], now[1], Math.log2(now[2] / old[2]) || 0, now[0] - old[0], now[1] - old[1])
  return true
}
canvas.addEventListener('wheel', e => {
  e.preventDefault()
  const [x, y] = spot(e)
  near(x, y, -e.deltaY * (e.deltaMode ? 16 : 1) * (e.ctrlKey ? .012 : .0028))
}, { passive: false })
canvas.addEventListener('pointerdown', e => {
  if (touch(e)) return
  if (finger !== null || e.button) return
  tapped = false
  if (!exports.globe_press(...world, ...spot(e))) return
  finger = e.pointerId
  canvas.setPointerCapture(finger)
  canvas.style.cursor = 'grabbing'
})
canvas.addEventListener('pointermove', e => {
  if (touch(e)) return
  if (finger !== null && e.pointerId !== finger) return
  for (const one of e.getCoalescedEvents?.() ?? [e]) exports.globe_move(...world, ...spot(one))
  if (finger === null) canvas.style.cursor = exports.globe_over(...world, ...spot(e)) ? 'grab' : ''
})
const letGo = e => {
  if (touch(e)) return
  if (e.pointerId !== finger) return
  finger = null
  canvas.style.cursor = ''
  tapped = exports.globe_release(...world) === 2
  if (!tapped) known()
}
canvas.addEventListener('pointerup', letGo)
canvas.addEventListener('pointercancel', letGo)
canvas.addEventListener('click', () => { if (tapped) words.focus({ preventScroll: true }) })

canvas.addEventListener('keydown', e => {
  if (filmed() && !e.metaKey && !e.ctrlKey) play(false)
  else if (e.key === 'f') play(true)
  const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
  if (way && e.shiftKey) exports.globe_blow(...world, way[0], -way[1])
  else if (way) exports.globe_knock(...world, way[0] * 3.5, Math.abs(way[1]) * 3.5)
  else if (e.key === ' ' && !e.repeat) for (let i = 0; i < 6; i++) setTimeout(() => exports.globe_knock(...world, i % 2 ? -5 : 5, 1.5), i * 110)
  else if (e.key === '+' || e.key === '=') near(.5, .5, .5)
  else if (e.key === '-') near(.5, .5, -.5)
  else if (e.key === 'Escape' || e.key === '0') near(.5, .5, -9)
  else return
  e.preventDefault()
  known()
})

// The phone itself. iPhones ask for permission, and only after a tap.
const feel = find('feel')
const moved = e => {
  const a = e.acceleration
  if (!a || a.x === null) return
  feel.hidden = true
  if (Math.hypot(a.x, a.y) < 2.5) return
  const turn = (screen.orientation?.angle ?? 0) * Math.PI / 180, k = Math.min(e.interval / 1000 || 1 / 60, .05) * -.6
  exports.globe_knock(...world, (a.x * Math.cos(turn) + a.y * Math.sin(turn)) * k, (a.y * Math.cos(turn) - a.x * Math.sin(turn)) * k)
  known()
}
if (typeof DeviceMotionEvent !== 'undefined' && matchMedia('(pointer: coarse)').matches) {
  addEventListener('devicemotion', moved)
  feel.hidden = !DeviceMotionEvent.requestPermission
  feel.addEventListener('click', async () => {
    await DeviceMotionEvent.requestPermission().catch(() => {})
    addEventListener('devicemotion', moved)
    feel.hidden = true
  })
}

// The film: 22 seconds around the globe. Any touch or key ends it.
const film = find('film')
const play = on => exports.globe_film(...world, on ? 1 : 0)
const filmed = () => exports.globe_filmed(...world) >= 0
film.addEventListener('click', () => { play(!filmed()); known(); canvas.focus({ preventScroll: true }) })

canvas.addEventListener('webglcontextlost', e => e.preventDefault())
canvas.addEventListener('webglcontextrestored', () => location.reload())

const speed = find('speed')
let spent = 0, steps = 0, before = 0, told = 0
function frame(now) {
  requestAnimationFrame(frame)
  if (gl.isContextLost()) return
  const between = before ? (now - before) / 1000 : 0
  before = now
  const wanted = exports.globe_watch(...world, between)
  if (wanted !== level) {
    level = wanted
    flakes[1] = Math.floor(FLAKES * MANY[level]) * 4
    exports.globe_recount(...flakes, ...piles)
  }
  document.body.classList.toggle('filmed', filmed())
  const start = performance.now()
  if (between) step(Math.min(between, 1 / 30))
  spent += performance.now() - start
  steps++
  draw()
  if (now - told > 1000) {
    speed.textContent = `${(flakes[1] / 4).toLocaleString('en')} flakes, moved by Blood in ${(spent / steps).toFixed(1)} ms`
    told = now
    spent = steps = 0
  }
}
if (query.has('still')) window.globe = { step, draw, gl, exports, world, canvas }
else requestAnimationFrame(frame)
document.body.classList.add('ready')
