(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const icons = {
    book: '<path d="M3 4.5c3-1 6-.8 9 1.1 3-1.9 6-2.1 9-1.1v14c-3-1-6-.8-9 1.1-3-1.9-6-2.1-9-1.1zM12 5.6v14"/>',
    printer: '<path d="M6 9V3h12v6M6 17H3v-7a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v7h-3M6 14h12v7H6zM17 12h1"/>',
    target: '<circle cx="12" cy="12" r="7.3"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/><circle cx="12" cy="12" r="1"/>',
    database: '<ellipse cx="12" cy="5.5" rx="7.5" ry="3"/><path d="M4.5 5.5v12c0 4 15 4 15 0v-12M4.5 11.5c0 4 15 4 15 0"/>',
    upload: '<path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/>',
    server: '<rect x="3" y="3" width="18" height="7" rx="1.5"/><rect x="3" y="14" width="18" height="7" rx="1.5"/><path d="M6 6.5h3m-3 11h3"/>',
    file: '<path d="M6 2.5h8l5 5V21H6zm8 0V8h5M9 12h7m-7 3.5h6"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    layers: '<path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    "chevron-right": '<path d="m9 5 7 7-7 7"/>',
    "chevron-left": '<path d="m15 5-7 7 7 7"/>',
    sliders: '<path d="M3 7h7m4 0h7M3 17h11m4 0h3"/><circle cx="12" cy="7" r="2.2"/><circle cx="16" cy="17" r="2.2"/>',
    settings: '<path d="M5 3v4m0 5v9m7-18v9m0 5v4m7-18v3m0 5v10"/><circle cx="5" cy="9.5" r="2.5"/><circle cx="12" cy="14.5" r="2.5"/><circle cx="19" cy="8.5" r="2.5"/>',
    layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 8h18m-12 0v13"/>',
    grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 12h18M12 3v18"/>',
    list: '<path d="M9 5h12M9 12h12M9 19h12M3 5h1m-1 7h1m-1 7h1"/>',
  };
  for (const icon of document.querySelectorAll("[data-icon]")) {
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = '<svg class="icon" viewBox="0 0 24 24">' + icons[icon.dataset.icon] + '</svg>';
  }

  const demo = [
    ["JA1XYZ", "08:42", "20m", "14.074", "FT8", "-08", "-12"],
    ["W6ABC", "08:57", "20m", "14.250", "SSB", "59", "57"],
    ["DL3QSL", "09:13", "15m", "21.030", "CW", "599", "579"],
    ["VK2ABC", "09:28", "15m", "21.074", "FT8", "-07", "-11"],
    ["HL2XYZ", "10:04", "40m", "7.095", "SSB", "59", "59"],
    ["F4ABC", "10:31", "20m", "14.035", "CW", "579", "599"],
    ["K7QSL", "11:09", "10m", "28.074", "FT8", "-10", "-06"],
    ["JA3ABC", "11:22", "40m", "7.025", "CW", "599", "599"],
    ["ZL1XYZ", "11:45", "15m", "21.275", "SSB", "57", "59"],
  ].map(([call, time, band, freq, mode, rstSent, rstRcvd]) =>
    ({call, date:"2026-06-14", time, band, freq, mode, rstSent, rstRcvd, station:"HL1QSL"}));

  const prefsKey = "qsl-press.preferences.v1";
  let prefs = {};
  try { prefs = JSON.parse(localStorage.getItem(prefsKey)) || {}; } catch { /* Private mode may disable storage. */ }
  if (typeof prefs !== "object" || Array.isArray(prefs)) prefs = {};
  let model = prefs.model === "3106" ? "3106" : "3105";
  let records = demo;
  let sourceName = "예제 교신 로그";
  let example = true;
  let page = 0;
  let mode = "sheet";
  let importRevision = 0;
  let printPrepared = false;

  let recordKeys = QslIssues.keys(records);
  let issued = new Map();
  let currentJob = null;
  let busy = false;
  let storageReady = false;

  function previewRecord(r, i) {
    if (example) return {...r, serial:"SAMPLE " + QslIssues.serial(new Date().getFullYear(), i + 1)};
    return issued.get(recordKeys[i])?.record || {...r, serial:"발행 예정"};
  }
  async function reloadLedger(recover = false) {
    const state = await QslIssues.read();
    issued = new Map(state.labels.map(label => [label.key,label]));
    if (state.queue) {
      records = state.queue.map(e => e.record);
      recordKeys = state.queue.map(e => e.key);
      const sources = new Set(state.queue.map(e => e.source));
      sourceName = sources.size > 1 ? "인쇄 대기열" : state.queue[0]?.source || "";
      example = false;
    }
    storageReady = true;
    if (recover && state.pending) showResult(state.pending);
    refresh();
  }
  function issueError(error) {
    message("출력 기록을 확인하세요. " + error.message);
  }

  function savePrefs() {
    prefs.model = model;
    try { localStorage.setItem(prefsKey, JSON.stringify(prefs)); }
    catch { message("설정은 이번 작업에 적용했습니다. 브라우저에서 저장소 사용을 허용해야 다음에도 유지됩니다."); }
  }

  function correction() {
    const saved = prefs[model] || {};
    return Object.fromEntries(Object.entries({x:4, y:5, dx:1, dy:1}).map(([key, limit]) =>
      [key, Number.isFinite(saved[key]) && Math.abs(saved[key]) <= limit ? saved[key] : 0]));
  }

  function message(text) {
    $("status").textContent = text;
    $("status").hidden = !text;
  }

  function resizePaper() {
    if (mode !== "sheet") return;
    const canvas = $("canvas");
    const padding = getComputedStyle(canvas);
    const available = canvas.clientWidth - parseFloat(padding.paddingLeft) - parseFloat(padding.paddingRight);
    if (available <= 0) return;
    const width = Math.min(available, Math.max(360, Math.min(515, (window.innerHeight - 250) * 210 / 297)));
    const sheet = $("paper").firstElementChild;
    if (!sheet) return;
    const height = width * 297 / 210;
    const wrap = $("paper-wrap");
    wrap.style.width = width + "px";
    wrap.style.height = height + "px";
    wrap.style.setProperty("--sheet-scale", width / (210 * 96 / 25.4));
    wrap.style.setProperty("--paper-height", height + "px");
    $("list-viewer").style.setProperty("--list-height", $("sheet-viewer").offsetHeight + "px");
  }

  function refresh() {
    const stock = QslSheet.stocks[model];
    const plan = QslSheet.batchPlan(model, example ? 0 : records.length);
    const n = plan.capacity;
    const pages = Math.max(1, Math.ceil(records.length / n));
    page = Math.min(Math.max(0, page), pages - 1);
    const first = page * n;
    const visible = records.slice(first, first + n);
    const cal = correction();
    $("stock").value = model;
    $("source-name").textContent = sourceName || "교신 파일 없음";
    $("source-detail").textContent = sourceName ? records.length.toLocaleString("ko-KR") + "건" + (example ? " · 예제 데이터" : " · 교신 기록") : "ADIF 또는 Wavelog에서 가져오세요";
    $("clear").disabled = !sourceName;
    $("array").textContent = stock.columns + "열 × " + stock.rows + "행";
    $("label-size").textContent = stock.width + " × " + stock.height + " mm";
    $("stock-code").textContent = "FORMTEC  " + model;
    for (const [key, value] of Object.entries(cal)) {
      $("read-" + key).textContent = (value > 0 ? "+" : "") + value.toFixed(2) + " mm";
    }
    $("sheet-view").setAttribute("aria-pressed", String(mode === "sheet"));
    $("list-view").setAttribute("aria-pressed", String(mode === "list"));
    $("sheet-viewer").hidden = mode !== "sheet";
    $("list-viewer").hidden = mode !== "list";
    $("preview-title").textContent = mode === "sheet" ? "시트 미리보기" : "교신 목록";
    if (mode === "sheet") {
      $("paper").replaceChildren(QslSheet.renderPage(visible.map((r,i) => previewRecord(r,first+i)), cal, {model}));
      QslSheet.fitCallsigns($("paper"));
      resizePaper();
    } else {
      const rows = visible.map((r, i) => {
        const label = !example && issued.get(recordKeys[first+i]);
        r = label?.record || r;
        const freq = QslSheet.formatFreq(r.freq);
        const row = document.createElement("tr");
        for (const text of [first + i + 1, r.call, [r.date, r.time].filter(Boolean).join(" / "), [r.band, freq && freq + " MHz"].filter(Boolean).join(" / "), r.mode, [r.rstSent || "—", r.rstRcvd || "—"].join(" / "), example ? "예제" : label ? "출력 완료" : "미출력", label?.record.serial || "—"]) {
          const cell = row.insertCell();
          cell.textContent = text || "—";
        }
        return row;
      });
      $("rows").replaceChildren(...rows);
    }
    $("page-count").textContent = records.length ? "현재 시트 " + visible.length + "건 · 전체 " + records.length.toLocaleString("ko-KR") + "건" : "교신 기록 없음";
    if (!example && visible.length && visible.length < n) $("page-count").textContent += " · 인쇄 대기";
    $("page-number").textContent = (page + 1) + " / " + pages;
    $("prev").disabled = page === 0;
    $("next").disabled = page === pages - 1;
    $("print-progress").textContent = plan.sheets
      ? "인쇄 가능 " + plan.sheets + "장 (" + plan.printable + "건) · 남는 교신 " + plan.remainder + "건"
      : (example ? "예제 미리보기 · 실제 교신 " + n + "건 필요" : "한 장에 " + n + "건 · " + (n - plan.remainder) + "건 더 필요");
    $("print").disabled = !plan.sheets || busy || !storageReady;
  }

  async function loadText(text, name) {
    const {records: imported, warnings} = QslAdif.parseAdif(text);
    return loadRecords(imported, name, warnings);
  }

  async function loadRecords(imported, name, warnings = []) {
    if (!imported.length) {
      message((warnings.join(" ") || "교신 기록을 찾지 못했습니다.") + " 현재 목록을 유지합니다.");
      return;
    }
    const keys = QslIssues.keys(imported);
    const added = await QslIssues.enqueue(imported.map((record,i) => ({key:keys[i],record,source:name})));
    page = 0;
    await reloadLedger();
    const skipped = imported.length - added;
    if (skipped) warnings.push("대기 중이거나 이미 출력한 교신 " + skipped + "건을 건너뛰었습니다.");
    message([added + "건을 대기열에 추가했습니다.", ...warnings].join(" "));
  }

  async function readFile(file, request) {
    if (!file) return;
    if (!/\.(adi|adif)$/i.test(file.name)) {
      message(".adi 또는 .adif 파일을 선택하세요.");
      return;
    }
    try {
      const data = await file.arrayBuffer();
      if (request === importRevision) await loadText(QslAdif.decodeAdif(data), file.name);
    } catch (error) {
      if (request === importRevision) issueError(error);
    }
  }

  function printPages(items, test, cal, paperModel = model) {
    const pages = document.createDocumentFragment();
    if (test) {
      pages.append(QslSheet.renderPage([], cal, {test:true, model:paperModel}));
    } else {
      const {capacity:n, sheets, remainder} = QslSheet.batchPlan(paperModel, items.length);
      if (!sheets || remainder) throw new Error("모든 칸이 채워진 용지만 인쇄할 수 있습니다.");
      for (let i = 0; i < items.length; i += n) {
        pages.append(QslSheet.renderPage(items.slice(i,i+n), cal, {model:paperModel}));
      }
    }
    const container = $("print-pages");
    container.replaceChildren(pages);
    if (!test) {
      container.style.cssText = "display:block;position:fixed;visibility:hidden;left:-9999px;top:0";
      QslSheet.fitCallsigns(container);
      container.style.cssText = "";
    }
    printPrepared = true;
    window.print();
  }
  function showResult(job) {
    currentJob = job;
    const entries = job.entries;
    const plan = QslSheet.batchPlan(job.model, entries.length);
    const countText = plan.sheets && !plan.remainder
      ? plan.sheets + "장 (" + entries.length + "건)"
      : entries.length + "건";
    const firstSerial = entries[0].record.serial;
    const lastSerial = entries[entries.length - 1].record.serial;
    const range = entries.length > 1 ? firstSerial + " ~ " + lastSerial : firstSerial;
    $("job-summary").textContent = job.source + " · 폼텍 " + job.model + " · " + countText + " · " + range;
    const incomplete = plan.remainder > 0;
    $("retry-job").disabled = incomplete;
    $("job-error").textContent = incomplete
      ? "이전 버전의 미완성 시트입니다. 이미 인쇄했다면 완료를, 인쇄 전이면 출력 취소를 눌러 대기열로 옮기세요." : "";
    if (!$("result-dialog").open) $("result-dialog").showModal();
  }
  function printJob(job) {
    printPages(job.entries.map(e => e.record), false, job.cal, job.model);
  }
  async function startPrint() {
    if (busy || example || !storageReady || !QslSheet.batchPlan(model, records.length).sheets) return;
    busy = true;
    refresh();
    try {
      const {job, existing} = await QslIssues.reserve(recordKeys,sourceName,model,correction());
      showResult(job);
      if (!existing) printJob(job);
    } catch (error) { issueError(error); await reloadLedger(true).catch(issueError); }
    finally { busy = false; refresh(); }
  }
  async function finishJob(printed) {
    if (busy || !currentJob) return;
    busy = true;
    try {
      await QslIssues.finish(currentJob.id, printed);
      currentJob = null;
      $("result-dialog").close();
      await reloadLedger();
      message(printed ? "발행번호와 출력한 라벨 값을 저장했습니다." : "출력을 취소했습니다.");
    } catch (error) {
      $("job-error").textContent = error.message;
      const state = await QslIssues.read().catch(() => null);
      if (state && state.pending?.id !== currentJob?.id) {
        $("result-dialog").close(); currentJob = null; await reloadLedger(true);
      }
    } finally { busy = false; refresh(); }
  }
  $("result-dialog").addEventListener("cancel", (event) => {
    event.preventDefault();
    $("job-error").textContent = "출력 완료 또는 출력 취소를 선택하세요.";
  });
  $("finish-job").onclick = () => finishJob(true);
  $("discard-job").onclick = () => finishJob(false);
  $("retry-job").onclick = async () => {
    if (busy) return;
    try {
      const {pending} = await QslIssues.read();
      if (pending?.id === currentJob?.id && pending) printJob(pending);
      else { $("result-dialog").close(); currentJob = null; await reloadLedger(true); }
    } catch (error) { $("job-error").textContent = error.message; }
  };
  $("archive-close").onclick = () => $("archive").close();
  $("history").onclick = async () => {
    try {
      await reloadLedger(true);
      if ($("result-dialog").open) return;
      const entries = Array.from(issued.values()).sort((a,b) => b.year-a.year || b.number-a.number);
      $("archive-label").replaceChildren(...entries.map(e => new Option(e.record.serial + " · " + e.record.call + " · " + e.record.date + " · 출력 " + e.printCount + "회",e.key)));
      $("archive-summary").textContent = "이 브라우저에 저장한 라벨 " + entries.length + "건";
      $("load-issued").disabled = !entries.length;
      $("archive-label").hidden = !entries.length;
      $("archive").showModal();
    } catch (error) { issueError(error); }
  };
  $("load-issued").onclick = async () => {
    const entry = issued.get($("archive-label").value);
    if (!entry) return;
    try {
      const added = await QslIssues.enqueue([{key:entry.key,record:entry.record,source:"재출력"}], true);
      $("archive").close();
      await reloadLedger();
      message(added ? entry.record.serial + " 라벨을 재출력 대기열에 추가했습니다." : "이미 대기 중인 라벨입니다.");
    } catch (error) { issueError(error); }
  };
  // Keyboard printing uses the same reservation path as the print button.
  document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
      e.preventDefault();
      if (!document.querySelector("dialog[open]")) startPrint();
    }
  });
  window.addEventListener("beforeprint", () => {
    if (!printPrepared) $("print-pages").textContent = "발행번호를 부여하려면 작업실의 ‘라벨 인쇄’를 선택하세요.";
  });
  window.addEventListener("afterprint", () => { $("print-pages").replaceChildren(); printPrepared = false; });
  $("print").onclick = startPrint;
  $("test-print").onclick = () => printPages([], true, correction());
  $("calibrate").onclick = () => QslCalibration.open({
    model, values:correction(), onTestPrint: (cal) => printPages([], true, cal),
    onSave: (cal) => { prefs[model] = cal; savePrefs(); refresh(); }
  });
  $("drop").onclick = () => $("file-input").click();
  let imports = Promise.resolve();
  function addFiles(files) {
    const revision = importRevision;
    for (const file of files) imports = imports.then(() => readFile(file, revision));
  }
  $("file-input").onchange = (event) => {
    addFiles(Array.from(event.target.files));
    event.target.value = "";
  };
  $("drop").ondragover = (event) => { event.preventDefault(); $("drop").classList.add("dragging"); };
  $("drop").ondragleave = () => $("drop").classList.remove("dragging");
  $("drop").ondrop = (event) => {
    event.preventDefault();
    $("drop").classList.remove("dragging");
    addFiles(Array.from(event.dataTransfer.files));
  };
  $("wavelog").onclick = () => QslWavelog.open({
    onImport: loadRecords
  });
  $("clear").onclick = async () => {
    if (!example && records.length && !window.confirm("현재 인쇄 대기열의 교신 " + records.length.toLocaleString("ko-KR") + "건을 모두 비울까요?")) {
      return;
    }
    ++importRevision;
    try {
      await QslIssues.clearQueue();
      page = 0; message(""); await reloadLedger();
    } catch (error) { issueError(error); }
  };
  $("stock").onchange = (event) => { model = event.target.value; page = 0; savePrefs(); refresh(); };
  $("next").onclick = () => { page++; refresh(); };
  $("prev").onclick = () => { page--; refresh(); };
  $("sheet-view").onclick = () => { mode = "sheet"; refresh(); };
  $("list-view").onclick = () => { mode = "list"; refresh(); };
  $("help").onclick = () => $("guide").showModal();
  $("guide-close").onclick = () => $("guide").close();
  new ResizeObserver(resizePaper).observe($("canvas"));
  window.addEventListener("resize", resizePaper);
  refresh();
  reloadLedger(true).catch(issueError);
  window.addEventListener("focus", () => reloadLedger().catch(issueError));
})();
