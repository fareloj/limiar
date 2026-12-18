// Gera os arquivos sintéticos do laboratório. Execute na raiz com Node, Chrome e Windows.
import { mkdir, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'

const folder = resolve('fixtures/media')
await mkdir(folder, { recursive: true })

function createPdf() {
  const page =
    'BT /F1 24 Tf 54 730 Td (Quality inspection) Tj 0 -44 Td (BATCH T19) Tj 0 -36 Td (STATUS: FAILED) Tj ET\n'
  const objects = [
    '<</Type /Catalog /Pages 2 0 R>>',
    '<</Type /Pages /Kids [3 0 R] /Count 1>>',
    '<</Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources <</Font <</F1 4 0 R>>>> /Contents 5 0 R>>',
    '<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>',
    '<</Length ' + Buffer.byteLength(page) + '>>\nstream\n' + page + 'endstream',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((body, i) => {
    const offset = Buffer.byteLength(pdf)
    pdf += i + 1 + ' 0 obj\n' + body + '\nendobj\n'
    return offset
  })
  const index = Buffer.byteLength(pdf)
  pdf += 'xref\n0 6\n0000000000 65535 f \n'
  for (const offset of offsets) pdf += String(offset).padStart(10, '0') + ' 00000 n \n'
  return pdf + 'trailer\n<</Size 6 /Root 1 0 R>>\nstartxref\n' + index + '\n%%EOF\n'
}
await writeFile(resolve(folder, 'inspecao.pdf'), createPdf())

const speechPath = resolve(folder, 'codigo.wav').replaceAll("'", "''")
execFileSync(
  'powershell.exe',
  [
    '-NoLogo',
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    [
      "$ErrorActionPreference = 'Stop'",
      '$voice = New-Object -ComObject SAPI.SpVoice',
      '$stream = New-Object -ComObject SAPI.SpFileStream',
      '$stream.Format.Type = 22',
      "$stream.Open('" + speechPath + "', 3, $false)",
      '$voice.AudioOutputStream = $stream',
      "$null = $voice.Speak('Access code seven two. I repeat, seven two.')",
      '$stream.Close()',
    ].join('\n'),
  ],
  { stdio: 'inherit' },
)

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' })
try {
  const page = await browser.newPage()
  const assets = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 256
    document.body.append(canvas)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('Canvas indisponível')
    ctx.fillStyle = '#f7f9fd'
    ctx.fillRect(0, 0, 384, 256)
    ctx.fillStyle = '#e7751a'
    ctx.beginPath()
    ctx.moveTo(192, 38)
    ctx.lineTo(297, 213)
    ctx.lineTo(87, 213)
    ctx.closePath()
    ctx.fill()
    const png = canvas.toDataURL('image/png').split(',')[1]

    const mediaType = 'video/mp4;codecs=avc1.42001f'
    if (!MediaRecorder.isTypeSupported(mediaType))
      throw Error('O Chrome precisa aceitar gravação MP4 H.264.')
    const stream = canvas.captureStream(20)
    const recorder = new MediaRecorder(stream, { mimeType: mediaType, videoBitsPerSecond: 220000 })
    const chunks = []
    recorder.ondataavailable = (event) => chunks.push(event.data)
    const result = new Promise((done) => {
      recorder.onstop = () => done(new Blob(chunks, { type: 'video/mp4' }))
    })
    const start = performance.now()
    recorder.start()
    await new Promise((done) => {
      const timer = setInterval(() => {
        const time = performance.now() - start
        const x = 28 + 261 * Math.min(1, Math.max(0, (time - 550) / 1600))
        ctx.fillStyle = '#f7f9fd'
        ctx.fillRect(0, 0, 384, 256)
        ctx.strokeStyle = '#8e9ab3'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(24, 198)
        ctx.lineTo(360, 198)
        ctx.stroke()
        ctx.fillStyle = '#255bc7'
        ctx.fillRect(x, 88, 68, 68)
        if (time >= 3100) {
          clearInterval(timer)
          done()
        }
      }, 50)
    })
    recorder.stop()
    const video = await result
    stream.getTracks().forEach((track) => track.stop())
    const mp4 = await new Promise((done, fail) => {
      const reader = new FileReader()
      reader.onload = () => done(String(reader.result).split(',')[1])
      reader.onerror = fail
      reader.readAsDataURL(video)
    })
    return { png, mp4 }
  })
  await writeFile(resolve(folder, 'triangulo.png'), Buffer.from(assets.png, 'base64'))
  await writeFile(resolve(folder, 'quadrado.mp4'), Buffer.from(assets.mp4, 'base64'))
} finally {
  await browser.close()
}
