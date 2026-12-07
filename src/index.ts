export { decode, decodeSequence, getAvifMetadata } from './decoder'
export { createZavScanner, detectEmbeddedPayloads, inspect, inspectAvif, runPreDecodeScan } from './inspect'
export type {
  EmbeddedPayloadType,
  ImageInspection,
  PreDecodeScanner,
  PreDecodeScanVerdict,
  ZavEngineLike,
} from './inspect'
export type { AvifGridInfo, AvifItemInfo } from './container/avif'
export { getAvifItemInfo, getItemPayload, parseGridBody, parseIpma, parseIref, parsePitm } from './container/avif'
export { getAvifTrack } from './container/sequence'
export { encode, encodeAsync, encodeAV1, qualityToQIndex } from './encoder'
export { optimize, optimizeWithStats, remux } from './optimize'
export type { OptimizeOptions, OptimizeResult, OptimizeStats } from './optimize'
export {
  parseISOBMFF,
  findBox,
  findAllBoxes,
  validateFtyp,
  getAvifInfo,
  getImageData,
  parseIloc,
  parseIinf,
  parseIspe,
  parsePixi,
  parseAv1C,
} from './container/heif'
export { parseOBUs, createOBU, getOBUTypeName, writeLeb128 } from './av1/obu'
export { decodeAV1, decodeAV1Sequence } from './av1/decoder'
export type {
  AvifImageData,
  AvifAnimation,
  AvifAnimationFrame,
  AvifEncodeOptions,
  AvifDecodeOptions,
  AvifInfo,
  ISOBMFFBox,
  ItemLocation,
  ItemInfo,
  ImageSpatialExtent,
  PixelInformation,
  AV1CodecConfig,
  AV1OBU,
} from './types'
export { OBUType } from './types'

// Default export
import { decode } from './decoder'
import { encode } from './encoder'

export default {
  decode,
  encode,
}
