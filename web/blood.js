// Runs a program written in Blood in a web page. It knows nothing about the program: whatever the program wants from
// the browser, it asks for in the name of an import. `js_call_drawArrays_nnn` calls the method drawArrays of a thing
// with three numbers. The letters say how to read the arguments: n is a number, o a thing, s text, j JSON, k a number
// that comes back when the browser calls, and b, u, f are lists of bytes, whole numbers and floats.

// What Blood holds by number: 0 is nothing, 1 is the window.
const things = [null, globalThis], free = []
let exports, app, busy = false

const list = (Kind, at, n) => new Kind(exports.memory.buffer, at >>> 0, n >>> 0)
const decoder = new TextDecoder(), encoder = new TextEncoder()
const text = (at, n) => decoder.decode(list(Uint8Array, at, n))
const keep = value => {
  if (value === null || value === undefined) return 0
  if (typeof value === 'number' || typeof value === 'boolean') return value
  const id = free.pop() ?? things.length
  things[id] = value
  return id
}
const drop = id => { if (id > 1) { things[id] = null; free.push(id) } }

const read = {
  n: next => next(),
  o: next => things[next()],
  k: next => { const code = next(); return value => tell(code, value) },
  s: next => text(next(), next()),
  j: next => JSON.parse(text(next(), next())),
  b: next => list(Uint8Array, next(), next()),
  u: next => list(Uint32Array, next(), next()),
  f: next => list(Float32Array, next(), next()),
}

const env = {
  js_get: (it, at, n) => keep(things[it][text(at, n)]),
  js_number: (it, at, n) => +things[it][text(at, n)],
  js_put: (it, at, n, value) => { things[it][text(at, n)] = value },
  js_write: (it, at, n, line, m) => { things[it][text(at, n)] = text(line, m) },
  js_text: (it, at, n) => encoder.encodeInto(things[it], list(Uint8Array, at, n)).written,
  js_drop: drop,
}

const call = name => {
  const [, , method, kinds = ''] = name.split('_'), readers = [...kinds].map(kind => read[kind])
  return (it, ...given) => {
    let i = 0
    const next = () => given[i++]
    return keep(things[it][method](...readers.map(reader => reader(next))))
  }
}

// Tells Blood what happened. What a call from Blood itself sets off, such as a change of focus, waits for its end.
function tell(code, value) {
  if (busy) return queueMicrotask(() => tell(code, value))
  const thing = typeof value === 'number' ? 0 : keep(value)
  busy = true
  try { exports.app_event(app, code, thing, thing ? 0 : +value || 0) } finally { busy = false; drop(thing) }
}

try {
  const program = fetch(document.querySelector('link[as=fetch]').href)
  exports = (await WebAssembly.instantiateStreaming(program, { env: new Proxy(env, { get: (own, name) => own[name] ?? call(name) }) })).instance.exports
  exports.__wasm_call_ctors?.()
  const size = exports.app_size()
  app = exports.blood_alloc(size, 16)
  list(Uint8Array, app, size).fill(0)
  globalThis.blood = { exports, app }
  exports.app_open(app)
} catch (error) {
  document.body.classList.add('failed')
  throw error
}
