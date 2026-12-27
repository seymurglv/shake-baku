// Films the globe frame by frame into an MP4, for a picture that does not depend on the speed of the computer.
// node render/film.cjs preview|high|ultra out.mp4 [from] [to]      needs Playwright with Chromium, and ffmpeg
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path')
const { spawn, spawnSync } = require('child_process')

// Size of the picture, frames for a second, quality of the encoder.
const FINE = { preview: [720, 30, 22], high: [1440, 60, 17], ultra: [2160, 60, 15] }
const [preset = 'preview', out = 'film.mp4', from = 0, to = 22] = process.argv.slice(2)
const [size, rate, crf] = FINE[preset]
const wish = process.env.WISH ?? 'Yeni iliniz mübarək!', workers = +process.env.WORKERS || 4
const web = path.join(__dirname, '../web'), STEP = 1 / 60

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' }
const server = http.createServer((ask, answer) => {
  const file = path.join(web, path.normalize(new URL(ask.url, 'http://x').pathname).replace(/\/$/, '/index.html'))
  if (!fs.existsSync(file)) return answer.writeHead(404).end()
  answer.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' }).end(fs.readFileSync(file))
}).listen(0)

// Every worker plays the whole film but keeps only its own part. The snow on the roofs whitens over the pictures drawn,
// so a worker draws WARM frames before its first one: then the frames are the same however many workers there are.
const WARM = 60
async function part(i, first, last) {
  const file = `${out}.${i}.mp4`
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--enable-unsafe-swiftshader', ...(process.env.GPU ? [] : ['--use-angle=swiftshader'])] })
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.goto(`http://localhost:${server.address().port}/?still&quality=${preset}#${encodeURIComponent(wish)}`)
  await page.waitForSelector('body.ready')
  await page.evaluate(() => { const { exports, app } = blood; for (let i = 0; i < 60; i++) exports.app_step(app, 1 / 60); exports.app_film(app, 1) })
  const encoder = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'mjpeg', '-framerate', rate, '-i', '-', '-c:v', 'libx264',
    '-preset', 'medium', '-crf', crf, '-pix_fmt', 'yuv420p', '-threads', '1', file], { stdio: ['pipe', 'inherit', 'inherit'] })
  let steps = 0
  for (let frame = Math.max(first - WARM, 0); frame < last; frame++) {
    const wanted = Math.round(frame / rate / STEP)
    const jpeg = await page.evaluate(([n, dt]) => {
      const { exports, app } = blood
      for (let i = 0; i < n; i++) exports.app_step(app, dt)
      exports.app_draw(app)
      return document.getElementById('globe').toDataURL('image/jpeg', .97)
    }, [wanted - steps, STEP])
    steps = wanted
    if (frame < first) continue
    if (!encoder.stdin.write(Buffer.from(jpeg.slice(23), 'base64'))) await new Promise(go => encoder.stdin.once('drain', go))
    if ((frame - first) % 20 === 0) console.log(`part ${i}: ${frame - first} of ${last - first}`)
  }
  encoder.stdin.end()
  await new Promise(go => encoder.once('close', go))
  await browser.close()
  return file
}

;(async () => {
  const first = Math.round(from * rate), count = Math.round(to * rate) - first
  const files = await Promise.all([...Array(workers).keys()].map(i =>
    part(i, first + Math.round(count * i / workers), first + Math.round(count * (i + 1) / workers))))
  server.close()
  const list = `${out}.txt`
  fs.writeFileSync(list, files.map(f => `file '${path.resolve(f)}'`).join('\n'))
  spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', out], { stdio: 'inherit' })
  for (const f of [...files, list]) fs.unlinkSync(f)
  console.log(out)
})()
