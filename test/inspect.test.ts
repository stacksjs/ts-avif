import { Buffer } from 'node:buffer'
import { describe, expect, it } from 'bun:test'
import { createZavScanner, decode, encode, inspect, inspectAvif } from '../src'

const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const p of parts) {
    out.set(p, offset)
    offset += p.length
  }
  return out
}

function makeBox(type: string, payload: Uint8Array): Uint8Array {
  const size = 8 + payload.length
  const out = new Uint8Array(size)
  const view = new DataView(out.buffer)
  view.setUint32(0, size)
  for (let i = 0; i < 4; i++)
    out[4 + i] = type.charCodeAt(i)
  out.set(payload, 8)
  return out
}

function makeCleanAvif(): Uint8Array {
  const data = new Uint8Array(8 * 8 * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 30
    data[i + 1] = 150
    data[i + 2] = 220
    data[i + 3] = 255
  }
  return encode({ width: 8, height: 8, data })
}

describe('ts-avif: ISOBMFF inspection, polyglots, and pre-decode scan (Guardian P8.23)', () => {
  const cleanAvif = makeCleanAvif()

  it('validates a clean encoded AVIF with zero trailing or interleaved bytes', () => {
    const info = inspectAvif(cleanAvif)
    expect(info.format).toBe('avif')
    expect(info.validStructure).toBe(true)
    expect(info.structureErrors).toEqual([])
    expect(info.logicalEnd).toBe(cleanAvif.length)
    expect(info.trailingLength).toBe(0)
    expect(info.hasTrailingData).toBe(false)
    expect(info.interleavedLength).toBe(0)
    expect(info.embeddedTypes).toEqual([])
    expect(info.polyglot).toBe(false)
  })

  it('detects crafted AVIF + ZIP and AVIF + HTML/script polyglots before decode', () => {
    const zipBytes = new Uint8Array([0x50, 0x4B, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x00, 0x00])
    const avifZip = concat(cleanAvif, zipBytes)

    const zipInfo = inspect(avifZip)
    expect(zipInfo.format).toBe('avif')
    expect(zipInfo.logicalEnd).toBe(cleanAvif.length)
    expect(zipInfo.trailingLength).toBe(zipBytes.length)
    expect(zipInfo.embeddedTypes).toContain('zip')
    expect(zipInfo.polyglot).toBe(true)
    expect(() => decode(avifZip, { strict: true })).toThrow('trailing')

    const html = new TextEncoder().encode('<html><body><script>alert(1)</script></body></html>')
    const avifHtml = concat(cleanAvif, html)
    const htmlInfo = inspectAvif(avifHtml)
    expect(htmlInfo.trailingLength).toBe(html.length)
    expect(htmlInfo.embeddedTypes).toContain('html')
    expect(htmlInfo.embeddedTypes).toContain('script')
    expect(htmlInfo.polyglot).toBe(true)
    expect(() => decode(avifHtml, { strict: true })).toThrow('embedded: html, script')
  })

  it('detects hidden polyglot data interleaved in free boxes', () => {
    const ftypPayload = new Uint8Array(12)
    for (let i = 0; i < 4; i++)
      ftypPayload[i] = 'avif'.charCodeAt(i)
    const ftyp = makeBox('ftyp', ftypPayload)
    const elf = new Uint8Array([0x7F, 0x45, 0x4C, 0x46, 0x02, 0x01, 0x01, 0x00])
    const freeBox = makeBox('free', elf)
    const mdat = makeBox('mdat', new Uint8Array([1, 2, 3, 4]))
    const combined = concat(ftyp, freeBox, mdat)

    const info = inspectAvif(combined)
    expect(info.validStructure).toBe(true)
    expect(info.trailingLength).toBe(0)
    expect(info.interleavedLength).toBe(elf.length)
    expect(info.embeddedTypes).toContain('elf')
    expect(info.polyglot).toBe(true)
    expect(() => decode(combined, { strict: true })).toThrow('interleaved bytes')
  })

  it('rejects oversized box and out-of-bounds iloc item extents before decode', () => {
    const ftypPayload = new Uint8Array(12)
    for (let i = 0; i < 4; i++)
      ftypPayload[i] = 'avif'.charCodeAt(i)
    const ftyp = makeBox('ftyp', ftypPayload)
    const mdat = makeBox('mdat', new Uint8Array([1, 2, 3, 4]))
    const oversized = concat(ftyp, mdat)
    new DataView(oversized.buffer).setUint32(ftyp.length, 99999)

    const badInfo = inspectAvif(oversized)
    expect(badInfo.validStructure).toBe(false)
    expect(() => decode(oversized)).toThrow('Invalid AVIF structure')

    // Out-of-bounds iloc extent
    const ilocPayload = new Uint8Array([
      0, 0, 0, 0,
      0x44, 0x00,
      0x00, 0x01,
      0x00, 0x01,
      0x00, 0x00,
      0x00, 0x01,
      0x00, 0x02, 0x00, 0x00,
      0x00, 0x00, 0x01, 0x00,
    ])
    const meta = makeBox('meta', concat(new Uint8Array(4), makeBox('iloc', ilocPayload)))
    const badIloc = concat(ftyp, meta)
    const ilocInfo = inspectAvif(badIloc)
    expect(ilocInfo.validStructure).toBe(false)
    expect(ilocInfo.structureErrors.some(e => e.includes('iloc item 1'))).toBe(true)
    expect(() => decode(badIloc)).toThrow('Invalid AVIF structure')
  })

  it('invokes the optional pre-decode scan hook and refuses EICAR before decode', () => {
    const eicarAvif = concat(cleanAvif, new TextEncoder().encode(EICAR))
    const zavLike = {
      scanBuffer(bytes: Uint8Array) {
        return Buffer.from(bytes).toString('utf8').includes(EICAR)
          ? { verdict: 'infected', signature: 'Eicar-Test-Signature' }
          : { verdict: 'clean', signature: null }
      },
    }
    const scan = createZavScanner(zavLike)

    expect(() => decode(eicarAvif, { scan })).toThrow('Eicar-Test-Signature')

    const decoded = decode(cleanAvif, { scan })
    expect(decoded.width).toBe(8)
    expect(decoded.height).toBe(8)
  })
})
