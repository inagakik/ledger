(function () {
  'use strict';

  var STORAGE_KEY = 'tsumugi-ledger-v1';
  var TYPE_LABEL = { purchase: '仕入れ', sales: '売上' };

  // ---------- ユーティリティ ----------
  function pad(n) { return String(n).padStart(2, '0'); }

  // ローカル時刻で今日を求める（toISOString は UTC なので使わない）
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function currentMonthKey() { return todayStr().slice(0, 7); }

  function ymKey(y, m) { return y + '-' + pad(m); }
  function ymLabel(key) {
    var p = key.split('-');
    return p[0] + '年' + Number(p[1]) + '月';
  }
  function dateLabel(s) {
    var p = s.split('-');
    return p[0] + '年' + Number(p[1]) + '月' + Number(p[2]) + '日';
  }
  function yen(n) { return n.toLocaleString('ja-JP') + '円'; }

  function nextMonth(key) {
    var y = Number(key.slice(0, 4)), m = Number(key.slice(5, 7)) + 1;
    if (m > 12) { m = 1; y++; }
    return ymKey(y, m);
  }
  function monthsBetween(from, to) {
    var list = [], k = from;
    while (k <= to) { list.push(k); k = nextMonth(k); }
    return list;
  }

  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'text') e.textContent = attrs[k];
      else e.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }

  function fillSelect(select, options, value) {
    select.innerHTML = '';
    options.forEach(function (o) {
      var opt = document.createElement('option');
      opt.value = o.value; opt.textContent = o.label;
      select.appendChild(opt);
    });
    if (value !== undefined) select.value = String(value);
  }

  // ---------- データ ----------
  function load() {
    try {
      var data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(data) ? data : [];
    } catch (e) {
      return [];
    }
  }
  function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(entries)); }

  var entries = load();

  function monthOf(e) { return e.type === 'purchase' ? e.date.slice(0, 7) : e.month; }

  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function sortEntries(list) {
    return list.slice().sort(function (a, b) {
      var ka = a.type === 'purchase' ? a.date : a.month + '-00';
      var kb = b.type === 'purchase' ? b.date : b.month + '-00';
      return ka < kb ? 1 : ka > kb ? -1 : 0;
    });
  }

  // 月ごとの合計 { 'YYYY-MM': {sales, purchase} }
  function totalsByMonth() {
    var t = {};
    entries.forEach(function (e) {
      var k = monthOf(e);
      if (!t[k]) t[k] = { sales: 0, purchase: 0 };
      t[k][e.type] += e.amount;
    });
    return t;
  }

  function dataYears() {
    var ys = {};
    entries.forEach(function (e) { ys[monthOf(e).slice(0, 4)] = true; });
    ys[currentMonthKey().slice(0, 4)] = true;
    return Object.keys(ys).map(Number).sort();
  }

  // ---------- フォーム ----------
  var form = document.getElementById('entry-form');
  var inputDate = document.getElementById('input-date');
  var inputSalesYear = document.getElementById('input-sales-year');
  var inputSalesMonth = document.getElementById('input-sales-month');
  var inputAmount = document.getElementById('input-amount');
  var inputMemo = document.getElementById('input-memo');
  var formError = document.getElementById('form-error');
  var submitBtn = document.getElementById('submit-btn');
  var cancelBtn = document.getElementById('cancel-edit-btn');
  var formTitle = document.getElementById('form-title');
  var editingId = null;

  var monthOptions = [];
  for (var mi = 1; mi <= 12; mi++) monthOptions.push({ value: mi, label: String(mi) });

  function yearRangeOptions() {
    var ys = dataYears();
    var cy = Number(currentMonthKey().slice(0, 4));
    var min = Math.min(ys[0], cy - 3), max = Math.max(ys[ys.length - 1], cy + 1);
    var opts = [];
    for (var y = min; y <= max; y++) opts.push({ value: y, label: String(y) });
    return opts;
  }

  function selectedType() { return form.querySelector('input[name="type"]:checked').value; }

  function applyType() {
    var t = selectedType();
    document.getElementById('field-date').classList.toggle('hidden', t !== 'purchase');
    document.getElementById('field-month').classList.toggle('hidden', t !== 'sales');
  }

  function resetForm() {
    editingId = null;
    var cm = currentMonthKey();
    inputDate.value = todayStr();
    fillSelect(inputSalesYear, yearRangeOptions(), Number(cm.slice(0, 4)));
    fillSelect(inputSalesMonth, monthOptions, Number(cm.slice(5, 7)));
    inputAmount.value = '';
    inputMemo.value = '';
    formError.textContent = '';
    submitBtn.textContent = '追加する';
    formTitle.textContent = '記録を追加';
    cancelBtn.classList.add('hidden');
  }

  function parseAmount(s) {
    // 全角数字・カンマ・「円」を許容
    var n = s.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[,，円\s]/g, '');
    if (!/^\d+$/.test(n)) return null;
    return Number(n);
  }

  form.addEventListener('change', function (ev) {
    if (ev.target.name === 'type') applyType();
  });

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var type = selectedType();
    var amount = parseAmount(inputAmount.value);
    if (amount === null || amount <= 0) {
      formError.textContent = '金額は1以上の数字で入力してください。';
      inputAmount.focus();
      return;
    }
    var entry = { id: editingId || newId(), type: type, amount: amount, memo: inputMemo.value.trim() };
    if (type === 'purchase') {
      if (!inputDate.value) { formError.textContent = '日付を入力してください。'; return; }
      entry.date = inputDate.value;
    } else {
      entry.month = ymKey(inputSalesYear.value, inputSalesMonth.value);
    }

    if (editingId) {
      entries = entries.map(function (e) { return e.id === editingId ? entry : e; });
    } else {
      entries.push(entry);
    }
    save();
    resetForm();
    renderAll();
  });

  cancelBtn.addEventListener('click', resetForm);

  function startEdit(id) {
    var e = entries.find(function (x) { return x.id === id; });
    if (!e) return;
    resetForm();
    editingId = id;
    form.querySelector('input[name="type"][value="' + e.type + '"]').checked = true;
    applyType();
    if (e.type === 'purchase') {
      inputDate.value = e.date;
    } else {
      inputSalesYear.value = String(Number(e.month.slice(0, 4)));
      inputSalesMonth.value = String(Number(e.month.slice(5, 7)));
    }
    inputAmount.value = String(e.amount);
    inputMemo.value = e.memo || '';
    submitBtn.textContent = '更新する';
    formTitle.textContent = '記録を編集';
    cancelBtn.classList.remove('hidden');
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function deleteEntry(id) {
    var e = entries.find(function (x) { return x.id === id; });
    if (!e) return;
    var when = e.type === 'purchase' ? dateLabel(e.date) : ymLabel(e.month);
    if (!confirm(when + 'の' + TYPE_LABEL[e.type] + '（' + yen(e.amount) + '）を削除しますか？')) return;
    entries = entries.filter(function (x) { return x.id !== id; });
    if (editingId === id) resetForm();
    save();
    renderAll();
  }

  // ---------- 表示部品 ----------
  function summaryHTML(container, sales, purchase) {
    var diff = sales - purchase;
    container.innerHTML = '';
    [
      { cls: 'sales', label: '売上', v: sales },
      { cls: 'purchase', label: '仕入れ合計', v: purchase },
      { cls: 'diff', label: '差額（売上−仕入れ）', v: diff }
    ].forEach(function (s) {
      var value = el('div', { class: 'value' + (s.cls === 'diff' && s.v < 0 ? ' minus' : ''), text: yen(s.v) });
      container.appendChild(el('div', { class: 'stat ' + s.cls }, [el('div', { class: 'label', text: s.label }), value]));
    });
  }

  function entryListHTML(container, list) {
    container.innerHTML = '';
    if (!list.length) {
      container.appendChild(el('p', { class: 'empty', text: 'まだ記録がありません。' }));
      return;
    }
    var ul = el('ul', { class: 'entry-list' });
    sortEntries(list).forEach(function (e) {
      var when = e.type === 'purchase' ? dateLabel(e.date) : ymLabel(e.month) + '分';
      var whenEl = el('div', { class: 'when', text: when }, [e.memo ? el('span', { class: 'memo', text: e.memo }) : null]);
      var editBtn = el('button', { type: 'button', class: 'btn small', text: '編集' });
      var delBtn = el('button', { type: 'button', class: 'btn small danger', text: '削除' });
      editBtn.addEventListener('click', function () { startEdit(e.id); });
      delBtn.addEventListener('click', function () { deleteEntry(e.id); });
      ul.appendChild(el('li', { class: 'entry' }, [
        el('span', { class: 'badge ' + e.type, text: TYPE_LABEL[e.type] }),
        whenEl,
        el('div', { class: 'amount', text: yen(e.amount) }),
        el('div', { class: 'actions' }, [editBtn, delBtn])
      ]));
    });
    container.appendChild(ul);
  }

  function monthTableHTML(container, months, totals, skipEmpty) {
    container.innerHTML = '';
    if (months.length < 2) return; // 1か月だけなら上の集計で十分
    var tbody = el('tbody');
    var sumS = 0, sumP = 0;
    months.forEach(function (k) {
      if (skipEmpty && !totals[k]) return; // 「すべて」では記録のない月を表から省く
      var t = totals[k] || { sales: 0, purchase: 0 };
      sumS += t.sales; sumP += t.purchase;
      var d = t.sales - t.purchase;
      tbody.appendChild(el('tr', null, [
        el('td', { text: ymLabel(k) }),
        el('td', { text: yen(t.sales) }),
        el('td', { text: yen(t.purchase) }),
        el('td', { class: d < 0 ? 'minus' : '', text: yen(d) })
      ]));
    });
    var table = el('table', null, [
      el('thead', null, [el('tr', null, ['月', '売上', '仕入れ', '差額'].map(function (h) { return el('th', { text: h }); }))]),
      tbody,
      el('tfoot', null, [el('tr', null, [
        el('td', { text: '合計' }),
        el('td', { text: yen(sumS) }),
        el('td', { text: yen(sumP) }),
        el('td', { class: sumS - sumP < 0 ? 'minus' : '', text: yen(sumS - sumP) })
      ])])
    ]);
    container.appendChild(el('div', { class: 'table-wrap' }, [table]));
  }

  // ---------- 棒グラフ（SVG） ----------
  function niceStep(max) {
    if (max <= 0) return 1000;
    var raw = max / 4;
    var pow = Math.pow(10, Math.floor(Math.log10(raw)));
    var n = raw / pow;
    var step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
    return step * pow;
  }
  function axisLabel(v) {
    if (v === 0) return '0';
    if (v >= 10000) return (v / 10000).toLocaleString('ja-JP') + '万';
    return v.toLocaleString('ja-JP');
  }

  function renderChart(months, totals) {
    var NS = 'http://www.w3.org/2000/svg';
    var box = document.getElementById('chart');
    box.innerHTML = '';
    var max = 0;
    months.forEach(function (k) {
      var t = totals[k] || { sales: 0, purchase: 0 };
      max = Math.max(max, t.sales, t.purchase);
    });
    var step = niceStep(max);
    var top = Math.max(step, Math.ceil(max / step) * step);

    var axisW = 48, right = 8, topPad = 24, bottom = 40, h = 240;
    var groupW = 56;
    var avail = (box.parentNode.clientWidth || 560) - right;
    var plotW = Math.max(avail, months.length * groupW);
    groupW = plotW / months.length;
    var left = 0;
    var w = plotW + right;
    var plotH = h - topPad - bottom;

    function s(tag, attrs, text) {
      var n = document.createElementNS(NS, tag);
      Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      if (text !== undefined) n.textContent = text;
      return n;
    }
    var svg = s('svg', { width: w, height: h, viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': '月別の売上と仕入れの棒グラフ' });
    // 目盛りは横スクロールしても見えるよう別のSVGに描く
    var axisBox = document.getElementById('chart-axis');
    axisBox.innerHTML = '';
    var axis = s('svg', { width: axisW, height: h, viewBox: '0 0 ' + axisW + ' ' + h, 'aria-hidden': 'true' });

    for (var v = 0; v <= top; v += step) {
      var y = topPad + plotH - (v / top) * plotH;
      svg.appendChild(s('line', { class: 'grid', x1: 0, x2: w, y1: y, y2: y }));
      axis.appendChild(s('text', { class: 'axis-text', x: axisW - 6, y: y + 4, 'text-anchor': 'end' }, axisLabel(v)));
    }
    axis.appendChild(s('text', { class: 'axis-text', x: 2, y: 10 }, '(円)'));
    axisBox.appendChild(axis);

    var barW = Math.min(22, groupW * 0.32);
    var prevYear = null;
    months.forEach(function (k, i) {
      var t = totals[k] || { sales: 0, purchase: 0 };
      var cx = left + groupW * i + groupW / 2;
      [['sales', cx - barW - 1], ['purchase', cx + 1]].forEach(function (b) {
        var val = t[b[0]];
        var bh = (val / top) * plotH;
        var rect = s('rect', { class: 'bar-' + b[0], x: b[1], y: topPad + plotH - bh, width: barW, height: Math.max(bh, 0), rx: 2 });
        rect.appendChild(s('title', {}, ymLabel(k) + ' ' + TYPE_LABEL[b[0]] + '：' + yen(val)));
        svg.appendChild(rect);
      });
      var yr = k.slice(0, 4);
      svg.appendChild(s('text', { class: 'axis-text', x: cx, y: h - bottom + 16, 'text-anchor': 'middle' }, Number(k.slice(5, 7)) + '月'));
      if (yr !== prevYear) {
        svg.appendChild(s('text', { class: 'axis-text', x: cx, y: h - bottom + 31, 'text-anchor': 'middle' }, yr + '年'));
        prevYear = yr;
      }
    });
    box.appendChild(svg);
    box.parentNode.scrollLeft = box.parentNode.scrollWidth; // 最新の月が見えるように
  }

  // ---------- 今月タブ ----------
  function renderCurrent() {
    var cm = currentMonthKey();
    var list = entries.filter(function (e) { return monthOf(e) === cm; });
    var t = totalsByMonth()[cm] || { sales: 0, purchase: 0 };
    document.getElementById('current-label').textContent = ymLabel(cm);
    summaryHTML(document.getElementById('current-summary'), t.sales, t.purchase);
    entryListHTML(document.getElementById('current-list'), list);
  }

  // ---------- これまでタブ ----------
  var historyMode = 'ym';
  var filterYear = document.getElementById('filter-year');
  var filterMonth = document.getElementById('filter-month');
  var rFromY = document.getElementById('range-from-year');
  var rFromM = document.getElementById('range-from-month');
  var rToY = document.getElementById('range-to-year');
  var rToM = document.getElementById('range-to-month');

  function setupHistoryFilters() {
    var ys = dataYears();
    var yv = filterYear.value || 'all';
    var mv = filterMonth.value || 'all';
    fillSelect(filterYear, [{ value: 'all', label: 'すべての年' }].concat(ys.map(function (y) { return { value: y, label: y + '年' }; })));
    filterYear.value = ys.indexOf(Number(yv)) >= 0 ? yv : 'all';
    fillSelect(filterMonth, [{ value: 'all', label: 'すべての月' }].concat(monthOptions.map(function (o) { return { value: o.value, label: o.label + '月' }; })), mv);
    filterMonth.disabled = filterYear.value === 'all';
    if (filterMonth.disabled) filterMonth.value = 'all';

    var yearOpts = ys.map(function (y) { return { value: y, label: String(y) }; });
    var cm = currentMonthKey();
    var keep = [rFromY.value, rFromM.value, rToY.value, rToM.value];
    fillSelect(rFromY, yearOpts); fillSelect(rToY, yearOpts);
    fillSelect(rFromM, monthOptions); fillSelect(rToM, monthOptions);
    if (keep[0] && ys.indexOf(Number(keep[0])) >= 0 && ys.indexOf(Number(keep[2])) >= 0) {
      rFromY.value = keep[0]; rFromM.value = keep[1]; rToY.value = keep[2]; rToM.value = keep[3];
    } else {
      // 初期値：直近6か月
      var y = Number(cm.slice(0, 4)), m = Number(cm.slice(5, 7)) - 5;
      if (m < 1) { m += 12; y--; }
      if (ys.indexOf(y) < 0) { y = ys[0]; m = 1; }
      rFromY.value = String(y); rFromM.value = String(m);
      rToY.value = cm.slice(0, 4); rToM.value = String(Number(cm.slice(5, 7)));
    }
  }

  function historyMonths() {
    var cm = currentMonthKey();
    if (historyMode === 'range') {
      var a = ymKey(rFromY.value, rFromM.value), b = ymKey(rToY.value, rToM.value);
      if (a > b) { var tmp = a; a = b; b = tmp; }
      return { months: monthsBetween(a, b), label: ymLabel(a) + '〜' + ymLabel(b) };
    }
    if (filterYear.value === 'all') {
      var keys = entries.map(monthOf).sort();
      if (!keys.length) return { months: [cm], label: 'すべての期間' };
      var last = keys[keys.length - 1] > cm ? keys[keys.length - 1] : cm;
      return { months: monthsBetween(keys[0], last), label: 'すべての期間（' + ymLabel(keys[0]) + '〜' + ymLabel(last) + '）' };
    }
    var y = Number(filterYear.value);
    if (filterMonth.value !== 'all') {
      var k = ymKey(y, filterMonth.value);
      return { months: [k], label: ymLabel(k) };
    }
    // 年のみ：今年なら今月まで（それ以降に記録があればその月まで）
    var end = 12;
    if (String(y) === cm.slice(0, 4)) {
      end = Number(cm.slice(5, 7));
      entries.forEach(function (e) {
        var mk = monthOf(e);
        if (mk.slice(0, 4) === String(y)) end = Math.max(end, Number(mk.slice(5, 7)));
      });
    }
    return { months: monthsBetween(ymKey(y, 1), ymKey(y, end)), label: y + '年' };
  }

  function renderHistory() {
    var r = historyMonths();
    var totals = totalsByMonth();
    var sumS = 0, sumP = 0;
    r.months.forEach(function (k) {
      if (totals[k]) { sumS += totals[k].sales; sumP += totals[k].purchase; }
    });
    document.getElementById('history-label').textContent = r.label;
    summaryHTML(document.getElementById('history-summary'), sumS, sumP);
    monthTableHTML(document.getElementById('history-table'), r.months, totals, historyMode === 'ym' && filterYear.value === 'all');

    var chartWrap = document.getElementById('chart-wrap');
    var showChart = r.months.length >= 2 && !document.getElementById('panel-history').classList.contains('hidden');
    chartWrap.classList.toggle('hidden', r.months.length < 2);
    if (showChart) renderChart(r.months, totals);

    var set = {};
    r.months.forEach(function (k) { set[k] = true; });
    entryListHTML(document.getElementById('history-list'), entries.filter(function (e) { return set[monthOf(e)]; }));
  }

  filterYear.addEventListener('change', function () {
    filterMonth.disabled = filterYear.value === 'all';
    if (filterMonth.disabled) filterMonth.value = 'all';
    renderHistory();
  });
  [filterMonth, rFromY, rFromM, rToY, rToM].forEach(function (s) { s.addEventListener('change', renderHistory); });

  document.querySelectorAll('.chip').forEach(function (c) {
    c.addEventListener('click', function () {
      historyMode = c.dataset.mode;
      document.querySelectorAll('.chip').forEach(function (x) { x.classList.toggle('active', x === c); });
      document.getElementById('filter-ym').classList.toggle('hidden', historyMode !== 'ym');
      document.getElementById('filter-range').classList.toggle('hidden', historyMode !== 'range');
      renderHistory();
    });
  });

  // ---------- タブ ----------
  document.querySelectorAll('.tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      document.querySelectorAll('.tab').forEach(function (t) {
        var on = t === tab;
        t.classList.toggle('active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      document.getElementById('panel-current').classList.toggle('hidden', tab.dataset.tab !== 'current');
      document.getElementById('panel-history').classList.toggle('hidden', tab.dataset.tab !== 'history');
      if (tab.dataset.tab === 'history') renderHistory(); // 表示幅に合わせてグラフを描く
    });
  });

  var resizeTimer;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(renderHistory, 200);
  });

  // ---------- Excel保存 ----------
  function exportRows() {
    var detail = [['種類', '日付', '対象月', '金額（円）', 'メモ']];
    sortEntries(entries).reverse().forEach(function (e) {
      detail.push([TYPE_LABEL[e.type], e.type === 'purchase' ? e.date : '', ymLabel(monthOf(e)), e.amount, e.memo || '']);
    });
    var totals = totalsByMonth();
    var summary = [['月', '売上（円）', '仕入れ（円）', '差額（円）']];
    Object.keys(totals).sort().forEach(function (k) {
      var t = totals[k];
      summary.push([ymLabel(k), t.sales, t.purchase, t.sales - t.purchase]);
    });
    return { detail: detail, summary: summary };
  }

  function downloadCSV(rows, filename) {
    var csv = rows.map(function (r) {
      return r.map(function (c) {
        var s = String(c);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
    var blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  document.getElementById('export-btn').addEventListener('click', function () {
    var rows = exportRows();
    var stamp = todayStr().replace(/-/g, '');
    if (window.XLSX) {
      var wb = XLSX.utils.book_new();
      var ws1 = XLSX.utils.aoa_to_sheet(rows.detail);
      ws1['!cols'] = [{ wch: 8 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 24 }];
      var ws2 = XLSX.utils.aoa_to_sheet(rows.summary);
      ws2['!cols'] = [{ wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];
      XLSX.utils.book_append_sheet(wb, ws1, '明細');
      XLSX.utils.book_append_sheet(wb, ws2, '月別集計');
      XLSX.writeFile(wb, 'tsumugi-gohan_' + stamp + '.xlsx');
    } else {
      // ライブラリを読み込めなかったときはCSV（Excelで開ける）で保存
      downloadCSV(rows.detail, 'tsumugi-gohan_meisai_' + stamp + '.csv');
      downloadCSV(rows.summary, 'tsumugi-gohan_monthly_' + stamp + '.csv');
    }
  });

  // ---------- 起動 ----------
  function renderAll() {
    setupHistoryFilters();
    renderCurrent();
    renderHistory();
  }

  resetForm();
  applyType();
  renderAll();
})();
