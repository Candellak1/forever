// Some mobile players cannot open MediaRecorder's WebM/Opus files. Only run
// after a native failure, on the receiver, without uploading or replacing audio.
import { BlobSource, EncodedPacketSink, Input, WEBM } from 'mediabunny'
import { OpusDecoder } from 'opus-decoder'

const sampleRate = 24000

function wavHeader(bytes: number) {
  const view = new DataView(new ArrayBuffer(44))
  view.setUint32(0, 0x52494646) // RIFF
  view.setUint32(4, bytes + 36, true)
  view.setUint32(8, 0x57415645) // WAVE
  view.setUint32(12, 0x666d7420) // fmt
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  view.setUint32(36, 0x64617461) // data
  view.setUint32(40, bytes, true)
  return view.buffer
}

async function convert(blob: Blob) {
  const input = new Input({ source: new BlobSource(blob), formats: [WEBM] })
  const decoder = new OpusDecoder({ channels: 1, sampleRate })
  try {
    await decoder.ready
    const track = await input.getPrimaryAudioTrack()
    if (!track || await track.getCodec() !== 'opus') throw Error('Unsupported recording')
    const chunks: BlobPart[] = []
    let bytes = 0
    for await (const packet of new EncodedPacketSink(track).packets()) {
      const { channelData, errors } = decoder.decodeFrame(packet.data)
      if (errors.length) throw Error('Invalid packet')
      const pcm = Int16Array.from(channelData[0], n => Math.max(-32768, Math.min(32767, n * 32768)))
      bytes += pcm.byteLength
      if (bytes > 2 * sampleRate * 601) throw Error('Recording too long')
      chunks.push(pcm)
    }
    if (!bytes) throw Error('Empty recording')
    return new Blob([wavHeader(bytes), ...chunks], { type: 'audio/wav' })
  } finally {
    input.dispose()
    decoder.free()
  }
}

self.onmessage = ({ data }: MessageEvent<Blob>) => {
  void convert(data).then(wav => self.postMessage(wav), () => self.postMessage(null))
}
