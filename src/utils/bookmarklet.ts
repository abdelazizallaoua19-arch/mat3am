export function generateRaqmanaBookmarkletCode(): string {
  const rawScript = `(function(){
  try {
    var clean = function(v) {
      var s = String(v == null ? '' : v);
      if (/impossible d'afficher/i.test(s)) return '';
      var d = document.createElement('div');
      d.innerHTML = s;
      return (d.textContent || d.innerText || '').replace(/\\s+/g, ' ').trim();
    };
    var norm = function(s) {
      return clean(s)
        .replace(/[\\u064B-\\u065F\\u0670]/g, '')
        .replace(/[أإآ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .toLowerCase();
    };
    var isSkipHeader = function(h) {
      var t = norm(h);
      if (!t) return true;
      return (
        t === 'صورة' || t === 'الصورة' ||
        t === 'عمليات' || t === 'العمليات' ||
        t === 'تعديل' || t === 'حذف' ||
        t === 'اجراء' || t === 'الاجراءات'
      );
    };
    var findTbl = function() {
      var all = Array.prototype.slice.call(document.querySelectorAll('table'));
      var best = null, bestScore = -1e9;
      for (var i = 0; i < all.length; i++) {
        var t = all[i];
        var ths = t.querySelectorAll('thead th');
        if (ths.length < 3) continue;
        var txt = norm(t.innerText);
        var trCount = t.querySelectorAll('tbody tr').length;
        var dtCount = 0;
        if (window.jQuery && jQuery.fn.DataTable && jQuery.fn.DataTable.isDataTable(t)) {
          try { dtCount = jQuery(t).DataTable().rows().count(); } catch (_e) {}
        }
        var rowsCount = Math.max(trCount, dtCount);
        var vis = (t.offsetParent !== null || t.getClientRects().length > 0);
        var score = (vis ? 1000 : -5000) + (rowsCount > 0 ? 500 + Math.min(rowsCount, 500) : 0) + ths.length;
        if (t.id === 'eleves' || t.id === 'listpers') score += 300;
        if (txt.indexOf('اللقب') >= 0 && txt.indexOf('الاسم') >= 0) score += 100;
        if (score > bestScore) { bestScore = score; best = t; }
      }
      return best || all[0] || null;
    };

    var tbl = findTbl();
    if (!tbl) {
      alert('لم يتم العثور على أي جدول بيانات في هذه الصفحة. يرجى فتح صفحة قوائم التلاميذ في الرقمنة أولاً.');
      return;
    }

    var theadRows = tbl.querySelectorAll('thead tr');
    var thNodeList = theadRows.length
      ? theadRows[theadRows.length - 1].querySelectorAll('th')
      : tbl.querySelectorAll('thead th');
    var ths = Array.prototype.slice.call(thNodeList);
    var rawHeaders = ths.map(function(th) { return clean(th.innerText); });
    var keepIdx = [];
    var headers = [];
    for (var h = 0; h < rawHeaders.length; h++) {
      if (!isSkipHeader(rawHeaders[h])) {
        keepIdx.push(h);
        headers.push(rawHeaders[h]);
      }
    }
    if (!headers.length) {
      alert('تعذر قراءة عناوين الجدول.');
      return;
    }

    var dt = null;
    if (window.jQuery && jQuery.fn.DataTable && jQuery.fn.DataTable.isDataTable(tbl)) {
      dt = jQuery(tbl).DataTable();
    }

    var rawRows = [];
    var rawHtmlRows = [];
    if (dt) {
      var data = dt.rows().data().toArray();
      for (var i = 0; i < data.length; i++) {
        if (Array.isArray(data[i])) {
          rawRows.push(data[i].map(clean));
          rawHtmlRows.push(data[i].map(function(v) { return String(v == null ? '' : v); }).join(' '));
        }
      }
    }
    if (!rawRows.length) {
      if (dt) { try { dt.page.len(-1).draw(); } catch (_e) {} }
      var trs = tbl.querySelectorAll('tbody tr');
      for (var j = 0; j < trs.length; j++) {
        var tds = Array.prototype.slice.call(trs[j].querySelectorAll('td')).map(function(td) { return clean(td.innerText); });
        if (tds.length >= 2) {
          rawRows.push(tds);
          rawHtmlRows.push(trs[j].innerHTML || '');
        }
      }
    }
    if (!rawRows.length) {
      alert('الجدول فارغ أو لم يكتمل تحميله بعد. انتظر ظهور البيانات ثم أعد الضغط.');
      return;
    }

    var rows = rawRows.map(function(cells) {
      var out = [];
      for (var k = 0; k < keepIdx.length; k++) {
        out.push(cells[keepIdx[k]] || '');
      }
      return out;
    });

    var buildOut = function() {
      var lines = [headers.join('\\t')];
      for (var i = 0; i < rows.length; i++) {
        lines.push(rows[i].join('\\t'));
      }
      return lines.join('\\n');
    };

    var downloadCsv = function() {
      var csvLines = [headers].concat(rows).map(function(r) {
        return r.map(function(c) { return '"' + String(c || '').replace(/"/g, '""') + '"'; }).join(';');
      }).join('\\n');
      var blob = new Blob(['\\uFEFF' + csvLines], { type: 'text/csv;charset=utf-8;' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'raqmana_canteen_students.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function() { URL.revokeObjectURL(url); }, 1500);
    };

    var finishUI = function(extraNote, onMount) {
      var out = buildOut();
      var old = document.getElementById('amatti-extract-box');
      if (old) old.remove();
      var box = document.createElement('div');
      box.id = 'amatti-extract-box';
      box.dir = 'rtl';
      box.style.cssText = 'position:fixed;top:24px;left:50%;transform:translateX(-50%);z-index:999999;width:min(620px,94vw);background:#fff;border:2px solid #0F5132;border-radius:14px;box-shadow:0 20px 50px rgba(0,0,0,.28);padding:16px;font-family:Tahoma,Arial,sans-serif;text-align:right;color:#0f172a;';

      var title = document.createElement('div');
      title.style.cssText = 'font-weight:bold;font-size:15px;color:#0F5132;margin-bottom:4px;';
      title.textContent = 'تم سحب ' + rows.length + ' تلميذاً (' + headers.length + ' عمود) من الرقمنة بنجاح';

      var desc = document.createElement('div');
      desc.style.cssText = 'font-size:12px;color:#475569;margin-bottom:10px;';
      desc.textContent = extraNote || 'اضغط زر النسخ أدناه ثم ألصق (Ctrl+V) داخل برنامج المطعم المدرسي، أو حمّل ملف CSV.';

      var ta = document.createElement('textarea');
      ta.value = out;
      ta.readOnly = true;
      ta.style.cssText = 'width:100%;height:140px;font-size:11px;direction:ltr;text-align:left;border:1px solid #cbd5e1;border-radius:8px;padding:8px;background:#f8fafc;box-sizing:border-box;';

      var bar = document.createElement('div');
      bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;justify-content:flex-start;';

      var btnCopy = document.createElement('button');
      btnCopy.type = 'button';
      btnCopy.textContent = 'نسخ الكل للحافظة (' + rows.length + ' سطر)';
      btnCopy.style.cssText = 'background:#0F5132;color:#fff;border:none;border-radius:8px;padding:9px 16px;font-weight:bold;font-size:13px;cursor:pointer;';

      var doCopy = function(labelText) {
        out = buildOut();
        ta.value = out;
        ta.select();
        ta.setSelectionRange(0, 999999);
        try { document.execCommand('copy'); } catch (_e) {}
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(out).catch(function() {});
        }
        btnCopy.textContent = labelText || 'تم النسخ! ألصق الآن في برنامج المطعم';
        btnCopy.style.background = '#15803D';
      };
      btnCopy.onclick = function() { doCopy('تم النسخ! ألصق الآن في برنامج المطعم'); };

      var btnCsv = document.createElement('button');
      btnCsv.type = 'button';
      btnCsv.textContent = 'تحميل ملف CSV';
      btnCsv.style.cssText = 'background:#f1f5f9;color:#0f172a;border:1px solid #cbd5e1;border-radius:8px;padding:9px 14px;font-weight:bold;font-size:12px;cursor:pointer;';
      btnCsv.onclick = function() { downloadCsv(); };

      var btnClose = document.createElement('button');
      btnClose.type = 'button';
      btnClose.textContent = 'إغلاق';
      btnClose.style.cssText = 'background:#e2e8f0;color:#334155;border:none;border-radius:8px;padding:9px 14px;font-size:13px;cursor:pointer;';
      btnClose.onclick = function() { box.remove(); };

      bar.appendChild(btnCopy);
      bar.appendChild(btnCsv);
      bar.appendChild(btnClose);
      box.appendChild(title);
      box.appendChild(desc);
      box.appendChild(ta);
      box.appendChild(bar);
      document.body.appendChild(box);

      if (onMount) {
        onMount({
          box: box,
          title: title,
          desc: desc,
          ta: ta,
          bar: bar,
          btnCopy: btnCopy,
          btnClose: btnClose,
          refresh: function() { out = buildOut(); ta.value = out; },
          doCopy: doCopy
        });
        return;
      }
      ta.select();
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(out).then(function() {
            btnCopy.textContent = 'تم النسخ تلقائياً! ألصق في برنامج المطعم';
          }).catch(function() {});
        }
      } catch (_e) {}
    };

    var studentIdColIdx = -1;
    var lastNameColIdx = -1;
    for (var c = 0; c < headers.length; c++) {
      var nc = norm(headers[c]);
      if (studentIdColIdx < 0 && (nc.indexOf('رقم التعريف') >= 0 || nc.indexOf('التعريف المدرسي') >= 0)) studentIdColIdx = c;
      if (lastNameColIdx < 0 && nc.indexOf('لقب') >= 0) lastNameColIdx = c;
    }
    var hasGuardianCol = headers.some(function(hd) {
      var n = norm(hd);
      return n.indexOf('ولي') >= 0 || n.indexOf('هاتف') >= 0;
    });
    var isElevesPage = location.hostname.indexOf('amatti') >= 0 && location.pathname.indexOf('/scolarite/dossier_eleves') >= 0;

    if (isElevesPage && studentIdColIdx >= 0 && !hasGuardianCol) {
      var gIdx = headers.length;
      headers.push('اسم الولي');
      headers.push('هاتف الولي');
      for (var r0 = 0; r0 < rows.length; r0++) {
        rows[r0].push('');
        rows[r0].push('');
      }
      var elAnSch = document.getElementById('annee_school'), elAnAct = document.getElementById('annee_act');
      var anneeVal = (elAnSch && elAnSch.value) || (elAnAct && elAnAct.value) || '';
      finishUI('جاري سحب هاتف الولي (' + 0 + ' / ' + rows.length + ')...', function(ui) {
        var stopped = false;
        var btnStop = document.createElement('button');
        btnStop.type = 'button';
        btnStop.textContent = 'إيقاف ونسخ المتاح الآن';
        btnStop.style.cssText = 'background:#fef3c7;color:#92400e;border:1px solid #fcd34d;border-radius:8px;padding:9px 12px;font-weight:bold;font-size:12px;cursor:pointer;';
        btnStop.onclick = function() {
          stopped = true;
          btnStop.style.display = 'none';
          ui.refresh();
          ui.desc.textContent = 'تم الإيقاف المؤقت. اضغط «نسخ الكل» للصق البيانات المسحوبة.';
          ui.doCopy('تم نسخ المتاح! ألصق الآن في البرنامج');
        };
        ui.bar.insertBefore(btnStop, ui.btnClose);

        var queue = [];
        for (var q = 0; q < rows.length; q++) {
          if (clean(rows[q][studentIdColIdx])) queue.push(q);
        }
        var total = queue.length, cursor = 0, done = 0, filled = 0;
        var finalize = function() {
          if (stopped || !document.getElementById('amatti-extract-box')) return;
          btnStop.style.display = 'none';
          ui.refresh();
          ui.desc.textContent = 'اكتمل سحب التلاميذ مع هواتف الأولياء (' + filled + ' / ' + rows.length + ')! اضغط نسخ ثم ألصق في برنامج المطعم.';
          ui.ta.select();
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(ui.ta.value).then(function() {
                ui.btnCopy.textContent = 'تم النسخ تلقائياً! ألصق في البرنامج';
                ui.btnCopy.style.background = '#15803D';
              }).catch(function() {});
            }
          } catch (_e) {}
        };
        if (!total) { finalize(); return; }
        var worker = function() {
          if (stopped || !document.getElementById('amatti-extract-box')) return;
          if (cursor >= total) return;
          var rIdx = queue[cursor++];
          var mat = clean(rows[rIdx][studentIdColIdx]);
          fetch(location.origin + '/scolarite/dossier_eleves/eleves/info_civil', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
              'X-Requested-With': 'XMLHttpRequest'
            },
            body: 'mat=' + encodeURIComponent(mat) + '&annee=' + encodeURIComponent(anneeVal)
          })
          .then(function(res) { return res.ok ? res.json() : null; })
          .then(function(d) {
            if (d && typeof d === 'object') {
              var father = clean(d.nom_pere);
              var ln = lastNameColIdx >= 0 ? clean(rows[rIdx][lastNameColIdx]) : '';
              var gName = father
                ? (ln && father.indexOf(ln) < 0 && father.split(' ').length < 2 ? ln + ' ' + father : father)
                : clean(d.nom_mere || d.prenom_mere || '');
              var gPhone = clean(d.tel);
              rows[rIdx][gIdx] = gName;
              rows[rIdx][gIdx + 1] = gPhone;
              if (gName || gPhone) filled++;
            }
          })
          .catch(function() {})
          .finally(function() {
            done++;
            if (stopped || !document.getElementById('amatti-extract-box')) return;
            if (done % 5 === 0 || done === total) {
              ui.desc.textContent = 'جاري سحب هواتف الأولياء (' + done + ' / ' + total + ') — تم العثور على ' + filled + '...';
            }
            if (done % 25 === 0) ui.refresh();
            if (done >= total) finalize();
            else worker();
          });
        };
        var workersCount = Math.min(4, total);
        for (var w = 0; w < workersCount; w++) worker();
      });
    } else {
      finishUI();
    }
  } catch (err) {
    alert('تعذر السحب: ' + (err && err.message ? err.message : err));
  }
})();`;

  const minified = rawScript.replace(/\n\s*/g, ' ').trim();
  return 'javascript:' + encodeURIComponent(minified);
}
