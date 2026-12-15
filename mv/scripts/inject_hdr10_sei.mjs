/**
 * ITU-T H.265 / HEVC Annex-B HDR10 静态元数据 SEI 注入器（纯 Node 零依赖）
 * 严格遵循 ITU-T H.265 §7.4.1 / ST 2086 (Mastering Display) / CTA-861.3 (MaxCLL & MaxFALL)
 */

function insertEmulationPrevention(rbsp) {
  const out = [];
  let zeros = 0;
  for (let i = 0; i < rbsp.length; i++) {
    const b = rbsp[i];
    if (zeros >= 2 && b <= 3) {
      out.push(0x03);
      zeros = 0;
    }
    out.push(b);
    if (b === 0) zeros++;
    else zeros = 0;
  }
  return Buffer.from(out);
}

function buildSeiMessage(payloadType, payloadBytes) {
  const header = [];
  let pt = payloadType;
  while (pt >= 255) { header.push(0xff); pt -= 255; }
  header.push(pt);
  let ps = payloadBytes.length;
  while (ps >= 255) { header.push(0xff); ps -= 255; }
  header.push(ps);
  return Buffer.concat([Buffer.from(header), payloadBytes]);
}

/**
 * 构建 Display P3-D65 ST 2086 Mastering Display + MaxCLL/MaxFALL 的 PREFIX_SEI_NUT NAL 单元
 */
export function buildHdr10PrefixSeiNal({
  // Display P3-D65 primaries in 0.00002 units (G, B, R order per H.265 D.2.27)
  gx = 13250, gy = 34500,
  bx = 7500, by = 3000,
  rx = 34000, ry = 16000,
  wpx = 15635, wpy = 16450,
  maxLuminanceNits = 1200,
  minLuminanceNits = 0.005,
  maxCLL = 1150,
  maxFALL = 210,
} = {}) {
  // Payload 137: mastering_display_colour_volume (24 bytes)
  const mdcv = Buffer.alloc(24);
  mdcv.writeUInt16BE(gx, 0); mdcv.writeUInt16BE(gy, 2);
  mdcv.writeUInt16BE(bx, 4); mdcv.writeUInt16BE(by, 6);
  mdcv.writeUInt16BE(rx, 8); mdcv.writeUInt16BE(ry, 10);
  mdcv.writeUInt16BE(wpx, 12); mdcv.writeUInt16BE(wpy, 14);
  mdcv.writeUInt32BE(Math.round(maxLuminanceNits * 10000), 16);
  mdcv.writeUInt32BE(Math.round(minLuminanceNits * 10000), 20);

  // Payload 144: content_light_level_info (4 bytes)
  const clli = Buffer.alloc(4);
  clli.writeUInt16BE(Math.max(1, Math.min(65535, Math.round(maxCLL))), 0);
  clli.writeUInt16BE(Math.max(1, Math.min(65535, Math.round(maxFALL))), 2);

  const rbsp = Buffer.concat([
    buildSeiMessage(137, mdcv),
    buildSeiMessage(144, clli),
    Buffer.from([0x80]), // rbsp_trailing_bits
  ]);
  const ebsp = insertEmulationPrevention(rbsp);
  // Start code (00 00 00 01) + NAL header for PREFIX_SEI_NUT (type 39): 0x4E, 0x01
  return Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x01, 0x4e, 0x01]), ebsp]);
}

function findStartCodes(buf) {
  const positions = [];
  for (let i = 0; i < buf.length - 3; i++) {
    if (buf[i] === 0 && buf[i + 1] === 0) {
      if (buf[i + 2] === 1) {
        positions.push({ start: i, header: i + 3 });
        i += 2;
      } else if (i + 3 < buf.length && buf[i + 2] === 0 && buf[i + 3] === 1) {
        positions.push({ start: i, header: i + 4 });
        i += 3;
      }
    }
  }
  return positions;
}

/**
 * 扫描 Annex-B HEVC 码流，在每个 IRAP 关键帧（IDR/CRA/BLA, NAL 16..21）前注入 HDR10 SEI
 */
export function injectHdr10SeiIntoAnnexB(hevcBuf, meta) {
  const seiNal = buildHdr10PrefixSeiNal(meta);
  const starts = findStartCodes(hevcBuf);
  if (starts.length === 0) return Buffer.concat([seiNal, hevcBuf]);

  const chunks = [];
  let cursor = 0;
  let injectedCount = 0;
  for (let i = 0; i < starts.length; i++) {
    const sc = starts[i];
    if (sc.header >= hevcBuf.length) break;
    const nalType = (hevcBuf[sc.header] >> 1) & 0x3f;
    // 在每个关键帧 VCL（16..21）前注入一次 SEI（且若紧挨其前已是同组 VPS/SPS/PPS，插在 IDR 前也符合规范）
    if (nalType >= 16 && nalType <= 21) {
      chunks.push(hevcBuf.subarray(cursor, sc.start));
      chunks.push(seiNal);
      cursor = sc.start;
      injectedCount++;
    }
  }
  chunks.push(hevcBuf.subarray(cursor));
  return { buffer: Buffer.concat(chunks), injectedCount };
}
