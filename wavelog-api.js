(() => {
  "use strict";

  const origin = "https://wavelog.ymsh.synology.me";
  const api = origin + "/index.php/api/v2/";
  const pageSize = 1000;
  const maximum = 5000;

  async function get(resource, params, token, signal) {
    const url = new URL(resource, api);
    url.search = new URLSearchParams(params);
    const response = await fetch(url, {
      method:"GET", headers:{Accept:"application/json", Authorization:"Bearer " + token},
      credentials:"omit", redirect:"error", cache:"no-store", referrerPolicy:"no-referrer", signal,
    });
    if (response.status === 401) throw new Error("Wavelog API v2 토큰이 유효한지 확인하세요.");
    if (response.status === 403) throw new Error("토큰의 station:read 및 qso:read 권한을 확인하세요.");
    if (response.status === 429) throw new Error("Wavelog 요청 한도에 도달했습니다. 잠시 후 다시 시도하세요.");
    if (!response.ok) throw new Error("Wavelog 조회에 실패했습니다 (HTTP " + response.status + ").");
    try { return await response.json(); }
    catch (error) {
      if (signal?.aborted) throw error;
      throw new Error("Wavelog API의 JSON 응답을 확인할 수 없습니다.");
    }
  }

  async function stations(token, signal) {
    const {data} = await get("station", {}, token, signal);
    if (!Array.isArray(data)) throw new Error("스테이션 목록을 읽을 수 없습니다.");
    return data.map(s => {
      if (!Number.isSafeInteger(Number(s?.id)) || Number(s.id) < 1) throw new Error("잘못된 스테이션 ID입니다.");
      return {id:Number(s.id), name:[s.callsign,s.name].filter(Boolean).join(" · ") || String(s.id)};
    });
  }

  async function contacts(token, {stationId,start,end}, signal) {
    if (!Number.isSafeInteger(stationId) || stationId <= 0 || !start || !end || start > end) {
      throw new Error("스테이션과 UTC 조회 기간을 확인하세요.");
    }
    const records = [];
    const warnings = new Set();
    let cursor = 0;
    let fetched = 0;
    do {
      const {data,meta} = await get("qso", {station_id:stationId, qso_since:start, qso_until:end,
        format:"adif", per_page:pageSize, since_id:cursor}, token, signal);
      const count = data?.exported;
      if (!Number.isSafeInteger(count) || count < 0 || (count && typeof data.adif !== "string")) {
        throw new Error("Wavelog의 ADIF 조회 응답을 읽을 수 없습니다.");
      }
      if (fetched + Math.max(count, Number(meta?.total) || 0) > maximum) {
        throw new Error("교신이 5,000건을 초과합니다. 날짜 범위를 줄여 다시 조회하세요.");
      }
      if (!count) break;
      const next = Number(data.lastfetchedid);
      if (!Number.isSafeInteger(next) || next <= cursor) throw new Error("다음 교신 위치를 확인할 수 없습니다. 다시 조회하세요.");
      cursor = next;
      fetched += count;
      const parsed = QslAdif.parseAdif(data.adif);
      for (const r of parsed.records) if (r.date >= start && r.date <= end) records.push(r);
      for (const warning of parsed.warnings) warnings.add(warning);
      if (meta?.has_more === false || (meta?.has_more !== true && count < (meta?.per_page || pageSize))) break;
    } while (true);
    records.sort((a,b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
    return {records, warnings:[...warnings]};
  }

  globalThis.QslWavelogApi = {origin, stations, contacts};
})();
