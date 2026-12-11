/*
 * Month Worksheet: PDF and Word (.docx) export.
 * Builds a document that looks like the original spreadsheet template.
 * The libraries are loaded only when an export is requested.
 */
(function (root) {
  'use strict';

  // Template colours (from the spreadsheet).
  var C = {
    dark: [47, 62, 70],      // 2F3E46  section title
    head: [230, 236, 239],   // E6ECEF  table header
    stripe: [245, 247, 248], // F5F7F8  every other row
    offFill: [253, 242, 242],// FDF2F2  OFF / leave rows
    offText: [180, 35, 24],  // B42318
    note: [0, 90, 156],      // 005A9C  comments such as FULL
    total: [213, 227, 235],  // D5E3EB  totals
    line: [200, 206, 210],
    text: [25, 25, 25]
  };

  function hex(rgb) {
    return rgb.map(function (v) { return (v < 16 ? '0' : '') + v.toString(16); }).join('').toUpperCase();
  }

  /* The built-in PDF fonts only cover Western European letters: turn "ł", "ś", "ż"... into "l", "s", "z". */
  function pdfSafe(s) {
    return String(s == null ? '' : s)
      .replace(/ł/g, 'l').replace(/Ł/g, 'L')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[–—]/g, '-')
      .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
  }

  /* ---------------- PDF ---------------- */

  function buildPdf(report, jsPDF) {
    var doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    var W = 210, M = 14;
    var rows = report.rows;

    doc.setProperties({ title: pdfSafe(report.title + ' - ' + report.monthName + ' ' + report.year) });

    doc.setTextColor.apply(doc, C.text);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('Month Worksheet', W / 2, 16, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.text('Name: ' + pdfSafe(report.name), M, 24);
    doc.text('Date: ' + report.dateLabel, W - M, 24, { align: 'right' });

    var base = {
      theme: 'grid',
      margin: { left: M, right: M },
      styles: { font: 'helvetica', fontSize: 9, cellPadding: { top: 1.15, bottom: 1.15, left: 1.8, right: 1.8 }, lineColor: C.line, lineWidth: 0.2, textColor: C.text, valign: 'middle' },
      headStyles: { fillColor: C.head, textColor: C.text, fontStyle: 'bold' },
      footStyles: { fillColor: C.total, textColor: C.text, fontStyle: 'bold' }
    };

    doc.autoTable(Object.assign({}, base, {
      startY: 28,
      head: [['Lp.', 'Line (Duty)', 'Shift', 'Total Hours', 'Comments']],
      body: rows.map(function (r) { return [r.lp, pdfSafe(r.line), r.shift, r.total, pdfSafe(r.comment)]; }),
      foot: [['', '', 'Total', report.totalWork, '']],
      alternateRowStyles: { fillColor: C.stripe },
      columnStyles: {
        0: { halign: 'center', cellWidth: 12 },
        1: { cellWidth: 30 },
        2: { cellWidth: 32 },
        3: { cellWidth: 46 }
      },
      didParseCell: function (data) {
        if (data.section !== 'body') return;
        var r = rows[data.row.index];
        if (r.kind === 'off' || r.kind === 'leave') {
          data.cell.styles.fillColor = C.offFill;
          if (data.column.index === 1 || data.column.index === 4) {
            data.cell.styles.textColor = C.offText;
            data.cell.styles.fontStyle = 'bold';
          }
        } else if (data.column.index === 4 && r.comment) {
          data.cell.styles.textColor = C.note;
          data.cell.styles.fontStyle = 'bold';
        }
      }
    }));

    var leaveBody = report.leaves.length
      ? report.leaves.map(function (l) { return [l.date, l.type, l.hours, l.notes]; })
      : [[{ content: 'No leave this month', colSpan: 4, styles: { textColor: [120, 120, 120], fontStyle: 'italic' } }]];

    doc.autoTable(Object.assign({}, base, {
      startY: doc.lastAutoTable.finalY + 6,
      head: [
        [{ content: 'LEAVE SUMMARY (' + report.monthUpper + ')', colSpan: 4, styles: { fillColor: C.dark, textColor: [255, 255, 255] } }],
        ['Date', 'Type', 'Hours', 'Notes']
      ],
      body: leaveBody,
      foot: [['TOTAL LEAVE', report.leaveDaysLabel, '', report.leaveHoursLabel]],
      columnStyles: { 0: { cellWidth: 42 }, 1: { cellWidth: 40 }, 2: { cellWidth: 30 } },
      rowPageBreak: 'avoid'
    }));

    doc.autoTable(Object.assign({}, base, {
      startY: doc.lastAutoTable.finalY + 5,
      body: [[
        { content: 'GRAND TOTAL', styles: { fillColor: C.total, fontStyle: 'bold' } },
        { content: report.grandTotal, styles: { fontStyle: 'bold' } }
      ]],
      styles: Object.assign({}, base.styles, { fontSize: 10.5 }),
      tableWidth: 100,
      margin: { left: W - M - 100, right: M },
      columnStyles: { 0: { cellWidth: 38 } }
    }));

    return doc.output('blob');
  }

  /* ---------------- Word (.docx) ---------------- */

  function buildDocx(report, D) {
    var FONT = 'Calibri';
    var SIZE = 19; // half-points (9.5 pt)
    var PAGE_W = 11906, MARGIN = 1000, USABLE = PAGE_W - 2 * MARGIN;
    var border = { style: D.BorderStyle.SINGLE, size: 4, color: hex(C.line) };
    var borders = { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border };

    function run(text, o) {
      o = o || {};
      return new D.TextRun({ text: String(text == null ? '' : text), bold: !!o.bold, italics: !!o.italics, color: o.color || hex(C.text), size: o.size || SIZE, font: FONT });
    }

    function cell(text, width, o) {
      o = o || {};
      var opts = {
        width: { size: width, type: D.WidthType.DXA },
        margins: { top: 25, bottom: 25, left: 90, right: 90 },
        verticalAlign: D.VerticalAlign.CENTER,
        children: [new D.Paragraph({ alignment: o.align || D.AlignmentType.LEFT, spacing: { before: 0, after: 0 }, children: [run(text, o)] })]
      };
      if (o.fill) opts.shading = { type: D.ShadingType.CLEAR, color: 'auto', fill: hex(o.fill) };
      if (o.span) opts.columnSpan = o.span;
      return new D.TableCell(opts);
    }

    function table(widths, rows) {
      return new D.Table({
        width: { size: widths.reduce(function (a, b) { return a + b; }, 0), type: D.WidthType.DXA },
        columnWidths: widths,
        layout: D.TableLayoutType.FIXED,
        borders: borders,
        rows: rows
      });
    }

    function gap(after) { return new D.Paragraph({ spacing: { before: 0, after: after }, children: [] }); }

    // Main table
    var mw = [700, 1700, 1900, 2700, USABLE - 700 - 1700 - 1900 - 2700];
    var head = new D.TableRow({
      tableHeader: true,
      children: ['Lp.', 'Line (Duty)', 'Shift', 'Total Hours', 'Comments'].map(function (h, i) {
        return cell(h, mw[i], { bold: true, fill: C.head, align: i === 0 ? D.AlignmentType.CENTER : undefined });
      })
    });
    var body = report.rows.map(function (r, idx) {
      var off = r.kind === 'off' || r.kind === 'leave';
      var fill = off ? C.offFill : (idx % 2 === 1 ? C.stripe : null);
      var offStyle = off ? { bold: true, color: hex(C.offText) } : {};
      var noteStyle = !off && r.comment ? { bold: true, color: hex(C.note) } : {};
      return new D.TableRow({
        cantSplit: true,
        children: [
          cell(r.lp, mw[0], { fill: fill, align: D.AlignmentType.CENTER }),
          cell(r.line, mw[1], Object.assign({ fill: fill }, offStyle)),
          cell(r.shift, mw[2], { fill: fill }),
          cell(r.total, mw[3], { fill: fill }),
          cell(r.comment, mw[4], Object.assign({ fill: fill }, off ? offStyle : noteStyle))
        ]
      });
    });
    var foot = new D.TableRow({
      children: [
        cell('', mw[0], { fill: C.total }),
        cell('', mw[1], { fill: C.total }),
        cell('Total', mw[2], { fill: C.total, bold: true }),
        cell(report.totalWork, mw[3], { fill: C.total, bold: true }),
        cell('', mw[4], { fill: C.total })
      ]
    });

    // Leave summary
    var lw = [2400, 2300, 1700, USABLE - 2400 - 2300 - 1700];
    var leaveRows = [
      new D.TableRow({ children: [cell('LEAVE SUMMARY (' + report.monthUpper + ')', USABLE, { span: 4, bold: true, fill: C.dark, color: 'FFFFFF' })] }),
      new D.TableRow({ children: ['Date', 'Type', 'Hours', 'Notes'].map(function (h, i) { return cell(h, lw[i], { bold: true, fill: C.head }); }) })
    ];
    if (report.leaves.length) {
      report.leaves.forEach(function (l) {
        leaveRows.push(new D.TableRow({ children: [cell(l.date, lw[0]), cell(l.type, lw[1]), cell(l.hours, lw[2]), cell(l.notes, lw[3])] }));
      });
    } else {
      leaveRows.push(new D.TableRow({ children: [cell('No leave this month', USABLE, { span: 4, italics: true, color: '787878' })] }));
    }
    leaveRows.push(new D.TableRow({
      children: [
        cell('TOTAL LEAVE', lw[0], { bold: true, fill: C.head }),
        cell(report.leaveDaysLabel, lw[1], { bold: true, fill: C.head }),
        cell('', lw[2], { fill: C.head }),
        cell(report.leaveHoursLabel, lw[3], { bold: true, fill: C.head })
      ]
    }));

    // Grand total (right side, like the template)
    var gw = [USABLE - 5800, 2200, 3600];
    var none = { style: D.BorderStyle.NONE, size: 0, color: 'FFFFFF' };
    var grand = new D.Table({
      width: { size: USABLE, type: D.WidthType.DXA },
      columnWidths: gw,
      layout: D.TableLayoutType.FIXED,
      borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none },
      rows: [new D.TableRow({
        children: [
          cell('', gw[0]),
          new D.TableCell({
            width: { size: gw[1], type: D.WidthType.DXA },
            borders: { top: border, bottom: border, left: border, right: border },
            shading: { type: D.ShadingType.CLEAR, color: 'auto', fill: hex(C.total) },
            margins: { top: 40, bottom: 40, left: 90, right: 90 },
            children: [new D.Paragraph({ spacing: { before: 0, after: 0 }, children: [run('GRAND TOTAL', { bold: true, size: 21 })] })]
          }),
          new D.TableCell({
            width: { size: gw[2], type: D.WidthType.DXA },
            borders: { top: border, bottom: border, left: border, right: border },
            margins: { top: 40, bottom: 40, left: 90, right: 90 },
            children: [new D.Paragraph({ spacing: { before: 0, after: 0 }, children: [run(report.grandTotal, { bold: true, size: 21 })] })]
          })
        ]
      })]
    });

    var doc = new D.Document({
      creator: 'Month Worksheet',
      title: report.title + ' - ' + report.monthName + ' ' + report.year,
      styles: { default: { document: { run: { font: FONT, size: SIZE } } } },
      sections: [{
        properties: { page: { size: { width: PAGE_W, height: 16838 }, margin: { top: 800, bottom: 800, left: MARGIN, right: MARGIN } } },
        children: [
          new D.Paragraph({ alignment: D.AlignmentType.CENTER, spacing: { before: 0, after: 120 }, children: [run('Month Worksheet', { bold: true, size: 32 })] }),
          new D.Paragraph({
            spacing: { before: 0, after: 120 },
            tabStops: [{ type: D.TabStopType.RIGHT, position: USABLE }],
            children: [
              run('Name: ' + report.name, { size: 21 }),
              new D.TextRun({ children: [new D.Tab(), 'Date: ' + report.dateLabel], size: 21, font: FONT, color: hex(C.text) })
            ]
          }),
          table(mw, [head].concat(body, [foot])),
          gap(200),
          table(lw, leaveRows),
          gap(160),
          grand
        ]
      }]
    });
    return doc;
  }

  /* ---------------- Browser glue ---------------- */

  var loaded = {};
  function loadScript(src) {
    if (!loaded[src]) {
      loaded[src] = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = src;
        s.onload = resolve;
        s.onerror = function () { delete loaded[src]; reject(new Error('Could not load ' + src)); };
        document.head.appendChild(s);
      });
    }
    return loaded[src];
  }

  function makePdf(report) {
    return loadScript('vendor/jspdf.umd.min.js')
      .then(function () { return loadScript('vendor/jspdf.plugin.autotable.min.js'); })
      .then(function () {
        var blob = buildPdf(report, root.jspdf.jsPDF);
        return new File([blob], root.MWCore.fileBaseName(report) + '.pdf', { type: 'application/pdf' });
      });
  }

  function makeDocx(report) {
    return loadScript('vendor/docx.iife.js').then(function () {
      return root.docx.Packer.toBlob(buildDocx(report, root.docx));
    }).then(function (blob) {
      return new File([blob], root.MWCore.fileBaseName(report) + '.docx', {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      });
    });
  }

  var api = { buildPdf: buildPdf, buildDocx: buildDocx, makePdf: makePdf, makeDocx: makeDocx, pdfSafe: pdfSafe };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MWExport = api;
})(typeof window !== 'undefined' ? window : globalThis);
