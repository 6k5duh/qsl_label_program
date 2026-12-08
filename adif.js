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

      // ADI lengths count characters. Keep CR/LF untouched and consume a
      // supplementary Unicode character as one character in extended exports.
      const start = tag.lastIndex;
      let end = start;
      let remaining = Number(match[2]);
      while (remaining > 0 && end < text.length) {
        end += text.codePointAt(end) > 0xffff ? 2 : 1;
        remaining--;
      }
      if (remaining > 0) {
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
