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

  function capacity() {
    const stock = QslSheet.stocks[model];
    return stock.rows * stock.columns;
  }

  function refresh() {
    const stock = QslSheet.stocks[model];
    const n = capacity();
    const pages = Math.max(1, Math.ceil(records.length / n));
    page = Math.min(Math.max(0, page), pages - 1);
    const first = page * n;
    const visible = records.slice(first, first + n);
    const cal = correction();
    $("stock").value = model;
    $("source-name").textContent = sourceName || "교신 파일 없음";
    $("source-detail").textContent = sourceName ? records.length.toLocaleString("ko-KR") + "건" + (example ? " · 예제 데이터" : " · 교신 기록") : "ADIF 또는 Cloudlog에서 가져오세요";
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
      resizePaper();
    } else {
      const rows = visible.map((r, i) => {
        const label = !example && issued.get(recordKeys[first+i]);
        r = label?.record || r;
        const row = document.createElement("tr");
        for (const text of [first + i + 1, r.call, [r.date, r.time].filter(Boolean).join(" / "), [r.band, r.freq && r.freq + " MHz"].filter(Boolean).join(" / "), r.mode, [r.rstSent || "—", r.rstRcvd || "—"].join(" / "), example ? "예제" : label ? "출력 완료" : "미출력", label?.record.serial || "—"]) {
          const cell = row.insertCell();
          cell.textContent = text || "—";
        }
        return row;
      });
      $("rows").replaceChildren(...rows);
    }
    $("page-count").textContent = records.length ? "현재 시트 " + visible.length + "건 · 전체 " + records.length.toLocaleString("ko-KR") + "건" : "교신 기록 없음";
    $("page-number").textContent = (page + 1) + " / " + pages;
    $("prev").disabled = page === 0;
    $("next").disabled = page === pages - 1;
    $("print").disabled = !records.length || busy || (!example && !storageReady);
  }

  function loadText(text, name) {
    const {records: imported, warnings} = QslAdif.parseAdif(text);
    if (!imported.length) {
      message((warnings.join(" ") || "교신 기록을 찾지 못했습니다.") + " 현재 목록을 유지합니다.");
      return;
    }
    records = imported;
    recordKeys = QslIssues.keys(records);
    sourceName = name;
    page = 0;
    example = false;
    refresh();
    message(warnings.join(" "));
  }

  async function readFile(file) {
    if (!file) return;
    const request = ++importRevision;
    if (!/\.(adi|adif)$/i.test(file.name)) {
      message(".adi 또는 .adif 파일을 선택하세요.");
      return;
    }
    try {
      const data = await file.arrayBuffer();
      if (request === importRevision) loadText(QslAdif.decodeAdif(data), file.name);
    } catch {
      if (request === importRevision) message("파일을 읽지 못했습니다. 파일을 다시 선택하세요.");
    }
  }

  function printPages(items, test, cal, paperModel = model) {
    const pages = document.createDocumentFragment();
    if (test) {
      pages.append(QslSheet.renderPage([], cal, {test:true, model:paperModel}));
    } else {
      const stock = QslSheet.stocks[paperModel];
      const n = stock.rows * stock.columns;
      for (let i = 0; i < items.length; i += n) {
        pages.append(QslSheet.renderPage(items.slice(i,i+n), cal, {model:paperModel}));
      }
    }
    $("print-pages").replaceChildren(pages);
    printPrepared = true;
    window.print();
  }
  function showResult(job) {
    currentJob = job;
    const entries = job.entries;
    $("job-summary").textContent = job.source + " · 폼텍 " + job.model + " · " + entries.length + "건 · 첫 번호 " + entries[0].record.serial;
    $("job-error").textContent = "";
    if (!$("result-dialog").open) $("result-dialog").showModal();
  }
  function printJob(job) {
    printPages(job.entries.map(e => e.record), false, job.cal, job.model);
  }
  async function startPrint() {
    if (busy || !records.length) return;
    if (example) {
      printPages(records.map(previewRecord), false, correction());
      return;
    }
    busy = true;
    refresh();
    try {
      const {job, existing} = await QslIssues.reserve(records,recordKeys,sourceName,model,correction());
      showResult(job);
      if (!existing) printJob(job);
    } catch (error) { issueError(error); }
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
  $("load-issued").onclick = () => {
    const entry = issued.get($("archive-label").value);
    if (!entry) return;
    ++importRevision;
    records = [entry.record]; recordKeys = [entry.key]; example = false;
    sourceName = "출력 기록 " + entry.record.serial; page = 0;
    $("archive").close(); message(""); refresh();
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
  $("file-input").onchange = (event) => {
    readFile(event.target.files[0]);
    event.target.value = "";
  };
  $("drop").ondragover = (event) => { event.preventDefault(); $("drop").classList.add("dragging"); };
  $("drop").ondragleave = () => $("drop").classList.remove("dragging");
  $("drop").ondrop = (event) => {
    event.preventDefault();
    $("drop").classList.remove("dragging");
    readFile(event.dataTransfer.files[0]);
  };
  $("cloudlog").onclick = () => QslCloudlog.open({
    onImport: (adif, name) => { ++importRevision; loadText(adif, name); }
  });
  $("clear").onclick = () => {
    ++importRevision; records = []; example = false; sourceName = ""; page = 0;
    message(""); refresh();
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
