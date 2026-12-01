import PDFDocument from 'pdfkit';

export interface LetterPdfData {
  company: string;
  /** Company logo from Company Settings (PNG/JPEG; anything else shows the company initials). */
  logo?: { buffer: Buffer; mimeType: string } | null;
  /** Company brand colour (from the salary slip design in Company Settings). */
  brandColor?: string;
  referenceNo: string;
  issueDate: string;
  recipientName: string;
  employeeCode: string;
  subject: string;
  /** Paragraphs separated by blank lines; "## Heading"; "- Label: value" rows. */
  body: string;
  senderName: string;
  senderTitle: string;
  /** Watermark for previews. */
  draft?: boolean;
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

/** Official letter on the company's letterhead. Long letters flow onto further pages. */
export function renderLetterPdf(d: LetterPdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 56, bottom: 72, left: 64, right: 64 }, bufferPages: true, info: { Title: `${d.subject} – ${d.recipientName}`, Author: d.company, Subject: d.referenceNo } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const brand = d.brandColor && /^#[0-9a-f]{6}$/i.test(d.brandColor) ? d.brandColor : '#1e40af';
    const ink = '#0f172a';
    const muted = '#64748b';
    const L = 64;
    const W = doc.page.width - 128;

    // ---- Letterhead
    const size = 40;
    const logoOk = d.logo && ['image/png', 'image/jpeg'].includes(d.logo.mimeType);
    let drewLogo = false;
    if (logoOk) {
      try {
        doc.image(d.logo!.buffer, L, 48, { fit: [size, size], align: 'center', valign: 'center' });
        drewLogo = true;
      } catch {
        /* unreadable image: initials below */
      }
    }
    if (!drewLogo) {
      doc.roundedRect(L, 48, size, size, 8).fill(brand);
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(15).text(initials(d.company), L, 61, { width: size, align: 'center' });
    }
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(17).text(d.company, L + size + 12, 52, { width: W - size - 12, lineBreak: false, ellipsis: true });
    doc.fillColor(muted).font('Helvetica').fontSize(9).text(`Ref: ${d.referenceNo}`, L + size + 12, 74, { width: W - size - 12 });
    doc.rect(L, 100, W, 2.5).fill(brand);

    // ---- Date / recipient / subject block
    let y = 118;
    const row = (label: string, value: string) => {
      doc.fillColor(muted).font('Helvetica').fontSize(9.5).text(label, L, y, { width: 80 });
      doc.fillColor(ink).font('Helvetica').fontSize(10).text(value, L + 85, y, { width: W - 85 });
      y = Math.max(doc.y, y + 14) + 2;
    };
    row('Date', d.issueDate);
    row('To', d.recipientName);
    row('Employee ID', d.employeeCode || 'Not applicable');
    doc.fillColor(muted).font('Helvetica').fontSize(9.5).text('Subject', L, y, { width: 80 });
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(10.5).text(d.subject, L + 85, y, { width: W - 85 });
    y = doc.y + 18;
    doc.x = L;
    doc.y = y;

    // ---- Body
    const blocks = d.body.replace(/\r\n/g, '\n').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
    for (const b of blocks) {
      if (b.startsWith('## ')) {
        doc.moveDown(0.3);
        doc.fillColor(brand).font('Helvetica-Bold').fontSize(11).text(b.slice(3).trim(), L, doc.y, { width: W });
        doc.moveDown(0.4);
        continue;
      }
      const lines = b.split('\n');
      if (lines.every((l) => l.trim().startsWith('- '))) {
        for (const l of lines) {
          const t = l.trim().slice(2);
          const i = t.indexOf(':');
          const rowY = doc.y;
          if (i > 0 && i < 40) {
            doc.fillColor(muted).font('Helvetica').fontSize(10).text(t.slice(0, i), L + 8, rowY, { width: 140 });
            doc.fillColor(ink).font('Helvetica').fontSize(10).text(t.slice(i + 1).trim(), L + 156, rowY, { width: W - 156 });
          } else {
            doc.fillColor(ink).font('Helvetica').fontSize(10).text(`•  ${t}`, L + 8, rowY, { width: W - 8 });
          }
          doc.moveDown(0.25);
        }
        doc.moveDown(0.5);
        continue;
      }
      doc.fillColor(ink).font('Helvetica').fontSize(10.5).text(lines.join(' '), L, doc.y, { width: W, align: 'justify', lineGap: 2 });
      doc.moveDown(0.8);
    }

    // ---- Sign-off (kept together on one page)
    if (doc.y > doc.page.height - 72 - 90) doc.addPage();
    doc.moveDown(0.6);
    doc.fillColor(ink).font('Helvetica').fontSize(10.5).text('Best Regards,', L, doc.y, { width: W });
    doc.moveDown(2.2);
    doc.font('Helvetica-Bold').text(d.senderName || d.company, L, doc.y, { width: W });
    if (d.senderTitle) doc.font('Helvetica').fillColor(muted).text(d.senderTitle, L, doc.y, { width: W });
    doc.font('Helvetica-Bold').fillColor(ink).text(d.company.toUpperCase(), L, doc.y, { width: W });

    // ---- Footer and draft watermark on every page
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const bottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0; // writing inside the bottom margin must not add a page
      doc.fillColor(muted).font('Helvetica').fontSize(8).text(`${d.company} · ${d.referenceNo} · Page ${i - range.start + 1} of ${range.count}`, L, doc.page.height - 44, { width: W, align: 'center', lineBreak: false });
      doc.page.margins.bottom = bottom;
      if (d.draft) {
        doc.save();
        doc.rotate(-30, { origin: [doc.page.width / 2, doc.page.height / 2] });
        doc.fillColor('#94a3b8').opacity(0.16).font('Helvetica-Bold').fontSize(96).text('PREVIEW', 0, doc.page.height / 2 - 50, { width: doc.page.width, align: 'center', lineBreak: false });
        doc.restore();
      }
    }
    doc.end();
  });
}
