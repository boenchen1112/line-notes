// Minimal Thrift TCompact codec: just enough for approveChannelAndIssueChannelToken.

const T = { TRUE: 1, FALSE: 2, BYTE: 3, I16: 4, I32: 5, I64: 6, DOUBLE: 7, BINARY: 8, LIST: 9, SET: 10, MAP: 11, STRUCT: 12 };

function varint(n) {
  const out = [];
  while (n > 0x7f) { out.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); }
  out.push(n);
  return Buffer.from(out);
}

/** A string field (id 1..15 relative to a previous id of 0 is handled by caller order). */
export function stringField(id, value) {
  return { id, value: String(value) };
}

/** Encode a CALL message whose args are string fields in ascending id order. */
export function encodeCall(name, seqId, fields) {
  const nameBuf = Buffer.from(name, 'utf8');
  const parts = [Buffer.from([0x82, 0x21]), varint(seqId), varint(nameBuf.length), nameBuf];
  let last = 0;
  for (const f of fields) {
    const delta = f.id - last;
    const val = Buffer.from(f.value, 'utf8');
    if (delta >= 1 && delta <= 15) parts.push(Buffer.from([(delta << 4) | T.BINARY]));
    else throw new Error('field id delta out of range');
    parts.push(varint(val.length), val);
    last = f.id;
  }
  parts.push(Buffer.from([0x00]));
  return Buffer.concat(parts);
}

/** Decode a reply message. Returns {type, method, seqId, fields} (fields keyed by id). */
export function decodeReply(data) {
  if (!data || data.length < 3 || data[0] !== 0x82) throw new Error('invalid TCompact reply');
  let pos = 1;
  const type = (data[pos++] >> 5) & 7;
  const readVarint = () => {
    let r = 0, mul = 1;
    while (pos < data.length) {
      const b = data[pos++];
      r += (b & 0x7f) * mul;
      if (!(b & 0x80)) return r;
      mul *= 128;
    }
    throw new Error('truncated varint');
  };
  const zigzag = () => { const v = readVarint(); return v % 2 === 0 ? v / 2 : -(v + 1) / 2; };
  const seqId = readVarint();
  const nameLen = readVarint();
  const method = data.toString('utf8', pos, pos + nameLen);
  pos += nameLen;

  const readString = () => {
    const len = readVarint();
    if (pos + len > data.length) throw new Error('truncated string');
    const s = data.toString('utf8', pos, pos + len);
    pos += len;
    return s;
  };
  function readValue(t) {
    switch (t) {
      case T.TRUE: return true;
      case T.FALSE: return false;
      case T.BYTE: return data[pos++];
      case T.I16: case T.I32: case T.I64: return zigzag();
      case T.DOUBLE: { const v = data.readDoubleLE(pos); pos += 8; return v; }
      case T.BINARY: return readString();
      case T.LIST: case T.SET: {
        const h = data[pos++];
        let size = h >> 4;
        if (size === 15) size = readVarint();
        const et = h & 0xf;
        const items = [];
        for (let i = 0; i < size; i++) items.push(et === T.TRUE || et === T.FALSE ? data[pos++] === 1 : readValue(et));
        return items;
      }
      case T.MAP: {
        const size = readVarint();
        const map = {};
        if (!size) return map;
        const h = data[pos++];
        for (let i = 0; i < size; i++) { const k = readValue(h >> 4); map[String(k)] = readValue(h & 0xf); }
        return map;
      }
      case T.STRUCT: return readStruct();
      default: throw new Error('unknown compact type ' + t);
    }
  }
  function readStruct() {
    const fields = {};
    let last = 0;
    while (pos < data.length) {
      const h = data[pos++];
      if (h === 0) break;
      const t = h & 0xf;
      const delta = h >> 4;
      const id = delta ? last + delta : zigzag();
      last = id;
      fields[id] = readValue(t);
    }
    return fields;
  }
  return { type, method, seqId, fields: readStruct() };
}
