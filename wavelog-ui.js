(() => {
  "use strict";

  function open({ onImport }) {
    const dialog = document.createElement("dialog");
    dialog.lang = "ko";
    dialog.className = "qsl-calibration qsl-wavelog";
    dialog.setAttribute("aria-labelledby", "wavelog-title");
    dialog.innerHTML = `
      <form>
        <div class="cal-header">
          <div><h2 id="wavelog-title">Wavelog에서 가져오기</h2>
            <a class="wl-host" target="_blank" rel="noopener noreferrer"></a></div>
          <button class="cal-close" type="button" aria-label="닫기">×</button>
        </div>
        <div class="cal-body">
          <fieldset class="cl-query"><label for="wl-token">API v2 읽기 토큰</label>
            <input id="wl-token" name="token" type="password" placeholder="wl2_…" required autocomplete="off" spellcheck="false">
            <small>프로필의 API Keys에서 station:read와 qso:read 권한으로 발급하세요. 이 창을 닫으면 입력한 토큰이 지워집니다.</small>
          </fieldset>
          <fieldset class="cl-query" id="wl-query" hidden disabled>
            <label for="wl-station">스테이션</label><select id="wl-station" name="station" required></select>
            <div class="cl-dates">
              <div><label for="wl-start">시작일 (UTC)</label><input type="date" name="start" id="wl-start" required></div>
              <div><label for="wl-end">종료일 (UTC)</label><input type="date" name="end" id="wl-end" required></div>
            </div>
          </fieldset>
          <p class="cl-status" role="status" hidden></p>
        </div>
        <div class="cal-actions"><button type="button" class="cal-cancel">닫기</button>
          <button type="submit" class="cal-save">스테이션 조회</button></div>
      </form>`;
    const host = dialog.querySelector(".wl-host");
    host.href = host.textContent = QslWavelogApi.origin;
    const form = dialog.querySelector("form");
    const {token, station, start, end} = form.elements;
    const query = dialog.querySelector("#wl-query");
    const submit = dialog.querySelector(".cal-save");
    const status = dialog.querySelector(".cl-status");
    const today = new Date();
    end.value = today.toISOString().slice(0,10);
    today.setUTCDate(today.getUTCDate() - 29);
    start.value = today.toISOString().slice(0,10);
    let pending;
    function say(text) { status.textContent = text; status.hidden = !text; }
    token.oninput = () => {
      station.replaceChildren(); query.hidden = query.disabled = true;
      submit.textContent = "스테이션 조회"; say("");
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (pending || !form.reportValidity()) return;
      const key = token.value.trim();
      if (!key) { say("API 토큰을 입력하세요."); return; }
      const connecting = query.hidden;
      const selection = {stationId:Number(station.value), start:start.value, end:end.value};
      pending = new AbortController();
      const timeout = setTimeout(() => pending?.abort(), 60000);
      token.readOnly = true;
      submit.disabled = query.disabled = true;
      say(connecting ? "스테이션을 조회하고 있습니다…" : "교신 기록을 불러오고 있습니다…");
      try {
        if (connecting) {
          const stations = await QslWavelogApi.stations(key, pending.signal);
          if (!dialog.open) return;
          if (!stations.length) throw new Error("조회할 스테이션이 없습니다.");
          station.replaceChildren(...stations.map(s => new Option(s.name,String(s.id))));
          query.hidden = false;
          submit.textContent = "교신 가져오기"; say("");
        } else {
          const result = await QslWavelogApi.contacts(key, selection, pending.signal);
          if (!dialog.open) return;
          if (!result.records.length) { say(result.warnings.join(" ") || "이 기간에 교신 기록이 없습니다."); return; }
          await onImport(result.records, "Wavelog · " + station.selectedOptions[0].textContent, result.warnings);
          if (dialog.open) dialog.close();
        }
      } catch (error) {
        if (dialog.open) say(pending.signal.aborted ? "조회 시간이 초과되었습니다. 다시 시도하세요."
          : error instanceof TypeError ? "Wavelog에 연결할 수 없습니다. NAS 연결 상태를 확인하세요." : error.message);
      } finally {
        clearTimeout(timeout); pending = null; token.readOnly = submit.disabled = false; query.disabled = query.hidden;
      }
    };
    dialog.querySelector(".cal-close").onclick = dialog.querySelector(".cal-cancel").onclick = () => dialog.close();
    dialog.addEventListener("close", () => {
      pending?.abort(); token.value = ""; dialog.remove();
    }, {once:true});
    document.getElementById("app").append(dialog);
    dialog.showModal();
  }
  globalThis.QslWavelog = {open};
})();
