/* Physical dimensions and positions are in millimetres on portrait A4. */
(() => {
  'use strict';

  const stocks = Object.freeze({
    '3105': Object.freeze({
      model: '3105', columns: 3, rows: 7, width: 63.5, height: 38.1,
      left: 8, top: 15.8, pitchX: 66, pitchY: 38.1,
    }),
    '3106': Object.freeze({
      model: '3106', columns: 3, rows: 8, width: 64, height: 34,
      left: 6.5, top: 12.5, pitchX: 66.5, pitchY: 34,
    }),
  });

  function batchPlan(model, count) {
    const stock = stocks[model];
    const capacity = stock.columns * stock.rows;
    const sheets = Math.floor(count / capacity);
    const printable = sheets * capacity;
    return {capacity, sheets, printable, remainder:count - printable};
  }

  function correction(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }

  function position(row, column, cal = {}, model = '3105') {
    const stock = stocks[model];
    return {
      x: stock.left + correction(cal.x) + column * (stock.pitchX + correction(cal.dx)),
      y: stock.top + correction(cal.y) + row * (stock.pitchY + correction(cal.dy)),
    };
  }

  function fitsPage(cal = {}, model = '3105') {
    const stock = stocks[model];
    const first = position(0, 0, cal, model);
    const last = position(stock.rows - 1, stock.columns - 1, cal, model);
    return first.x >= 0 && first.y >= 0 && last.x >= first.x && last.y >= first.y
      && last.x + stock.width <= 210.000001 && last.y + stock.height <= 297.000001;
  }

  function element(tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function caption(text) {
    return element('span', 'qsl-caption', text);
  }

  function content(record) {
    const label = element('div', 'qsl-content');
    const destination = element('div', 'qsl-destination');
    const call = element('strong', 'qsl-call', record.call);
    if (record.call.length > 15) call.classList.add('qsl-call-long');
    const top = element('div', 'qsl-top');
    top.append(caption('TO'), element('b', 'qsl-serial', record.serial || ''));
    destination.append(top, call);
    label.append(destination);

    if (record.date || record.time) {
      const when = element('div', 'qsl-when');
      if (record.date) when.append(element('span', '', record.date));
      if (record.time) when.append(element('span', '', record.time + ' UTC'));
      label.append(when);
    }
    const radio = [record.band, record.freq ? record.freq + ' MHz' : '', record.mode].filter(Boolean);
    if (radio.length) label.append(element('div', 'qsl-radio', radio.join(' · ')));

    if (record.rstSent || record.rstRcvd || record.station) {
      const footer = element('div', 'qsl-footer');
      if (record.rstSent || record.rstRcvd) {
        const reports = element('div', 'qsl-reports');
        if (record.rstSent) reports.append(caption('TX'), element('b', '', record.rstSent));
        if (record.rstRcvd) reports.append(caption('RX'), element('b', '', record.rstRcvd));
        footer.append(reports);
      }
      if (record.station) {
        const from = element('div', 'qsl-from');
        from.append(caption('DE'), element('b', '', record.station));
        footer.append(from);
      }
      label.append(footer);
    }
    return label;
  }

  function calibrationSlot(slot, number, row, column) {
    slot.classList.add('qsl-target');
    slot.append(
      element('span', 'qsl-target-number', String(number).padStart(2, '0')),
      element('i', 'qsl-cross'),
      element('span', 'qsl-target-position', (row + 1) + '행 ' + (column + 1) + '열')
    );
  }

  function renderPage(records = [], cal = {}, { test = false, model = '3105' } = {}) {
    const stock = stocks[model];
    const sheet = element('div', 'label-sheet');
    sheet.dataset.model = model;
    if (test) sheet.classList.add('qsl-test-sheet');
    for (let i = 0; i < stock.rows * stock.columns; i += 1) {
      const row = Math.floor(i / stock.columns);
      const column = i % stock.columns;
      const point = position(row, column, cal, model);
      const slot = element('div', 'qsl-slot');
      slot.dataset.slot = i + 1;
      slot.style.left = point.x + 'mm';
      slot.style.top = point.y + 'mm';
      slot.style.width = stock.width + 'mm';
      slot.style.height = stock.height + 'mm';
      if (test) {
        calibrationSlot(slot, i + 1, row, column);
      } else if (records[i]?.call) {
        slot.classList.add('qsl-occupied');
        slot.append(content(records[i]));
      }
      sheet.append(slot);
    }
    return sheet;
  }

  const api = Object.freeze({ stock: stocks['3105'], stocks, batchPlan, position, fitsPage, renderPage });
  globalThis.QslSheet = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
