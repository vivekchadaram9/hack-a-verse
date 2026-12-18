/**
 * Pure-TypeScript WebM seekability indexer.
 *
 * MediaRecorder streams WebM containers with an unknown Segment size (`01ffffffffffffff`),
 * missing `Duration` inside `Segment > Info`, and no `Cues` seek index. Browsers treat
 * such files as infinite-duration live streams (`duration === Infinity`), disabling timeline
 * scrubbing and seeking in `<video>` players.
 *
 * This module injects `SeekHead`, `Info > Duration`, explicit 8-byte sizes for `Segment`
 * and every `Cluster`, and a full `Cues` table pointing to every Cluster offset.
 */

interface VintRead {
  value: number;
  rawId: Buffer;
  length: number;
  isUnknownSize: boolean;
}

function readVint(buf: Buffer, offset: number, isElementId: boolean): VintRead | null {
  if (offset < 0 || offset >= buf.length) return null;
  const first = buf[offset];
  if (first === 0) return null;

  let length = 1;
  let mask = 0x80;
  while (length <= 8 && (first & mask) === 0) {
    mask >>= 1;
    length += 1;
  }
  if (length > 8 || offset + length > buf.length) return null;

  let value = isElementId ? first : first & ~mask;
  for (let i = 1; i < length; i += 1) {
    value = value * 256 + buf[offset + i];
  }

  let isUnknownSize = false;
  if (!isElementId) {
    const firstAllOnes = (first & ~mask) === mask - 1;
    if (firstAllOnes) {
      isUnknownSize = true;
      for (let i = 1; i < length; i += 1) {
        if (buf[offset + i] !== 0xff) {
          isUnknownSize = false;
          break;
        }
      }
    }
  }

  return {
    value,
    rawId: buf.subarray(offset, offset + length),
    length,
    isUnknownSize,
  };
}

function encodeVintSize(size: number): Buffer {
  if (size <= 0x7e) {
    return Buffer.from([0x80 | size]);
  }
  if (size <= 0x3ffe) {
    const b = Buffer.alloc(2);
    b.writeUInt16BE(0x4000 | size, 0);
    return b;
  }
  if (size <= 0x1ffffe) {
    const b = Buffer.alloc(3);
    const v = 0x200000 | size;
    b[0] = (v >> 16) & 0xff;
    b[1] = (v >> 8) & 0xff;
    b[2] = v & 0xff;
    return b;
  }
  if (size <= 0x0ffffffe) {
    const b = Buffer.alloc(4);
    b.writeUInt32BE((0x10000000 | size) >>> 0, 0);
    return b;
  }
  return encodeVintSize8(size);
}

function encodeVintSize8(size: number): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(0x0100000000000000n | BigInt(size), 0);
  return b;
}

function encodeUintBE(num: number): Buffer {
  if (!Number.isFinite(num) || num <= 0) {
    return Buffer.from([0]);
  }
  let v = BigInt(Math.floor(num));
  const bytes: number[] = [];
  while (v > 0n) {
    bytes.unshift(Number(v & 0xffn));
    v >>= 8n;
  }
  return Buffer.from(bytes.length > 0 ? bytes : [0]);
}

function makeElement(idBytes: number[], payload: Buffer): Buffer {
  const idBuf = Buffer.from(idBytes);
  const szBuf = encodeVintSize(payload.length);
  return Buffer.concat([idBuf, szBuf, payload]);
}

function decodeUintBE(buf: Buffer): number {
  let v = 0;
  for (let i = 0; i < buf.length; i += 1) {
    v = v * 256 + buf[i];
  }
  return v;
}

function extractPreferredTrackNumber(tracksPayload: Buffer): number {
  let pos = 0;
  let firstTrack = 0;
  while (pos < tracksPayload.length) {
    const id = readVint(tracksPayload, pos, true);
    if (!id) break;
    pos += id.length;
    const sz = readVint(tracksPayload, pos, false);
    if (!sz || sz.isUnknownSize) break;
    pos += sz.length;
    const body = tracksPayload.subarray(pos, pos + sz.value);
    pos += sz.value;

    if (id.value === 0xae) {
      // TrackEntry
      let tp = 0;
      let trackNum = 0;
      let trackType = 0;
      while (tp < body.length) {
        const cid = readVint(body, tp, true);
        if (!cid) break;
        tp += cid.length;
        const csz = readVint(body, tp, false);
        if (!csz || csz.isUnknownSize) break;
        tp += csz.length;
        const cbody = body.subarray(tp, tp + csz.value);
        tp += csz.value;
        if (cid.value === 0xd7) trackNum = decodeUintBE(cbody);
        if (cid.value === 0x83) trackType = decodeUintBE(cbody);
      }
      if (trackNum > 0) {
        if (firstTrack === 0) firstTrack = trackNum;
        if (trackType === 1) return trackNum; // Video track
      }
    }
  }
  return firstTrack > 0 ? firstTrack : 1;
}

function patchInfoElement(
  infoPayload: Buffer,
  durationTicks: number
): { patchedInfo: Buffer; timestampScale: number; hadDuration: boolean } {
  const children: Buffer[] = [];
  let timestampScale = 1_000_000;
  let hadDuration = false;
  let pos = 0;

  while (pos < infoPayload.length) {
    const start = pos;
    const id = readVint(infoPayload, pos, true);
    if (!id) break;
    pos += id.length;
    const sz = readVint(infoPayload, pos, false);
    if (!sz || sz.isUnknownSize) break;
    pos += sz.length;
    const end = Math.min(infoPayload.length, pos + sz.value);
    const body = infoPayload.subarray(pos, end);
    pos = end;

    if (id.value === 0x2ad7b1) {
      timestampScale = decodeUintBE(body) || 1_000_000;
    }
    if (id.value === 0x4489) {
      hadDuration = true;
      continue;
    }
    children.push(infoPayload.subarray(start, end));
  }

  const durFloat = Buffer.alloc(8);
  durFloat.writeDoubleBE(durationTicks, 0);
  children.push(makeElement([0x44, 0x89], durFloat));

  const payload = Buffer.concat(children);
  return {
    patchedInfo: makeElement([0x15, 0x49, 0xa9, 0x66], payload),
    timestampScale,
    hadDuration,
  };
}

function estimateClusterEndTimestamp(clusterBody: Buffer, clusterTs: number): number {
  let maxTs = clusterTs;
  let pos = 0;
  while (pos < clusterBody.length) {
    const id = readVint(clusterBody, pos, true);
    if (!id) break;
    pos += id.length;
    const sz = readVint(clusterBody, pos, false);
    if (!sz || sz.isUnknownSize) break;
    pos += sz.length;
    const end = Math.min(clusterBody.length, pos + sz.value);

    if (id.value === 0xa3 && pos < end) {
      // SimpleBlock: TrackNumber (VINT) + int16BE relative timecode
      const trackVint = readVint(clusterBody, pos, false);
      if (trackVint && pos + trackVint.length + 2 <= end) {
        const relTs = clusterBody.readInt16BE(pos + trackVint.length);
        const absTs = clusterTs + relTs;
        if (absTs > maxTs) maxTs = absTs;
      }
    } else if (id.value === 0xa0) {
      // BlockGroup -> Block (0xa1)
      let bp = pos;
      while (bp < end) {
        const bid = readVint(clusterBody, bp, true);
        if (!bid) break;
        bp += bid.length;
        const bsz = readVint(clusterBody, bp, false);
        if (!bsz || bsz.isUnknownSize) break;
        bp += bsz.length;
        const bend = Math.min(end, bp + bsz.value);
        if (bid.value === 0xa1 && bp < bend) {
          const trackVint = readVint(clusterBody, bp, false);
          if (trackVint && bp + trackVint.length + 2 <= bend) {
            const relTs = clusterBody.readInt16BE(bp + trackVint.length);
            const absTs = clusterTs + relTs;
            if (absTs > maxTs) maxTs = absTs;
          }
        }
        bp = bend;
      }
    }
    pos = end;
  }
  return maxTs;
}

function rewriteClusterTimestamp(clusterBody: Buffer, newTimestamp: number): Buffer {
  const id = readVint(clusterBody, 0, true);
  if (!id || id.value !== 0xe7) {
    const tsEl = makeElement([0xe7], encodeUintBE(newTimestamp));
    return Buffer.concat([tsEl, clusterBody]);
  }
  const sz = readVint(clusterBody, id.length, false);
  if (!sz || sz.isUnknownSize) return clusterBody;
  const oldEnd = id.length + sz.length + sz.value;
  const tsEl = makeElement([0xe7], encodeUintBE(newTimestamp));
  return Buffer.concat([tsEl, clusterBody.subarray(oldEnd)]);
}

function buildSeekHead(infoOffset: number, tracksOffset: number, cuesOffset: number): Buffer {
  const buildSeek = (targetId: number[], offsetVal: number) => {
    const posBuf = Buffer.alloc(8);
    posBuf.writeBigUInt64BE(BigInt(offsetVal), 0);
    return makeElement(
      [0x4d, 0xbb],
      Buffer.concat([
        makeElement([0x53, 0xab], Buffer.from(targetId)),
        makeElement([0x53, 0xac], posBuf),
      ])
    );
  };

  const payload = Buffer.concat([
    buildSeek([0x15, 0x49, 0xa9, 0x66], infoOffset),
    buildSeek([0x16, 0x54, 0xae, 0x6b], tracksOffset),
    buildSeek([0x1c, 0x53, 0xbb, 0x6b], cuesOffset),
  ]);
  return makeElement([0x11, 0x4d, 0x9b, 0x74], payload);
}

/**
 * Ensures a WebM buffer contains a valid `SeekHead`, `Duration` in `Info`,
 * finite `Segment` & `Cluster` sizes, and a complete `Cues` index.
 */
export function ensureSeekableWebm(raw: Buffer, fallbackDurationSeconds?: number): Buffer {
  if (!raw || raw.length < 64) return raw;
  // Must start with EBML header ID 0x1A45DFA3
  if (raw[0] !== 0x1a || raw[1] !== 0x45 || raw[2] !== 0xdf || raw[3] !== 0xa3) {
    return raw;
  }

  let ebmlHeader: Buffer | null = null;
  let infoPayload: Buffer | null = null;
  let tracksElement: Buffer | null = null;
  let topLevelHasCues = false;
  let segmentCount = 0;

  interface ParsedCluster {
    timestamp: number;
    body: Buffer;
  }
  const clusters: ParsedCluster[] = [];
  let maxEndTimestampMs = 0;
  let segmentTimeOffsetMs = 0;
  let timestampScale = 1_000_000;

  const CLUSTER_ID_BYTES = Buffer.from([0x1f, 0x43, 0xb6, 0x75]);
  const EBML_ID_BYTES = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);

  let pos = 0;
  while (pos < raw.length) {
    const elId = readVint(raw, pos, true);
    if (!elId) break;
    pos += elId.length;
    const elSz = readVint(raw, pos, false);
    if (!elSz) break;
    pos += elSz.length;

    if (elId.value === 0x1a45dfa3) {
      const end = Math.min(raw.length, pos + elSz.value);
      if (!ebmlHeader) {
        ebmlHeader = raw.subarray(pos - elId.length - elSz.length, end);
      } else if (clusters.length > 0) {
        // Concatenated subsequent MediaRecorder recording (e.g., after reload)
        segmentTimeOffsetMs = maxEndTimestampMs + 40;
      }
      segmentCount += 1;
      pos = end;
      continue;
    }

    if (elId.value === 0x18538067) {
      // Segment container: parse children directly
      continue;
    }

    if (elId.value === 0x1549a966) {
      const end = Math.min(raw.length, pos + elSz.value);
      if (!infoPayload) {
        infoPayload = raw.subarray(pos, end);
        const probe = patchInfoElement(infoPayload, 0);
        timestampScale = probe.timestampScale;
      }
      pos = end;
      continue;
    }

    if (elId.value === 0x1654ae6b) {
      const elStart = pos - elId.length - elSz.length;
      const end = Math.min(raw.length, pos + elSz.value);
      if (!tracksElement) {
        tracksElement = raw.subarray(elStart, end);
      }
      pos = end;
      continue;
    }

    if (elId.value === 0x1c53bb6b) {
      const end = elSz.isUnknownSize ? raw.length : Math.min(raw.length, pos + elSz.value);
      topLevelHasCues = true;
      pos = end;
      continue;
    }

    if (elId.value === 0x114d9b74 || elId.value === 0xec) {
      // Existing SeekHead / Void — we will regenerate SeekHead cleanly
      const end = elSz.isUnknownSize ? raw.length : Math.min(raw.length, pos + elSz.value);
      pos = end;
      continue;
    }

    if (elId.value === 0x1f43b675) {
      // Cluster
      const bodyStart = pos;
      let bodyEnd: number;
      if (!elSz.isUnknownSize) {
        bodyEnd = Math.min(raw.length, pos + elSz.value);
      } else {
        const nextCluster = raw.indexOf(CLUSTER_ID_BYTES, bodyStart);
        const nextEbml = raw.indexOf(EBML_ID_BYTES, bodyStart);
        const candidates = [nextCluster, nextEbml].filter((n) => n !== -1);
        bodyEnd = candidates.length > 0 ? Math.min(...candidates) : raw.length;
      }

      let clusterBody = raw.subarray(bodyStart, bodyEnd);
      pos = bodyEnd;

      // Read cluster Timestamp (0xE7)
      let localTs = 0;
      const tsId = readVint(clusterBody, 0, true);
      if (tsId && tsId.value === 0xe7) {
        const tsSz = readVint(clusterBody, tsId.length, false);
        if (tsSz && !tsSz.isUnknownSize && tsId.length + tsSz.length + tsSz.value <= clusterBody.length) {
          localTs = decodeUintBE(
            clusterBody.subarray(tsId.length + tsSz.length, tsId.length + tsSz.length + tsSz.value)
          );
        }
      }

      const shiftedTs = localTs + segmentTimeOffsetMs;
      if (segmentTimeOffsetMs > 0) {
        clusterBody = rewriteClusterTimestamp(clusterBody, shiftedTs);
      }

      const clusterEndTs = estimateClusterEndTimestamp(clusterBody, shiftedTs);
      if (clusterEndTs > maxEndTimestampMs) {
        maxEndTimestampMs = clusterEndTs;
      }

      clusters.push({ timestamp: shiftedTs, body: clusterBody });
      continue;
    }

    // Any other known-size element
    if (!elSz.isUnknownSize) {
      pos = Math.min(raw.length, pos + elSz.value);
    } else {
      break;
    }
  }

  if (!ebmlHeader || !infoPayload || !tracksElement || clusters.length === 0) {
    return raw;
  }

  const probeInfo = patchInfoElement(infoPayload, 0);
  // Already seekable with single segment, Cues, and Duration
  if (segmentCount === 1 && topLevelHasCues && probeInfo.hadDuration) {
    return raw;
  }

  const scaleNs = timestampScale || 1_000_000;
  const fallbackMs =
    fallbackDurationSeconds && fallbackDurationSeconds > 0 ? fallbackDurationSeconds * 1000 : 0;
  const totalDurationMs = Math.max(maxEndTimestampMs + 35, fallbackMs);
  const durationTicks = (totalDurationMs * 1_000_000) / scaleNs;

  const { patchedInfo } = patchInfoElement(infoPayload, durationTicks);

  // Extract tracksPayload slice inside tracksElement to locate preferred CueTrack
  const trkId = readVint(tracksElement, 0, true)!;
  const trkSz = readVint(tracksElement, trkId.length, false)!;
  const tracksPayload = tracksElement.subarray(trkId.length + trkSz.length);
  const cueTrackNumber = extractPreferredTrackNumber(tracksPayload);

  // Measure constant-width SeekHead
  const dummySeekHead = buildSeekHead(0, 0, 0);
  const infoOffset = dummySeekHead.length;
  const tracksOffset = infoOffset + patchedInfo.length;

  let cursor = tracksOffset + tracksElement.length;
  const clusterBuffers: Buffer[] = [];
  const cuePoints: Buffer[] = [];
  const cueTrackEl = makeElement([0xf7], encodeUintBE(cueTrackNumber));

  for (const c of clusters) {
    const clusterOffset = cursor;
    const header = Buffer.concat([CLUSTER_ID_BYTES, encodeVintSize8(c.body.length)]);
    clusterBuffers.push(header, c.body);
    cursor += header.length + c.body.length;

    const cuePoint = makeElement(
      [0xbb],
      Buffer.concat([
        makeElement([0xb3], encodeUintBE(c.timestamp)),
        makeElement(
          [0xb7],
          Buffer.concat([cueTrackEl, makeElement([0xf1], encodeUintBE(clusterOffset))])
        ),
      ])
    );
    cuePoints.push(cuePoint);
  }

  const cuesOffset = cursor;
  const cuesElement = makeElement([0x1c, 0x53, 0xbb, 0x6b], Buffer.concat(cuePoints));
  const seekHead = buildSeekHead(infoOffset, tracksOffset, cuesOffset);

  const segmentBodySize = cuesOffset + cuesElement.length;
  const segmentHeader = Buffer.concat([
    Buffer.from([0x18, 0x53, 0x80, 0x67]),
    encodeVintSize8(segmentBodySize),
  ]);

  return Buffer.concat([
    ebmlHeader,
    segmentHeader,
    seekHead,
    patchedInfo,
    tracksElement,
    ...clusterBuffers,
    cuesElement,
  ]);
}
