// Keep issued labels and the unfinished print job across browser restarts.
(() => {
  "use strict";
  let database;
  function open() {
    if (!database) database = new Promise((resolve, reject) => {
      const req = indexedDB.open("qsl-press-issues", 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("labels", {keyPath:"key"});
        req.result.createObjectStore("jobs");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return database;
  }

  // All tabs reserve/confirm inside a single IndexedDB transaction.
  async function transaction(mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(["labels", "jobs"], mode);
      const labels = tx.objectStore("labels");
      const jobs = tx.objectStore("jobs");
      const all = labels.getAll();
      const pending = jobs.get("pending");
      const queue = jobs.get("queue");
      let result, failure;
      queue.onsuccess = () => {
        try { result = action({issued:all.result, pending:pending.result, queue:queue.result, labels, jobs}); }
        catch (error) { failure = error; tx.abort(); }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error || new Error("저장 작업이 중단되었습니다."));
    });
  }

  function keys(records) {
    const counts = new Map();
    return records.map(r => {
      const time = r.time.length === 5 ? r.time + ":00" : r.time;
      const band = r.band || (r.freq ? String(Number(r.freq)) : "");
      const identity = JSON.stringify([r.call,r.station,r.date,time,band,r.mode,
        ...(!r.date || !time ? [r.freq,r.rstSent,r.rstRcvd] : [])]);
      const occurrence = counts.get(identity) || 0;
      counts.set(identity, occurrence + 1);
      return identity + "/" + occurrence;
    });
  }
  function serial(year, n) {
    return "#" + String(year).slice(-2) + "-" + String(n).padStart(4, "0");
  }
  function enqueue(entries, reprint = false) {
    return transaction("readwrite", ({issued, queue = [], jobs}) => {
      const known = new Set(queue.map(e => e.key));
      if (!reprint) for (const label of issued) known.add(label.key);
      const added = entries.filter(e => !known.has(e.key));
      jobs.put(queue.concat(added), "queue");
      return added.length;
    });
  }

  function clearQueue() {
    return transaction("readwrite", ({pending, jobs}) => {
      if (pending) throw new Error("진행 중인 인쇄 결과를 먼저 확인하세요.");
      jobs.put([], "queue");
    });
  }

  function reserve(recordKeys, source, model, cal) {
    return transaction("readwrite", ({issued, pending, queue = [], jobs}) => {
      if (pending) return {job:pending, existing:true};
      const {printable} = QslSheet.batchPlan(model, recordKeys.length);
      if (!printable) throw new Error("용지 한 장을 채울 교신이 더 필요합니다.");
      const batch = queue.slice(0, printable);
      if (batch.length !== printable || batch.some((e,i) => e.key !== recordKeys[i])) {
        throw new Error("대기열이 변경되었습니다. 목록을 확인하고 다시 인쇄하세요.");
      }
      const year = new Date().getFullYear();
      const byKey = new Map(issued.map(label => [label.key, label]));
      let last = issued.reduce((n, label) => label.year === year ? Math.max(n, label.number) : n, 0);
      const entries = batch.map(({record, key}) => {
        if (byKey.has(key)) return byKey.get(key);
        if (++last > 9999) throw new Error(year + "년 발행번호 9999개를 초과합니다. 이 작업은 발행되지 않았습니다.");
        return {key, year, number:last, record:{...record, serial:serial(year,last)}};
      });
      const job = {id:crypto.randomUUID(), source, model, cal, entries};
      jobs.put(job, "pending");
      return {job, existing:false};
    });
  }
  function finish(id, printed) {
    return transaction("readwrite", ({pending, queue = [], labels, jobs}) => {
      if (pending?.id !== id) throw new Error("다른 탭에서 이 작업을 처리했습니다. 출력 기록을 확인하세요.");
      if (printed) {
        const at = new Date().toISOString();
        for (const entry of pending.entries) {
          labels.put({...entry, firstPrinted:entry.firstPrinted || at, lastPrinted:at,
            printCount:(entry.printCount || 0) + 1});
        }
        const completed = new Set(pending.entries.map(e => e.key));
        jobs.put(queue.filter(e => !completed.has(e.key)), "queue");
      } else {
        // Older jobs may have been reserved before there was a persistent queue.
        const queued = new Set(queue.map(e => e.key));
        const missing = pending.entries.filter(e => !queued.has(e.key))
          .map(({key, record}) => ({key, record, source:pending.source}));
        if (missing.length) jobs.put(missing.concat(queue), "queue");
      }
      jobs.delete("pending");
    });
  }
  globalThis.QslIssues = {keys, serial, enqueue, clearQueue, reserve, finish,
    read:() => transaction("readonly",({issued, pending, queue}) => ({labels:issued, pending, queue}))};
})();
