(() => {
  "use strict";

  const printedFields = new Set([
    "CALL", "QSO_DATE", "TIME_ON", "BAND", "FREQ", "MODE", "SUBMODE",
    "RST_SENT", "RST_RCVD", "STATION_CALLSIGN", "OPERATOR",
  ]);

  function decodeAdif(buffer) {
    const bytes = ArrayBuffer.isView(buffer)
      ? new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
      : new Uint8Array(buffer);
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      return new TextDecoder("utf-16le").decode(bytes);
    }
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder("utf-16be").decode(bytes);
    }
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      // Browsers use the WHATWG EUC-KR decoder for Windows-949 exports.
      return new TextDecoder("euc-kr").decode(bytes);
    }
  }

  function displayRecord(fields) {
    const date = fields.QSO_DATE || "";
    const time = fields.TIME_ON || "";
    const mode = (fields.MODE || "").toUpperCase();
    const submode = (fields.SUBMODE || "").toUpperCase();
    return {
      call: fields.CALL.toUpperCase(),
      date: date.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3"),
      time: time.replace(/^(\d{2})(\d{2})(\d{2})?$/, (_, h, m, s) =>
        s ? `${h}:${m}:${s}` : `${h}:${m}`),
      band: (fields.BAND || "").toLowerCase(),
      freq: fields.FREQ || "",
      mode: mode && submode && submode !== mode ? `${mode} / ${submode}` : submode || mode,
      rstSent: fields.RST_SENT || "",
      rstRcvd: fields.RST_RCVD || "",
      station: (fields.STATION_CALLSIGN || fields.OPERATOR || "").toUpperCase(),
    };
  }

  const boundaryTag = /\s*(?:<\s*[a-z][a-z0-9_]*\s*(?::\s*\d+\s*(?::\s*[a-z]\s*)?)?>|$)/iy;

  function utf8ByteLength(codePoint) {
    if (codePoint <= 0x7f) return 1;
    if (codePoint <= 0x7ff) return 2;
    if (codePoint <= 0xffff) return 3;
    return 4;
  }

  function isTagBoundary(text, pos) {
    boundaryTag.lastIndex = pos;
    return boundaryTag.test(text);
  }

  function resolveFieldEnd(text, start, declared) {
    let charEnd = start;
    let charRem = declared;
    let hasNonAscii = false;
    while (charRem > 0 && charEnd < text.length) {
      const cp = text.codePointAt(charEnd);
      if (cp > 0x7f) hasNonAscii = true;
      charEnd += cp > 0xffff ? 2 : 1;
      charRem--;
    }
    if (!hasNonAscii) return charRem === 0 ? charEnd : -1;

    // Some exporters (e.g. PHP/Wavelog, WSJT-X) write UTF-8 byte lengths in <TAG:N>
    // instead of Unicode character counts. Check which ending aligns with the next tag.
    let byteEnd = start;
    let byteRem = declared;
    while (byteRem > 0 && byteEnd < text.length) {
      const cp = text.codePointAt(byteEnd);
      const bytes = utf8ByteLength(cp);
      if (bytes > byteRem) break;
      byteEnd += cp > 0xffff ? 2 : 1;
      byteRem -= bytes;
    }

    const charOk = charRem === 0;
    const byteOk = byteRem === 0;
    if (!charOk && !byteOk) return -1;
    if (byteOk && byteEnd !== charEnd) {
      const byteBoundary = isTagBoundary(text, byteEnd);
      const charBoundary = charOk && isTagBoundary(text, charEnd);
      if (byteBoundary && (!charBoundary || byteEnd < charEnd)) return byteEnd;
      if (!charOk) return byteEnd;
    }
    return charOk ? charEnd : byteEnd;
  }

  function parseAdif(text) {
    const tag = /<\s*([a-z][a-z0-9_]*)\s*(?::\s*(\d+)\s*(?::\s*[a-z]\s*)?)?>/gi;
    const records = [];
    const warnings = [];
    let fields = Object.create(null);
    let hasFields = false;
    let missingCallCount = 0;
    let match;

    function finishRecord() {
      if (fields.CALL) records.push(displayRecord(fields));
      else if (hasFields) missingCallCount++;
      fields = Object.create(null);
      hasFields = false;
    }

    while ((match = tag.exec(text)) !== null) {
      const name = match[1].toUpperCase();
      if (match[2] === undefined) {
        if (name === "EOR") finishRecord();
        if (name === "EOH") {
          fields = Object.create(null);
          hasFields = false;
        }
        continue;
      }

      // ADI lengths count characters, or UTF-8 bytes in some exporters.
      // Keep CR/LF untouched and consume supplementary Unicode characters intact.
      const start = tag.lastIndex;
      const end = resolveFieldEnd(text, start, Number(match[2]));
      if (end < 0) {
        warnings.push(`${name} 값이 선언된 길이보다 짧아 마지막 기록을 제외했습니다.`);
        hasFields = false;
        break;
      }
      tag.lastIndex = end;
      hasFields = true;
      if (printedFields.has(name)) fields[name] = text.slice(start, end).trim();
    }

    if (hasFields) {
      if (fields.CALL) warnings.push("마지막 교신의 종료 태그(<EOR>)가 없어 파일 끝에서 기록을 마쳤습니다.");
      finishRecord();
    }
    if (missingCallCount) {
      warnings.push(`호출부호(CALL)가 없는 기록 ${missingCallCount}건을 제외했습니다.`);
    }
    if (!records.length && !warnings.length) warnings.push("ADIF 교신 기록을 찾지 못했습니다.");
    return { records, warnings };
  }

  const api = { decodeAdif, parseAdif };
  globalThis.QslAdif = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
