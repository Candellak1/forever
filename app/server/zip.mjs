// Минимальный потоковый ZIP без сжатия (метод «store») для резервной копии.
// Файлы пишутся по очереди прямо в ответ: размер и CRC каждого файла уходят
// в «описателе данных» после содержимого, поэтому архив не собирается в памяти.
const table = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(crc, chunk) {
  let c = ~crc >>> 0
  for (let i = 0; i < chunk.length; i++) c = table[(c ^ chunk[i]) & 0xff] ^ (c >>> 8)
  return ~c >>> 0
}

function dosTime(date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  return { time, day }
}

export function createZip(out) {
  const entries = []
  let offset = 0
  const write = (buffer) => new Promise((resolve, reject) => {
    offset += buffer.length
    out.write(buffer, (error) => (error ? reject(error) : resolve()))
  })
  const stamp = dosTime(new Date())

  return {
    async add(name, source) {
      const nameBytes = Buffer.from(name, 'utf8')
      const start = offset
      const header = Buffer.alloc(30)
      header.writeUInt32LE(0x04034b50, 0)
      header.writeUInt16LE(20, 4)
      header.writeUInt16LE(0x0808, 6) // описатель данных после файла + имена в UTF-8
      header.writeUInt16LE(0, 8)
      header.writeUInt16LE(stamp.time, 10)
      header.writeUInt16LE(stamp.day, 12)
      header.writeUInt16LE(nameBytes.length, 26)
      await write(Buffer.concat([header, nameBytes]))
      let crc = 0
      let size = 0
      const chunks = Buffer.isBuffer(source) ? [source] : source
      for await (const raw of chunks) {
        const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw)
        crc = crc32(crc, chunk)
        size += chunk.length
        await write(chunk)
      }
      const descriptor = Buffer.alloc(16)
      descriptor.writeUInt32LE(0x08074b50, 0)
      descriptor.writeUInt32LE(crc, 4)
      descriptor.writeUInt32LE(size, 8)
      descriptor.writeUInt32LE(size, 12)
      await write(descriptor)
      entries.push({ nameBytes, crc, size, start })
    },
    async finish() {
      const directoryStart = offset
      for (const entry of entries) {
        const record = Buffer.alloc(46)
        record.writeUInt32LE(0x02014b50, 0)
        record.writeUInt16LE(20, 4)
        record.writeUInt16LE(20, 6)
        record.writeUInt16LE(0x0808, 8)
        record.writeUInt16LE(0, 10)
        record.writeUInt16LE(stamp.time, 12)
        record.writeUInt16LE(stamp.day, 14)
        record.writeUInt32LE(entry.crc, 16)
        record.writeUInt32LE(entry.size, 20)
        record.writeUInt32LE(entry.size, 24)
        record.writeUInt16LE(entry.nameBytes.length, 28)
        record.writeUInt32LE(entry.start, 42)
        await write(Buffer.concat([record, entry.nameBytes]))
      }
      const end = Buffer.alloc(22)
      end.writeUInt32LE(0x06054b50, 0)
      end.writeUInt16LE(entries.length, 8)
      end.writeUInt16LE(entries.length, 10)
      end.writeUInt32LE(offset - directoryStart, 12)
      end.writeUInt32LE(directoryStart, 16)
      await write(end)
      await new Promise((resolve) => out.end(resolve))
    },
  }
}
