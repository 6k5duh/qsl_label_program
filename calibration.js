(() => {
  "use strict";

  const fields = {
    x: { label: "좌우 이동", min: -4, max: 4, direction: "− 왼쪽 / + 오른쪽" },
    y: { label: "상하 이동", min: -5, max: 5, direction: "− 위 / + 아래" },
    dx: { label: "열 간격", min: -1, max: 1, direction: "− 좁게 / + 넓게" },
    dy: { label: "행 간격", min: -1, max: 1, direction: "− 좁게 / + 넓게" }
  };
  let activeDialog;

  function fieldMarkup(key) {
    const { label, min, max, direction } = fields[key];
    return `<div class="cal-field">
      <label for="cal-${key}">${label} <span>(mm)</span></label>
      <div class="cal-stepper">
        <button type="button" data-key="${key}" data-step="-0.1" aria-label="${label} 0.1 mm 감소">−</button>
        <input id="cal-${key}" name="${key}" type="number" min="${min}" max="${max}"
          step="0.01" required aria-describedby="cal-tip-${key}">
        <button type="button" data-key="${key}" data-step="0.1" aria-label="${label} 0.1 mm 증가">+</button>
      </div>
      <small id="cal-tip-${key}">${direction}</small>
    </div>`;
  }

  function open({ values = {}, model = "3105", onSave, onTestPrint }) {
    activeDialog?.close();
    const selectedModel = model === "3106" ? "3106" : "3105";
    const rows = selectedModel === "3106" ? 8 : 7;
    const bottomError = ((rows - 1) * 0.2).toFixed(1);
    const dialog = document.createElement("dialog");
    dialog.className = "qsl-calibration";
    dialog.lang = "ko";
    dialog.setAttribute("aria-labelledby", "cal-title");
    dialog.innerHTML = `
      <form>
        <div class="cal-header">
          <div><h2 id="cal-title" tabindex="-1" autofocus>인쇄 위치 보정</h2>
            <p>폼텍 ${selectedModel} · 3열 × ${rows}행</p></div>
          <button class="cal-close" type="button" aria-label="닫기">×</button>
        </div>
        <div class="cal-body">
          <fieldset><legend>전체 위치</legend>
            <p>첫 번째 칸의 라벨 위치를 칼선에 맞추세요.</p>
            <div class="cal-fields">${fieldMarkup("x")}${fieldMarkup("y")}</div>
          </fieldset>
          <fieldset><legend>칸 사이 간격</legend>
            <p>첫 칸은 맞지만 다음 칸부터 오차가 쌓일 때 조정하세요.</p>
            <div class="cal-fields">${fieldMarkup("dx")}${fieldMarkup("dy")}</div>
            <p class="cal-example">첫 행이 맞고 ${rows}번째 행이 ${bottomError} mm 아래에 찍히면,
              행 간격에 <strong>−0.20 mm</strong>를 적용하세요.</p>
          </fieldset>
          <div class="cal-test">
            <button type="button" class="cal-test-print">시험 인쇄</button>
            <p>일반 A4 용지에 배율 100%, 여백 없음, 머리글·바닥글 끄기로 인쇄한 뒤 라벨지와 겹쳐 보세요.</p>
          </div>
        </div>
        <div class="cal-actions">
          <button class="cal-reset" type="button">값 초기화</button>
          <button class="cal-cancel" type="button">취소</button>
          <button class="cal-save" type="submit">보정값 적용</button>
        </div>
      </form>`;

    const form = dialog.querySelector("form");
    const inputFor = (key) => form.elements.namedItem(key);
    for (const [key, { min, max }] of Object.entries(fields)) {
      const value = Number(values[key]);
      inputFor(key).value = (Number.isFinite(value) && value >= min && value <= max ? value : 0).toFixed(2);
    }

    function validate(input) {
      input.setCustomValidity("");
      if (!input.validity.valid) {
        const { min, max } = fields[input.name];
        input.setCustomValidity(`${min}~${max} mm 범위의 값을 소수점 둘째 자리까지 입력하세요.`);
      }
    }
    function readValues() {
      for (const key of Object.keys(fields)) validate(inputFor(key));
      if (!form.reportValidity()) return null;
      return Object.fromEntries(Object.keys(fields).map((key) => [key, inputFor(key).valueAsNumber]));
    }

    form.addEventListener("input", (event) => {
      if (event.target.matches("input")) validate(event.target);
    });
    for (const button of dialog.querySelectorAll("[data-step]")) {
      button.addEventListener("click", () => {
        const { key, step } = button.dataset;
        const input = inputFor(key);
        const { min, max } = fields[key];
        const value = Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : 0;
        input.value = Math.max(min, Math.min(max, value + Number(step))).toFixed(2);
        validate(input);
      });
    }
    dialog.querySelector(".cal-reset").onclick = () => {
      for (const key of Object.keys(fields)) {
        const input = inputFor(key);
        input.value = "0.00";
        validate(input);
      }
    };
    dialog.querySelector(".cal-close").onclick = () => dialog.close();
    dialog.querySelector(".cal-cancel").onclick = () => dialog.close();
    dialog.querySelector(".cal-test-print").onclick = () => {
      const cal = readValues();
      if (cal) onTestPrint(cal);
    };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const cal = readValues();
      if (cal) {
        onSave(cal);
        dialog.close();
      }
    });
    dialog.addEventListener("close", () => {
      if (activeDialog === dialog) activeDialog = null;
      dialog.remove();
    }, { once: true });
    document.getElementById("app").append(dialog);
    activeDialog = dialog;
    dialog.showModal();
  }

  globalThis.QslCalibration = { open };
})();
