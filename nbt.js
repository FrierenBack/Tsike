// Minimal NBT (big-endian, uncompressed) reader/writer — just enough to edit
// Minecraft's servers.dat. No external dependencies.
//
// A compound's `value` is a plain object: { key: { type, value }, ... }.
// A list's `value` is { itemType, items: [...] }; each item has the shape
// that itemType implies (e.g. itemType 10 -> each item is a compound's
// plain `value` object, not wrapped in {type,value}).

function readTagPayload(buf, pos, type) {
  switch (type) {
    case 1: return [buf.readInt8(pos), pos + 1];
    case 2: return [buf.readInt16BE(pos), pos + 2];
    case 3: return [buf.readInt32BE(pos), pos + 4];
    case 4: return [buf.readBigInt64BE(pos), pos + 8];
    case 5: return [buf.readFloatBE(pos), pos + 4];
    case 6: return [buf.readDoubleBE(pos), pos + 8];
    case 7: {
      const len = buf.readInt32BE(pos); pos += 4;
      const val = Buffer.from(buf.subarray(pos, pos + len));
      return [val, pos + len];
    }
    case 8: {
      const len = buf.readUInt16BE(pos); pos += 2;
      const val = buf.toString('utf8', pos, pos + len);
      return [val, pos + len];
    }
    case 9: {
      const itemType = buf.readInt8(pos); pos += 1;
      const len = buf.readInt32BE(pos); pos += 4;
      const items = [];
      for (let i = 0; i < len; i++) {
        const [v, np] = readTagPayload(buf, pos, itemType);
        items.push(v);
        pos = np;
      }
      return [{ itemType, items }, pos];
    }
    case 10: {
      const obj = {};
      while (true) {
        const t = buf.readInt8(pos); pos += 1;
        if (t === 0) break;
        const nlen = buf.readUInt16BE(pos); pos += 2;
        const name = buf.toString('utf8', pos, pos + nlen); pos += nlen;
        const [val, np] = readTagPayload(buf, pos, t);
        pos = np;
        obj[name] = { type: t, value: val };
      }
      return [obj, pos];
    }
    case 11: {
      const len = buf.readInt32BE(pos); pos += 4;
      const arr = [];
      for (let i = 0; i < len; i++) { arr.push(buf.readInt32BE(pos)); pos += 4; }
      return [arr, pos];
    }
    case 12: {
      const len = buf.readInt32BE(pos); pos += 4;
      const arr = [];
      for (let i = 0; i < len; i++) { arr.push(buf.readBigInt64BE(pos)); pos += 8; }
      return [arr, pos];
    }
    default:
      throw new Error('unknown NBT tag type ' + type);
  }
}

function readNBT(buf) {
  let pos = 0;
  const type = buf.readInt8(pos); pos += 1;
  if (type !== 10) throw new Error('root tag must be a compound');
  const nlen = buf.readUInt16BE(pos); pos += 2;
  const name = buf.toString('utf8', pos, pos + nlen); pos += nlen;
  const [value] = readTagPayload(buf, pos, 10);
  return { name, value };
}

function writeTagPayload(type, value) {
  switch (type) {
    case 1: { const b = Buffer.alloc(1); b.writeInt8(value, 0); return b; }
    case 2: { const b = Buffer.alloc(2); b.writeInt16BE(value, 0); return b; }
    case 3: { const b = Buffer.alloc(4); b.writeInt32BE(value, 0); return b; }
    case 4: { const b = Buffer.alloc(8); b.writeBigInt64BE(BigInt(value), 0); return b; }
    case 5: { const b = Buffer.alloc(4); b.writeFloatBE(value, 0); return b; }
    case 6: { const b = Buffer.alloc(8); b.writeDoubleBE(value, 0); return b; }
    case 7: {
      const len = Buffer.alloc(4); len.writeInt32BE(value.length, 0);
      return Buffer.concat([len, value]);
    }
    case 8: {
      const strBuf = Buffer.from(String(value), 'utf8');
      const len = Buffer.alloc(2); len.writeUInt16BE(strBuf.length, 0);
      return Buffer.concat([len, strBuf]);
    }
    case 9: {
      const { itemType, items } = value;
      const head = Buffer.alloc(5);
      head.writeInt8(itemType, 0);
      head.writeInt32BE(items.length, 1);
      const parts = [head];
      for (const it of items) parts.push(writeTagPayload(itemType, it));
      return Buffer.concat(parts);
    }
    case 10: {
      const parts = [];
      for (const [k, v] of Object.entries(value)) {
        const kbuf = Buffer.from(k, 'utf8');
        const head = Buffer.alloc(1 + 2);
        head.writeInt8(v.type, 0);
        head.writeUInt16BE(kbuf.length, 1);
        parts.push(head, kbuf, writeTagPayload(v.type, v.value));
      }
      parts.push(Buffer.from([0]));
      return Buffer.concat(parts);
    }
    case 11: {
      const head = Buffer.alloc(4); head.writeInt32BE(value.length, 0);
      const parts = [head];
      for (const n of value) { const b = Buffer.alloc(4); b.writeInt32BE(n, 0); parts.push(b); }
      return Buffer.concat(parts);
    }
    case 12: {
      const head = Buffer.alloc(4); head.writeInt32BE(value.length, 0);
      const parts = [head];
      for (const n of value) { const b = Buffer.alloc(8); b.writeBigInt64BE(BigInt(n), 0); parts.push(b); }
      return Buffer.concat(parts);
    }
    default:
      throw new Error('unknown NBT tag type ' + type);
  }
}

function writeNBT(name, compoundValue) {
  const head = Buffer.alloc(1 + 2);
  head.writeInt8(10, 0);
  const nbuf = Buffer.from(name, 'utf8');
  head.writeUInt16BE(nbuf.length, 1);
  return Buffer.concat([head, nbuf, writeTagPayload(10, compoundValue)]);
}

module.exports = { readNBT, writeNBT };
