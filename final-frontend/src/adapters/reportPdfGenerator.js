/**
 * SpeedTwin Multipage A4 Vector PDF Document Generator
 *
 * Uses jsPDF + jspdf-autotable to produce genuine, selectable-text, print-ready
 * engineering assessment PDFs directly in Preview Mode (and local custom drafts).
 *
 * Design guarantees:
 * - Clean white A4 pages, deep berry typography (#452637), raspberry (#B83F59) & warm champagne accents
 * - Miniature actual-geometry route vignette on the full cover page
 * - Vector geographical corridor route illustration from authentic OSM coordinates
 * - Vector chainage-based speed profile preserving gaps where segments/limits are missing
 * - Repeated column headers across multipage tables (showHead: 'everyPage')
 * - Zero split section headings (ensureSpace guards before every heading/chart)
 * - Clean Indian number grouping (INR 12,50,000) safe for built-in PDF Helvetica font
 * - Explicit "PRELIMINARY SCREENING — DEMONSTRATION DATA" labeling in Preview Mode
 */

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DECISION_META } from './previewDataAdapter.js';
import {
  PRELIMINARY_BANNER_TEXT,
  REPORTS_DATA_MODES,
  buildExportFilename,
  formatINRPdf,
  formatINRCompactPdf,
  INTERVENTION_CATEGORY_MAP,
} from './reportsAdapter.js';
import { EXACT_EMPTY_MESSAGES } from './analyticsAdapter.js';

const BERRY = [69, 38, 55];
const RASPBERRY = [184, 63, 89];
const TEAL = [13, 148, 136];
const CHAMPAGNE = [245, 217, 166];
const SLATE = [108, 68, 88];
const MUTED = [138, 102, 118];
const BORDER = [226, 206, 211];
const SOFT_BG = [255, 250, 248];
const AMBER_BG = [255, 248, 232];
const AMBER_BORDER = [212, 163, 115];
const AMBER_TEXT = [146, 64, 14];

const DECISION_RGB = {
  PRIORITY_REVIEW: [225, 29, 72],
  VERIFY_FIRST: [217, 119, 6],
  MONITOR: [13, 148, 136],
  CANNOT_ASSESS: [100, 116, 139],
};

function ensureSpace(doc, cursorY, requiredHeight, marginTop = 21) {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (cursorY + requiredHeight > pageHeight - 19) {
    doc.addPage();
    return marginTop;
  }
  return cursorY;
}

function drawSectionHeading(
  doc,
  numberStr,
  title,
  cursorY,
  marginX,
  contentW,
  keepWithNextHeight = 32
) {
  const y = ensureSpace(doc, cursorY, 10 + keepWithNextHeight);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...RASPBERRY);
  doc.text(`${numberStr}`, marginX, y);
  doc.setTextColor(...BERRY);
  doc.text(title, marginX + 10, y);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.35);
  doc.line(marginX, y + 2.5, marginX + contentW, y + 2.5);
  return y + 7.5;
}

function drawCoverRouteVignette(doc, corridor, allSegments, includedIdsSet, x, y, w, h) {
  doc.setFillColor(...SOFT_BG);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, 2, 2, 'FD');

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  (allSegments || []).forEach((seg) => {
    (seg.coordinates || []).forEach(([lon, lat]) => {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    });
  });

  if (!Number.isFinite(minLon) || maxLon === minLon || maxLat === minLat) return;

  const pad = 5;
  const plotX = x + pad;
  const plotY = y + 7;
  const plotW = w - pad * 2;
  const plotH = h - 13;
  const midLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
  const adjLonSpan = (maxLon - minLon) * Math.cos(midLatRad);
  const latSpan = maxLat - minLat;
  const scale = Math.min(plotW / Math.max(adjLonSpan, 1e-6), plotH / Math.max(latSpan, 1e-6));
  const drawnW = adjLonSpan * scale;
  const drawnH = latSpan * scale;
  const offX = plotX + (plotW - drawnW) / 2;
  const offY = plotY + (plotH - drawnH) / 2;

  const project = ([lon, lat]) => [
    offX + (lon - minLon) * Math.cos(midLatRad) * scale,
    offY + (maxLat - lat) * scale,
  ];

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(...BERRY);
  doc.text(`${corridor.code} GEOMETRY`, x + 3.5, y + 4.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...MUTED);
  doc.text(`${corridor.lengthKm} km`, x + w - 3.5, y + 4.5, { align: 'right' });

  (allSegments || []).forEach((seg) => {
    const coords = seg.coordinates || [];
    if (coords.length < 2) return;
    const included = !includedIdsSet || includedIdsSet.has(seg.id);
    const rgb = included ? DECISION_RGB[seg.decision] || TEAL : [203, 213, 225];
    doc.setDrawColor(...rgb);
    doc.setLineWidth(included ? 1.05 : 0.45);
    for (let i = 0; i < coords.length - 1; i += 1) {
      const [x1, y1] = project(coords[i]);
      const [x2, y2] = project(coords[i + 1]);
      doc.line(x1, y1, x2, y2);
    }
  });

  const firstCoord = allSegments[0]?.coordinates?.[0];
  const lastSeg = allSegments[allSegments.length - 1];
  const lastCoord = lastSeg?.coordinates?.[lastSeg.coordinates.length - 1];
  if (firstCoord) {
    const [sx, sy] = project(firstCoord);
    doc.setFillColor(...BERRY);
    doc.circle(sx, sy, 1.15, 'F');
  }
  if (lastCoord) {
    const [ex, ey] = project(lastCoord);
    doc.setFillColor(...RASPBERRY);
    doc.circle(ex, ey, 1.15, 'F');
  }

  doc.setFontSize(6);
  doc.setTextColor(...MUTED);
  doc.text('OSM WGS-84', x + w - 3.5, y + h - 2.2, { align: 'right' });
}

function drawVectorCorridorMap(doc, corridor, allSegments, includedIdsSet, x, y, w, h) {
  doc.setFillColor(...SOFT_BG);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.35);
  doc.roundedRect(x, y, w, h, 2, 2, 'FD');

  const pad = 10;
  const plotX = x + pad;
  const plotY = y + pad;
  const plotW = w - pad * 2;
  const plotH = h - pad * 2 - 12;

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  (allSegments || []).forEach((seg) => {
    (seg.coordinates || []).forEach(([lon, lat]) => {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    });
  });

  if (!Number.isFinite(minLon) || maxLon === minLon || maxLat === minLat) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text('Corridor geometry unavailable.', x + w / 2, y + h / 2, { align: 'center' });
    return;
  }

  const lonSpan = maxLon - minLon;
  const latSpan = maxLat - minLat;
  const midLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
  const adjLonSpan = lonSpan * Math.cos(midLatRad);
  const scale = Math.min(plotW / Math.max(adjLonSpan, 1e-6), plotH / Math.max(latSpan, 1e-6));
  const drawnW = adjLonSpan * scale;
  const drawnH = latSpan * scale;
  const offX = plotX + (plotW - drawnW) / 2;
  const offY = plotY + (plotH - drawnH) / 2;

  const project = ([lon, lat]) => [
    offX + (lon - minLon) * Math.cos(midLatRad) * scale,
    offY + (maxLat - lat) * scale,
  ];

  doc.setDrawColor(239, 227, 230);
  doc.setLineWidth(0.18);
  for (let i = 1; i <= 3; i += 1) {
    doc.line(x + (w / 4) * i, y + 4, x + (w / 4) * i, y + h - 12);
  }

  (allSegments || []).forEach((seg) => {
    const coords = seg.coordinates || [];
    if (coords.length < 2) return;
    const included = !includedIdsSet || includedIdsSet.has(seg.id);
    const rgb = included ? DECISION_RGB[seg.decision] || SLATE : [203, 213, 225];
    doc.setDrawColor(...rgb);
    doc.setLineWidth(included ? 1.55 : 0.7);
    for (let i = 0; i < coords.length - 1; i += 1) {
      const [x1, y1] = project(coords[i]);
      const [x2, y2] = project(coords[i + 1]);
      doc.line(x1, y1, x2, y2);
    }
  });

  const firstCoord = allSegments[0]?.coordinates?.[0];
  const lastSeg = allSegments[allSegments.length - 1];
  const lastCoord = lastSeg?.coordinates?.[lastSeg.coordinates.length - 1];

  if (firstCoord) {
    const [sx, sy] = project(firstCoord);
    doc.setFillColor(...BERRY);
    doc.circle(sx, sy, 1.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...BERRY);
    doc.text(
      `Start (0.0 km): ${corridor.origin || 'Start'}`,
      Math.min(sx + 3, x + w - 45),
      Math.max(y + 7, sy - 2)
    );
  }
  if (lastCoord) {
    const [ex, ey] = project(lastCoord);
    doc.setFillColor(...RASPBERRY);
    doc.circle(ex, ey, 1.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...RASPBERRY);
    doc.text(
      `End (${corridor.lengthKm} km): ${corridor.destination || 'End'}`,
      Math.max(x + 4, Math.min(ex - 28, x + w - 52)),
      Math.min(y + h - 14, ey + 4.5)
    );
  }

  const legY = y + h - 6;
  const legendItems = [
    { label: 'Priority Review', rgb: DECISION_RGB.PRIORITY_REVIEW },
    { label: 'Verify First', rgb: DECISION_RGB.VERIFY_FIRST },
    { label: 'Monitor', rgb: DECISION_RGB.MONITOR },
    { label: 'Cannot Assess', rgb: DECISION_RGB.CANNOT_ASSESS },
  ];
  let lx = x + 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  legendItems.forEach((it) => {
    doc.setFillColor(...it.rgb);
    doc.rect(lx, legY - 2, 3, 2, 'F');
    doc.setTextColor(...SLATE);
    doc.text(it.label, lx + 4.2, legY);
    lx += 28;
  });
  doc.setTextColor(...MUTED);
  doc.text('Geometry: OpenStreetMap contributors', x + w - 4, legY, { align: 'right' });
}

function drawVectorSpeedProfile(doc, corridor, includedSegments, x, y, w, h) {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.35);
  doc.roundedRect(x, y, w, h, 2, 2, 'FD');

  const padL = 14;
  const padR = 8;
  const padT = 10;
  const padB = 14;
  const plotX = x + padL;
  const plotY = y + padT;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxKm = Math.max(1, corridor?.lengthKm || 10);
  const minSpd = 20;
  const maxSpd = 100;

  const mapX = (km) => plotX + (km / maxKm) * plotW;
  const mapY = (spd) => plotY + plotH - ((spd - minSpd) / (maxSpd - minSpd)) * plotH;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  [20, 40, 60, 80, 100].forEach((spd) => {
    const gy = mapY(spd);
    doc.setDrawColor(239, 227, 230);
    doc.setLineWidth(0.2);
    doc.line(plotX, gy, plotX + plotW, gy);
    doc.setTextColor(...MUTED);
    doc.text(`${spd}`, plotX - 2, gy + 1, { align: 'right' });
  });

  const stepKm = maxKm > 8 ? 2 : 1;
  for (let km = 0; km <= maxKm + 0.01; km += stepKm) {
    const gx = mapX(Math.min(km, maxKm));
    doc.setTextColor(...MUTED);
    doc.text(`${km.toFixed(0)} km`, gx, plotY + plotH + 4.5, { align: 'center' });
  }

  const drawSeries = (key, rgb, width, dashed = false) => {
    doc.setDrawColor(...rgb);
    doc.setLineWidth(width);
    if (dashed && typeof doc.setLineDashPattern === 'function') {
      doc.setLineDashPattern([1.8, 1.4], 0);
    }
    let prev = null;
    (includedSegments || []).forEach((seg) => {
      const val = seg[key];
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        prev = null;
        return;
      }
      if (prev && seg.segmentNumber - prev.segmentNumber === 1) {
        doc.line(mapX(prev.midKm), mapY(prev[key]), mapX(seg.midKm), mapY(val));
      } else if (dashed) {
        const cx = mapX(seg.midKm);
        const cy = mapY(val);
        doc.line(Math.max(plotX, cx - 0.8), cy, Math.min(plotX + plotW, cx + 0.8), cy);
      }
      prev = seg;
    });
    if (dashed && typeof doc.setLineDashPattern === 'function') {
      doc.setLineDashPattern([], 0);
    }
  };

  drawSeries('operatingSpeedKmh', RASPBERRY, 0.85, false);
  drawSeries('preliminaryBenchmarkKmh', TEAL, 0.85, false);
  drawSeries('recordedPostedLimitKmh', BERRY, 0.65, true);

  doc.setFontSize(7);
  const ly = y + 6;
  doc.setTextColor(...RASPBERRY);
  doc.text('— Operating Speed (V85)', plotX, ly);
  doc.setTextColor(...TEAL);
  doc.text('— Preliminary Benchmark', plotX + 42, ly);
  doc.setTextColor(...BERRY);
  doc.text('-- Verified Posted Limit (gaps = unknown)', plotX + 86, ly);
}

function drawHorizontalBarChart(doc, title, items, x, y, w) {
  const rowH = 7;
  const totalH = 12 + items.length * rowH;
  doc.setFillColor(...SOFT_BG);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, totalH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...BERRY);
  doc.text(title, x + 4, y + 6);

  const maxVal = Math.max(1, ...items.map((i) => i.value || 0));
  const barStartX = x + 48;
  const maxBarW = w - 74;

  items.forEach((item, idx) => {
    const ry = y + 12 + idx * rowH;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE);
    doc.text(String(item.label).slice(0, 24), x + 4, ry + 2.5);

    doc.setFillColor(242, 230, 233);
    doc.rect(barStartX, ry, maxBarW, 3.2, 'F');
    const bw = maxVal > 0 ? ((item.value || 0) / maxVal) * maxBarW : 0;
    doc.setFillColor(...(item.rgb || TEAL));
    if (bw > 0) doc.rect(barStartX, ry, Math.max(1, bw), 3.2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BERRY);
    doc.text(item.displayValue ?? String(item.value), x + w - 4, ry + 2.5, { align: 'right' });
  });

  return totalH;
}

/**
 * Generates a complete, selectable-text multipage A4 PDF report.
 * Returns { doc, blob, arrayBuffer, pageCount, filename }.
 */
export function generateReportPdf({
  reportContext,
  config,
  generatedAt = new Date(),
}) {
  const {
    corridor,
    analytics,
    includedSegments,
    verificationSegments,
    scopedSummary,
    strategySnapshot,
    template,
    mode,
  } = reportContext;

  const isLandscape = Boolean(config.landscapeWideTables && config.reportType === 'detailed');
  const doc = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentW = pageW - marginX * 2;
  const reportTitle = (config.title || `${corridor.code} ${template.label}`).trim();
  const preparedBy = (config.preparedBy || 'Road Safety Engineering Reviewer').trim();
  const organisation = (config.organisation || '').trim();
  const timestampStr = generatedAt.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const enabledSections = (config.sections || template.defaultSections || []).filter(
    (s) => s.enabled
  );
  const includedIdsSet = new Set(includedSegments.map((s) => s.id));

  let y = 21;

  // ---------------- COVER PAGE OR COMPACT EXECUTIVE HEADER ----------------
  if (template.coverStyle === 'full') {
    // Top Raspberry + Warm Champagne Dual Hairline Rule
    doc.setFillColor(...RASPBERRY);
    doc.rect(marginX, 15, contentW * 0.68, 1.3, 'F');
    doc.setFillColor(...CHAMPAGNE);
    doc.rect(marginX + contentW * 0.68, 15, contentW * 0.32, 1.3, 'F');

    // SpeedTwin Branding Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...BERRY);
    doc.text('SpeedTwin', marginX, 24.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...RASPBERRY);
    doc.text('HIGHWAY SAFETY & SPEED ENGINEERING DOSSIER', marginX + 26, 24.5);

    // Preliminary Screening Banner (Required on Preview Reports)
    if (mode === REPORTS_DATA_MODES.PREVIEW) {
      doc.setFillColor(...AMBER_BG);
      doc.setDrawColor(...AMBER_BORDER);
      doc.setLineWidth(0.35);
      doc.roundedRect(marginX, 31, contentW, 9.5, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...AMBER_TEXT);
      doc.text(PRELIMINARY_BANNER_TEXT, pageW / 2, 36.9, { align: 'center' });
    }

    // Title Block + Miniature Real-Geometry Route Vignette
    const titleStartY = 53;
    const vignetteW = 54;
    const titleMaxW = contentW - vignetteW - 8;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...RASPBERRY);
    doc.text(template.label.toUpperCase(), marginX, titleStartY - 6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(19);
    doc.setTextColor(...BERRY);
    const titleLines = doc.splitTextToSize(reportTitle, titleMaxW);
    doc.text(titleLines, marginX, titleStartY + 1);

    const subY = titleStartY + 1 + titleLines.length * 8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(...SLATE);
    doc.text(`${corridor.code} · ${corridor.name}`, marginX, subY);

    drawCoverRouteVignette(
      doc,
      corridor,
      analytics.segments,
      includedIdsSet,
      marginX + contentW - vignetteW,
      titleStartY - 9,
      vignetteW,
      36
    );

    const metaY = Math.max(subY + 10, titleStartY + 33);
    autoTable(doc, {
      startY: metaY,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 3,
        lineColor: BORDER,
        lineWidth: 0.25,
        textColor: BERRY,
      },
      columnStyles: {
        0: { fontStyle: 'bold', fillColor: SOFT_BG, cellWidth: 48, textColor: SLATE },
      },
      body: [
        ['Report Template', template.label],
        ['Corridor Identifier', `${corridor.code} (${corridor.name})`],
        ['Origin & Destination', `${corridor.origin || 'Start'} to ${corridor.destination || 'End'}`],
        ['District', corridor.district || 'Unavailable'],
        [
          'Assessed Length & Scope',
          `${corridor.lengthKm} km · ${scopedSummary.includedCount} of ${scopedSummary.totalCorridorSegments} segments included`,
        ],
        ['Prepared By', organisation ? `${preparedBy} — ${organisation}` : preparedBy],
        ['Generated At', timestampStr],
        [
          'Assessment Status',
          mode === REPORTS_DATA_MODES.PREVIEW
            ? 'Preliminary Screening (Field Verification Required)'
            : 'Connected Backend Assessment',
        ],
        [
          'Data Provenance',
          mode === REPORTS_DATA_MODES.PREVIEW ? PRELIMINARY_BANNER_TEXT : 'SpeedTwin MERN Backend',
        ],
      ],
    });

    // Table of Contents on Cover Page
    let tocY = (doc.lastAutoTable?.finalY || metaY + 75) + 10;
    if (enabledSections.length > 0 && tocY < pageH - 44) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...BERRY);
      doc.text('TABLE OF CONTENTS', marginX, tocY);
      doc.setDrawColor(...BORDER);
      doc.line(marginX, tocY + 2, marginX + contentW, tocY + 2);
      tocY += 6.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      enabledSections.forEach((sec, idx) => {
        if (tocY > pageH - 36) return;
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...RASPBERRY);
        doc.text(`${String(idx + 1).padStart(2, '0')}`, marginX, tocY);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...BERRY);
        doc.text(sec.label, marginX + 9, tocY);
        tocY += 5.4;
      });
    }

    // Disclaimer box at bottom of cover page
    doc.setFillColor(...SOFT_BG);
    doc.setDrawColor(...BORDER);
    doc.roundedRect(marginX, pageH - 34, contentW, 16, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE);
    const coverNotice = doc.splitTextToSize(
      'Notice: This SpeedTwin document supports preliminary road safety screening and engineering review. It is not an official statutory approval, legal certification, or substitute for on-site engineering inspection.',
      contentW - 8
    );
    doc.text(coverNotice, marginX + 4, pageH - 28);

    doc.addPage();
    y = 21;
  } else {
    // Compact Cover Header for short reports (Executive Summary, Field Verification)
    doc.setFillColor(...RASPBERRY);
    doc.rect(marginX, 13, contentW * 0.7, 1.2, 'F');
    doc.setFillColor(...CHAMPAGNE);
    doc.rect(marginX + contentW * 0.7, 13, contentW * 0.3, 1.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(...BERRY);
    doc.text(reportTitle, marginX, 21.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE);
    doc.text(
      `SpeedTwin · ${corridor.code} (${corridor.district || 'Tamil Nadu'}) · ${corridor.origin || ''} to ${corridor.destination || ''} · Generated ${timestampStr}`,
      marginX,
      27
    );
    if (organisation || preparedBy) {
      doc.text(
        `Prepared by: ${organisation ? `${preparedBy} (${organisation})` : preparedBy}`,
        marginX,
        31.5
      );
    }
    if (mode === REPORTS_DATA_MODES.PREVIEW) {
      doc.setFillColor(...AMBER_BG);
      doc.setDrawColor(...AMBER_BORDER);
      doc.roundedRect(marginX, 35, contentW, 7.5, 1.2, 1.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(...AMBER_TEXT);
      doc.text(PRELIMINARY_BANNER_TEXT, pageW / 2, 39.8, { align: 'center' });
      y = 48;
    } else {
      y = 40;
    }
  }

  // ---------------- RENDER CONFIGURED SECTIONS IN ORDER ----------------
  enabledSections.forEach((sec, secIdx) => {
    const numStr = String(secIdx + 1).padStart(2, '0');

    if (sec.id === 'corridor_overview') {
      y = drawSectionHeading(doc, numStr, sec.label, y, marginX, contentW, 42);
      autoTable(doc, {
        startY: y,
        margin: { top: 21, bottom: 19, left: marginX, right: marginX },
        theme: 'grid',
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: 8, cellPadding: 2.5, lineColor: BORDER, textColor: BERRY },
        headStyles: { fillColor: BERRY, textColor: [255, 253, 249], fontStyle: 'bold' },
        head: [['Indicator', 'Value', 'Sample / Context']],
        body: [
          ['Corridor', `${corridor.code} — ${corridor.name}`, corridor.district || 'District unavailable'],
          ['Corridor Distance', `${corridor.lengthKm} km`, `${scopedSummary.includedCount} of ${scopedSummary.totalCorridorSegments} segments in scope`],
          ['Priority Review Segments', `${scopedSummary.decisionCounts.PRIORITY_REVIEW}`, 'Elevated multi-factor screening priority'],
          ['Verify First Segments', `${scopedSummary.decisionCounts.VERIFY_FIRST}`, `${scopedSummary.decisionCounts.CANNOT_ASSESS} segments unassessed`],
          ['Average Evidence Completeness', scopedSummary.avgEvidencePct !== null ? `${scopedSummary.avgEvidencePct}%` : 'Unavailable', `n = ${scopedSummary.includedCount} segments`],
          ['Mean Operating Speed (85th)', scopedSummary.avgOperatingSpeedKmh !== null ? `${scopedSummary.avgOperatingSpeedKmh} km/h` : 'Unavailable', `n = ${scopedSummary.operatingSampleCount} sampled`],
          ['Mean Preliminary Benchmark', scopedSummary.avgBenchmarkKmh !== null ? `${scopedSummary.avgBenchmarkKmh} km/h` : 'Unavailable', `n = ${scopedSummary.benchmarkSampleCount} assigned`],
          ['Benchmark Exceedances', `${scopedSummary.benchmarkExceedanceCount} / ${scopedSummary.comparableBenchmarkCount}`, 'Preliminary benchmark (distinct from legal posted limit)'],
          ['Verified Posted Speed Limits', `${scopedSummary.verifiedPostedCount} / ${scopedSummary.includedCount}`, `${scopedSummary.missingPostedCount} segments unverified`],
        ],
      });
      y = (doc.lastAutoTable?.finalY || y + 40) + 6;
    } else if (sec.id === 'geographical_route') {
      if (!config.includeGeoIllustrations) return;
      y = drawSectionHeading(doc, numStr, sec.label, y, marginX, contentW, 68);
      drawVectorCorridorMap(doc, corridor, analytics.segments, includedIdsSet, marginX, y, contentW, 62);
      y += 67;
    } else if (sec.id === 'risk_summary') {
      y = drawSectionHeading(doc, numStr, sec.label, y, marginX, contentW, config.includeCharts ? 48 : 34);
      if (config.includeCharts) {
        const hUsed = drawHorizontalBarChart(
          doc,
          `Screening Risk Classification Distribution (n = ${scopedSummary.includedCount})`,
          [
            { label: 'Priority Review', value: scopedSummary.decisionCounts.PRIORITY_REVIEW, rgb: DECISION_RGB.PRIORITY_REVIEW },
            { label: 'Verify First', value: scopedSummary.decisionCounts.VERIFY_FIRST, rgb: DECISION_RGB.VERIFY_FIRST },
            { label: 'Monitor', value: scopedSummary.decisionCounts.MONITOR, rgb: DECISION_RGB.MONITOR },
            { label: 'Cannot Assess', value: scopedSummary.decisionCounts.CANNOT_ASSESS, rgb: DECISION_RGB.CANNOT_ASSESS },
          ],
          marginX,
          y,
          contentW
        );
        y += hUsed + 5;
      }

      const topPriority = includedSegments
        .filter((s) => s.decision === 'PRIORITY_REVIEW' || s.decision === 'VERIFY_FIRST')
        .sort((a, b) => (b.priorityScore ?? -1) - (a.priorityScore ?? -1))
        .slice(0, 10);

      if (topPriority.length > 0) {
        y = ensureSpace(doc, y, 28);
        autoTable(doc, {
          startY: y,
          margin: { top: 21, bottom: 19, left: marginX, right: marginX },
          showHead: 'everyPage',
          rowPageBreak: 'avoid',
          styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2.3, lineColor: BORDER, textColor: BERRY },
          headStyles: { fillColor: BERRY, textColor: [255, 253, 249] },
          head: [['Seg', 'Chainage (km)', 'Road Context', 'Decision', 'Risk', 'Evidence', 'Primary Contributor']],
          body: topPriority.map((s) => [
            `Seg ${s.segmentNumber}`,
            `${s.startKm.toFixed(2)}-${s.endKm.toFixed(2)}`,
            s.roadContext,
            DECISION_META[s.decision]?.shortLabel || s.decision,
            s.priorityScore !== null ? String(s.priorityScore) : 'Unavail.',
            `${s.evidenceCompletenessPct}%`,
            s.riskContributors?.[0]?.factor || 'Unavailable',
          ]),
        });
        y = (doc.lastAutoTable?.finalY || y + 30) + 6;
      }
    } else if (sec.id === 'speed_summary') {
      y = drawSectionHeading(doc, numStr, sec.label, y, marginX, contentW, config.includeCharts ? 66 : 24);
      if (config.includeCharts) {
        drawVectorSpeedProfile(doc, corridor, includedSegments, marginX, y, contentW, 56);
        y += 60;
      }
      y = ensureSpace(doc, y, 16);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...SLATE);
      const speedNote = doc.splitTextToSize(
        `Speed Alignment Note: ${scopedSummary.benchmarkExceedanceCount} of ${scopedSummary.comparableBenchmarkCount} comparable segments exceed their preliminary engineering speed benchmark. Preliminary benchmarks are engineering screening references and are strictly distinct from legally verified posted speed limits (${scopedSummary.missingPostedCount} segments currently lack verified posted limit signage).`,
        contentW
      );
      doc.text(speedNote, marginX, y);
      y += speedNote.length * 4 + 5;
    } else if (sec.id === 'speed_differentials') {
      y = drawSectionHeading(doc, numStr, sec.label, y, marginX, contentW, config.includeCharts ? 56 : 24);
      if (config.includeCharts) {
        const hUsed = drawHorizontalBarChart(
          doc,
          'Speed Differential Distribution (Operating Speed minus Preliminary Benchmark)',
          analytics.diffBuckets.map((b) => ({
            label: `${b.label} (${b.range})`,
            value: b.count,
            rgb: b.tone === 'normal' ? TEAL : b.tone === 'muted' ? MUTED : RASPBERRY,
          })),
          marginX,
          y,
          contentW
        );
        y += hUsed + 5;
      }
    } else if (sec.id === 'speed_transitions') {
      y = drawSectionHeading(doc, numStr, sec.label, y, marginX, contentW, 34);
      const trans = analytics.speedTransitions.slice(0, 12);
      autoTable(doc, {
        startY: y,
        margin: { top: 21, bottom: 19, left: marginX, right: marginX },
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2.2, lineColor: BORDER, textColor: BERRY },
        headStyles: { fillColor: BERRY, textColor: [255, 253, 249] },
        head: [['Transition', 'Chainage', 'From Context', 'To Context', 'Bench Delta', 'Op. Speed Delta']],
        body:
          trans.length > 0
            ? trans.map((t) => [
                `Seg ${t.fromSegmentNumber} -> ${t.toSegmentNumber}`,
                `${t.chainageKm.toFixed(2)} km`,
                t.fromContext,
                t.toContext,
                t.benchmarkDeltaKmh !== null ? `${t.benchmarkDeltaKmh > 0 ? '+' : ''}${t.benchmarkDeltaKmh} km/h` : 'Unavail.',
                t.operatingDeltaKmh !== null ? `${t.operatingDeltaKmh > 0 ? '+' : ''}${t.operatingDeltaKmh} km/h` : 'Unavail.',
              ])
            : [['—', '—', 'No abrupt transition zones identified.', '', '', '']],
      });
      y = (doc.lastAutoTable?.finalY || y + 25) + 6;
    } else if (sec.id === 'safety_zones') {
      y = drawSectionHeading(doc, numStr, sec.label, y, marginX, contentW, 34);
      autoTable(doc, {
        startY: y,
        margin: { top: 21, bottom: 19, left: marginX, right: marginX },
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2.2, lineColor: BORDER, textColor: BERRY },
        headStyles: { fillColor: BERRY, textColor: [255, 253, 249] },
        head: [['Safety Review Zone', 'Segments', 'Mean Operating', 'Mean Benchmark', 'Exceedances']],
        body: analytics.safetyZoneSummaries.map((z) => [
          z.name,
          String(z.segmentCount),
          z.avgOperatingSpeedKmh !== null ? `${z.avgOperatingSpeedKmh} km/h` : 'Unavail.',
          z.avgBenchmarkKmh !== null ? `${z.avgBenchmarkKmh} km/h` : 'Unavail.',
          `${z.exceedanceCount} / ${z.segmentCount}`,
        ]),
      });
      y = (doc.lastAutoTable?.finalY || y + 25) + 6;
    } else if (sec.id === 'segment_inventory') {
      if (!config.includeSegmentTables) return;
      y = drawSectionHeading(doc, numStr, sec.label, y, marginX, contentW, 38);
      autoTable(doc, {
        startY: y,
        margin: { top: 21, bottom: 19, left: marginX, right: marginX },
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: 7, cellPadding: 2, lineColor: BORDER, textColor: BERRY },
        headStyles: { fillColor: BERRY, textColor: [255, 253, 249] },
        head: [['Seg', 'Chainage', 'Context', 'Decision', 'Op (km/h)', 'Bench', 'Posted', 'Diff', 'Evidence']],
        body: includedSegments.map((s) => [
          String(s.segmentNumber),
          `${s.startKm.toFixed(2)}-${s.endKm.toFixed(2)}`,
          s.roadContext,
          DECISION_META[s.decision]?.shortLabel || s.decision,
          s.operatingSpeedKmh !== null ? String(s.operatingSpeedKmh) : 'Unavail.',
          s.preliminaryBenchmarkKmh !== null ? String(s.preliminaryBenchmarkKmh) : 'Unavail.',
          s.recordedPostedLimitKmh !== null ? String(s.recordedPostedLimitKmh) : 'Unknown',
          s.benchmarkDifferentialKmh !== null
            ? `${s.benchmarkDifferentialKmh > 0 ? '+' : ''}${s.benchmarkDifferentialKmh}`
            : 'Unavail.',
          `${s.evidenceCompletenessPct}%`,
        ]),
      });
      y = (doc.lastAutoTable?.finalY || y + 30) + 6;
    } else if (sec.id === 'evidence_gaps') {
      y = drawSectionHeading(doc, numStr, sec.label, y, marginX, contentW, config.includeCharts ? 44 : 34);
      if (config.includeCharts) {
        const hUsed = drawHorizontalBarChart(
          doc,
          'Evidence Completeness Distribution Across Corridor',
          analytics.evidenceBuckets.map((b) => ({
            label: `${b.label} (${b.subtitle})`,
            value: b.count,
            rgb: b.id === 'strong' ? TEAL : b.id === 'moderate' ? DECISION_RGB.VERIFY_FIRST : DECISION_RGB.PRIORITY_REVIEW,
          })),
          marginX,
          y,
          contentW
        );
        y += hUsed + 5;
      }

      const gapRows = verificationSegments.slice(0, 18);
      autoTable(doc, {
        startY: y,
        margin: { top: 21, bottom: 19, left: marginX, right: marginX },
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: 7.3, cellPadding: 2.2, lineColor: BORDER, textColor: BERRY },
        headStyles: { fillColor: BERRY, textColor: [255, 253, 249] },
        head: [['Seg', 'Chainage', 'Coordinates (Lat, Lng)', 'Posted Limit', 'Evidence', 'Verification Need']],
        body:
          gapRows.length > 0
            ? gapRows.map((s) => [
                `Seg ${s.segmentNumber}`,
                `${s.startKm.toFixed(2)}-${s.endKm.toFixed(2)} km`,
                Array.isArray(s.gpsMid)
                  ? `${Number(s.gpsMid[1]).toFixed(5)}, ${Number(s.gpsMid[0]).toFixed(5)}`
                  : 'Unavailable',
                s.recordedPostedLimitKmh !== null ? `${s.recordedPostedLimitKmh} km/h` : 'Unverified',
                `${s.evidenceCompletenessPct}%`,
                s.decision === 'CANNOT_ASSESS'
                  ? 'Unassessed — full field survey'
                  : s.recordedPostedLimitKmh === null
                    ? 'Verify statutory speed signage'
                    : 'Field geometry & speed check',
              ])
            : [['—', '—', '—', '—', '—', 'No verification gaps in current filter scope.']],
      });
      y = (doc.lastAutoTable?.finalY || y + 25) + 8;
    } else if (sec.id === 'field_checklist') {
      y = drawSectionHeading(doc, numStr, sec.label, y, marginX, contentW);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...SLATE);
      doc.text(
        'Printable blank field verification log. Do not pre-fill; record actual on-site engineering observations below.',
        marginX,
        y
      );
      y += 5;
      const targets = verificationSegments.slice(0, 14);
      autoTable(doc, {
        startY: y,
        margin: { top: 21, bottom: 19, left: marginX, right: marginX },
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        styles: {
          font: 'helvetica',
          fontSize: 7.2,
          cellPadding: 3.5,
          minCellHeight: 11,
          lineColor: BORDER,
          textColor: BERRY,
        },
        headStyles: { fillColor: BERRY, textColor: [255, 253, 249] },
        head: [
          ['Location / Chainage', 'Inspection Date', 'Engineer Name', 'Observed Conditions', 'Measurements', 'Photo Ref', 'Remarks'],
        ],
        body:
          targets.length > 0
            ? targets.map((s) => [
                `Seg ${s.segmentNumber} (${s.startKm.toFixed(2)} km)`,
                '',
                '',
                '',
                '',
                '',
                '',
              ])
            : [
                ['', '', '', '', '', '', ''],
                ['', '', '', '', '', '', ''],
                ['', '', '', '', '', '', ''],
              ],
      });
      y = (doc.lastAutoTable?.finalY || y + 30) + 8;
    } else if (sec.id === 'budget_summary') {
      y = drawSectionHeading(doc, numStr, sec.label, y, marginX, contentW);
      const { manualBudgetSummary, budgetINR, backendOptimisation, algorithmId } = strategySnapshot;
      autoTable(doc, {
        startY: y,
        margin: { top: 21, bottom: 19, left: marginX, right: marginX },
        theme: 'grid',
        styles: { font: 'helvetica', fontSize: 8, cellPadding: 2.6, lineColor: BORDER, textColor: BERRY },
        headStyles: { fillColor: BERRY, textColor: [255, 253, 249] },
        head: [['Financial Planning Indicator', 'Value (Indian Currency)', 'Source / Status']],
        body: [
          ['Available Budget Envelope', `${formatINRCompactPdf(budgetINR)} (${formatINRPdf(budgetINR)})`, 'User planning envelope'],
          [
            'Allocated Draft Total',
            manualBudgetSummary.hasAnyPricedItem
              ? `${formatINRCompactPdf(manualBudgetSummary.allocatedINR)} (${formatINRPdf(manualBudgetSummary.allocatedINR)})`
              : 'Unpriced',
            'Manual planning assumptions (not optimised)',
          ],
          [
            'Remaining Budget',
            formatINRPdf(manualBudgetSummary.remainingBudgetINR),
            manualBudgetSummary.isOverBudget ? 'Over budget envelope' : 'Available headroom',
          ],
          ['Drafted Interventions', `${manualBudgetSummary.interventionCount}`, `${manualBudgetSummary.pricedCount} priced · ${manualBudgetSummary.unpricedCount} unpriced`],
          ['Covered Segments', `${manualBudgetSummary.coveredSegmentCount}`, `of ${corridor.segmentCount} corridor segments`],
          [
            'Backend Optimisation',
            backendOptimisation ? algorithmId : 'Unavailable (Backend disconnected)',
            backendOptimisation
              ? `Est. Relative Benefit: ${backendOptimisation.estimatedRelativeBenefit ?? 'Unavailable'}`
              : 'Requires POST /api/budget/optimise',
          ],
        ],
      });
      y = (doc.lastAutoTable?.finalY || y + 40) + 6;

      if (config.includeCharts && manualBudgetSummary.hasAnyPricedItem) {
        y = ensureSpace(doc, y, 52);
        const hUsed = drawHorizontalBarChart(
          doc,
          'Manual Draft Indicative Cost Distribution by Category',
          manualBudgetSummary.categoryBreakdown.map((c) => ({
            label: `${c.label} (${c.count})`,
            value: c.allocatedINR,
            displayValue: c.pricedCount > 0 ? formatINRCompactPdf(c.allocatedINR) : 'Unpriced',
            rgb: RASPBERRY,
          })),
          marginX,
          y,
          contentW
        );
        y += hUsed + 6;
      }
    } else if (sec.id === 'intervention_register') {
      y = drawSectionHeading(doc, numStr, sec.label, y, marginX, contentW);
      const drafts = strategySnapshot.corridorDrafts || [];
      autoTable(doc, {
        startY: y,
        margin: { top: 21, bottom: 19, left: marginX, right: marginX },
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: 7.4, cellPadding: 2.3, lineColor: BORDER, textColor: BERRY },
        headStyles: { fillColor: BERRY, textColor: [255, 253, 249] },
        head: [['Segment', 'Chainage', 'Category', 'Proposed Measure (Draft)', 'Indicative Cost', 'Status', 'Assumption']],
        body:
          drafts.length > 0
            ? drafts.map((d) => [
                `Seg ${d.segmentNumber}`,
                `${d.startKm.toFixed(2)}-${d.endKm.toFixed(2)} km`,
                INTERVENTION_CATEGORY_MAP[d.categoryId]?.shortLabel || d.categoryId,
                d.title,
                formatINRPdf(d.indicativeCostINR, 'Unpriced'),
                d.status,
                'Draft planning assumption',
              ])
            : [['—', '—', '—', 'No manual intervention drafts currently recorded in Strategy.', '—', '—', '—']],
      });
      y = (doc.lastAutoTable?.finalY || y + 25) + 8;
    } else if (sec.id === 'uncertainty_analysis') {
      y = drawSectionHeading(doc, numStr, sec.label, y, marginX, contentW, config.includeCharts ? 48 : 24);
      if (config.includeCharts) {
        const hUsed = drawHorizontalBarChart(
          doc,
          `Corridor Preliminary Uncertainty Spread Distribution (Mean +/-${analytics.summary.avgUncertaintySpreadKmh ?? '—'} km/h)`,
          analytics.validation.uncertaintyBuckets.map((b) => ({
            label: b.label,
            value: b.count,
            rgb: DECISION_RGB.VERIFY_FIRST,
          })),
          marginX,
          y,
          contentW
        );
        y += hUsed + 5;
      }
    } else if (sec.id === 'validation_status') {
      y = drawSectionHeading(doc, numStr, sec.label, y, marginX, contentW, 38);
      autoTable(doc, {
        startY: y,
        margin: { top: 21, bottom: 19, left: marginX, right: marginX },
        theme: 'grid',
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: 8, cellPadding: 2.6, lineColor: BORDER, textColor: BERRY },
        headStyles: { fillColor: BERRY, textColor: [255, 253, 249] },
        head: [['Validation Scope', 'Status', 'MAE / RMSE / Sample n']],
        body: [
          ['System-Wide Validation (/api/validation)', EXACT_EMPTY_MESSAGES.VALIDATION_UNAVAILABLE, 'Unavailable (never assigned to single corridor)'],
          ['Chennai Speed Validation (/api/chennai/speed-validation)', EXACT_EMPTY_MESSAGES.VALIDATION_UNAVAILABLE, 'Unavailable (kept strictly separate from rural highways)'],
          ['Evidence Completeness vs Accuracy', 'Distinct metrics', analytics.validation.completenessDisclaimer],
        ],
      });
      y = (doc.lastAutoTable?.finalY || y + 35) + 6;
    } else if (sec.id === 'limitations') {
      y = drawSectionHeading(doc, numStr, sec.label, y, marginX, contentW, 38);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...SLATE);
      const bullets = [
        `Data Provenance: ${mode === REPORTS_DATA_MODES.PREVIEW ? PRELIMINARY_BANNER_TEXT : 'Connected SpeedTwin MERN Backend'}. Highway centerlines derive from OpenStreetMap geometry sliced via Turf.js.`,
        'Field Verification Required: Preliminary screening classifications, unverified posted speed limits, and missing roadside inventory require physical field verification prior to engineering design or enforcement.',
        'Non-Certification Notice: This report does not constitute statutory approval, legal certification, or crash prediction. Missing lighting or crash data does not indicate absence of hazard.',
        'Proposed Interventions: Any drafted interventions or indicative costs listed are planning assumptions only and are not approved, funded, or installed.',
      ];
      bullets.forEach((b) => {
        y = ensureSpace(doc, y, 11);
        const lines = doc.splitTextToSize(`• ${b}`, contentW);
        doc.text(lines, marginX, y);
        y += lines.length * 4 + 2;
      });
    }
  });

  // ---------------- RUNNING HEADER (PAGES 2+) & PAGE-NUMBERED FOOTER ----------------
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);

    if (p > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(...BERRY);
      doc.text(`SpeedTwin · ${reportTitle}`.slice(0, 74), marginX, 11.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...MUTED);
      doc.text(`${corridor.code} · ${template.shortLabel}`, pageW - marginX, 11.5, { align: 'right' });
      doc.setDrawColor(...BORDER);
      doc.setLineWidth(0.22);
      doc.line(marginX, 13.8, pageW - marginX, 13.8);
    }

    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageH - 12, pageW - marginX, pageH - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...MUTED);
    const footerLeft =
      mode === REPORTS_DATA_MODES.PREVIEW
        ? `SpeedTwin · ${corridor.code} · ${PRELIMINARY_BANNER_TEXT}`
        : `SpeedTwin · ${corridor.code} · ${template.label}`;
    doc.text(footerLeft, marginX, pageH - 7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BERRY);
    doc.text(`Page ${p} of ${pageCount}`, pageW - marginX, pageH - 7.5, { align: 'right' });
  }

  const filename = buildExportFilename({
    corridorCode: corridor.code,
    reportType: template.id,
    mode,
    ext: 'pdf',
    date: generatedAt,
  });

  const arrayBuffer = doc.output('arraybuffer');
  const blob =
    typeof Blob !== 'undefined'
      ? new Blob([arrayBuffer], { type: 'application/pdf' })
      : null;

  return { doc, blob, arrayBuffer, pageCount, filename };
}
