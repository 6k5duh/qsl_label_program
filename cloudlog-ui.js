(() => {
  "use strict";

  let activeDialog;

  function open({ onImport }) {
    activeDialog?.close();
    const dialog = document.createElement("dialog");
    dialog.lang = "ko";
    dialog.className = "qsl-calibration qsl-cloudlog";
    dialog.setAttribute("aria-labelledby", "cloudlog-title");
    dialog.innerHTML = `
      <form>
        <div class="cal-header">
          <div><h2 id="cloudlog-title" tabindex="-1" autofocus>Cloudlog에서 가져오기</h2>
            <p>NAS에 저장한 교신 기록을 불러옵니다.</p></div>
          <button type="button" class="cal-close" aria-label="닫기">×</button>
        </div>
        <div class="cal-body">
          <p class="cl-status" role="status"></p>
          <div class="cl-setup" hidden>
            <p>프로그램 폴더에서 DB 연결 설정을 마친 뒤, 다음 명령을 실행하세요.</p>
            <code>python cloudlog.py</code>
            <p>터미널에 표시되는 로컬 주소로 작업실을 여세요. ADIF 파일은 현재 화면에서도 불러올 수 있습니다.</p>
            <a href="https://github.com/6k5duh/qsl_label_program/blob/main/CLOUDLOG.md" target="_blank" rel="noopener noreferrer">Cloudlog 연결 안내 ↗</a>
          </div>
          <fieldset class="cl-query" hidden disabled>
            <label for="cl-station">스테이션</label>
            <select name="station" id="cl-station" required></select>
            <div class="cl-dates">
              <div><label for="cl-start">시작일 <span>(UTC)</span></label><input type="date" name="start" id="cl-start" required></div>
              <div><label for="cl-end">종료일 <span>(UTC)</span></label><input type="date" name="end" id="cl-end" required></div>
            </div>
          </fieldset>
        </div>
        <div class="cal-actions">
          <button type="button" class="cal-cancel">닫기</button>
          <button type="button" class="cl-retry" hidden>다시 연결</button>
          <button type="submit" class="cal-save" hidden>교신 가져오기</button>
        </div>
      </form>`;

    const form = dialog.querySelector("form");
    const query = form.querySelector(".cl-query");
    const setup = form.querySelector(".cl-setup");
    const retry = form.querySelector(".cl-retry");
    const submit = form.querySelector(".cal-save");
    const status = form.querySelector(".cl-status");
    const { station, start, end } = form.elements;
    const today = new Date();
    end.value = today.toISOString().slice(0, 10);
    const firstDay = new Date(today);
    firstDay.setUTCDate(firstDay.getUTCDate() - 29);
    start.value = firstDay.toISOString().slice(0, 10);
    let pending;

    function say(message) {
      status.textContent = message;
      status.hidden = !message;
    }

    async function request(path, init) {
      const controller = new AbortController();
      pending = controller;
      const timeout = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await fetch("/api/cloudlog/" + path, {
          mode: "same-origin", cache: "no-store", redirect: "error",
          signal: controller.signal, ...init
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data) {
          throw new Error(typeof data?.error === "string" ? data.error : "로컬 연결 프로그램의 응답을 확인할 수 없습니다.");
        }
        return data;
      } catch (error) {
        if (controller.signal.aborted) throw new Error("요청 시간이 초과되었습니다. 연결을 확인하고 다시 시도하세요.");
        if (error instanceof TypeError) throw new Error("로컬 연결 프로그램에 접속할 수 없습니다.");
        throw error;
      } finally {
        clearTimeout(timeout);
        if (pending === controller) pending = null;
      }
    }

    async function connect() {
      retry.hidden = true;
      setup.hidden = true;
      say("스테이션 목록을 불러오는 중입니다…");
      try {
        const state = await request("status");
        if (!dialog.open) return;
        if (state.available !== true) throw new Error("Cloudlog 연결 설정을 확인하세요.");
        const result = await request("stations");
        if (!dialog.open) return;
        if (!Array.isArray(result.stations)) throw new Error("스테이션 목록을 확인할 수 없습니다.");
        station.replaceChildren();
        for (const item of result.stations) {
          if (item && Number.isSafeInteger(Number(item.id)) && Number(item.id) > 0) {
            station.add(new Option(String(item.name || item.id), String(item.id)));
          }
        }
        if (!station.length) throw new Error("조회할 스테이션이 없습니다. Cloudlog에서 스테이션 설정을 확인하세요.");
        query.disabled = false;
        query.hidden = false;
        submit.hidden = false;
        say("");
      } catch (error) {
        if (!dialog.open) return;
        say(error.message);
        setup.hidden = false;
        retry.hidden = false;
      }
    }

    form.addEventListener("input", () => {
      end.setCustomValidity(start.value && end.value && start.value > end.value ? "종료일은 시작일과 같거나 그 이후여야 합니다." : "");
      say("");
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (query.hidden || query.disabled || pending || !form.reportValidity()) return;
      const selection = { stationId: Number(station.value), start: start.value, end: end.value };
      const sourceName = "Cloudlog · " + station.selectedOptions[0].textContent;
      query.disabled = true;
      submit.disabled = true;
      say("선택한 기간의 교신 기록을 불러오는 중입니다…");
      try {
        const result = await request("contacts", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(selection)
        });
        if (!dialog.open) return;
        if (result.count === 0) {
          say("이 기간에 교신 기록이 없습니다. 스테이션이나 날짜를 변경하세요.");
          return;
        }
        if (!Number.isSafeInteger(result.count) || result.count < 1 || typeof result.adif !== "string" || !result.adif.trim()) {
          throw new Error("교신 기록을 읽을 수 없습니다. Cloudlog 연결 설정을 확인하세요.");
        }
        await onImport(result.adif, sourceName);
        dialog.close();
      } catch (error) {
        if (dialog.open) say(error.message);
      } finally {
        query.disabled = false;
        submit.disabled = false;
      }
    });
    retry.onclick = connect;
    form.querySelector(".cal-close").onclick = () => dialog.close();
    form.querySelector(".cal-cancel").onclick = () => dialog.close();
    dialog.addEventListener("close", () => {
      pending?.abort();
      if (activeDialog === dialog) activeDialog = null;
      dialog.remove();
    }, { once: true });
    document.getElementById("app").append(dialog);
    activeDialog = dialog;
    dialog.showModal();
    if (location.protocol === "http:" && ["127.0.0.1", "localhost"].includes(location.hostname)) {
      connect();
    } else {
      say("DB에서 직접 가져오려면 로컬 연결 프로그램을 실행하세요.");
      setup.hidden = false;
    }
  }

  globalThis.QslCloudlog = { open };
})();
