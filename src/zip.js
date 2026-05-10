import zlib from 'node:zlib';

// Minimal ZIP writer - Store method (no compression)
// Audio is already compressed; SQLite is compact
export function createZip(files) {
  const entries = [];
  let offset = 0;
  const localParts = [];

  for (const { name, data } of files) {
    const nameBytes = Buffer.from(name, 'utf8');
    const crc = zlib.crc32(data);
    const size = data.length;

    const local = Buffer.alloc(30 + nameBytes.length);
    local.writeUInt32LE(0x04034b50, 0);            // Local file header signature
    local.writeUInt16LE(20, 4);                     // Version needed
    local.writeUInt16LE(0, 8);                      // Compression method: Store
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(size, 18);                  // Compressed size
    local.writeUInt32LE(size, 22);                  // Uncompressed size
    local.writeUInt16LE(nameBytes.length, 26);
    nameBytes.copy(local, 30);

    entries.push({ nameBytes, crc, size, offset });
    localParts.push(local, data);
    offset += local.length + data.length;
  }

  const centralParts = entries.map((e) => {
    const cd = Buffer.alloc(46 + e.nameBytes.length);
    cd.writeUInt32LE(0x02014b50, 0);               // Central directory signature
    cd.writeUInt16LE(20, 4);                        // Version made by
    cd.writeUInt16LE(20, 6);                        // Version needed
    cd.writeUInt16LE(0, 10);                        // Compression method: Store
    cd.writeUInt32LE(e.crc, 16);
    cd.writeUInt32LE(e.size, 20);
    cd.writeUInt32LE(e.size, 24);
    cd.writeUInt16LE(e.nameBytes.length, 28);
    cd.writeUInt32LE(e.offset, 42);                 // Local header offset
    e.nameBytes.copy(cd, 46);
    return cd;
  });

  const centralDir = Buffer.concat(centralParts);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);               // End of central directory signature
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);                  // Central directory offset

  return Buffer.concat([...localParts, centralDir, eocd]);
}
