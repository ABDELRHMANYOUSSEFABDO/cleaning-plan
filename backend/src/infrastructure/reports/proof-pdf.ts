import PDFDocument from 'pdfkit';
import type { ProofRenderer } from '../../application/use-cases/report.service.js';
import { checklistSummary, formatLocal } from '../../domain/reports/proof.js';

const INK = '#16181D';
const MUTED = '#6B7280';
const LINE = '#E5E7EB';
const ACCENT = '#2D5BFF';
const OK = '#0E9F6E';
const BAD = '#DC2626';

/** A4 proof-of-cleaning report: one row per cleaning, with its audit hash. */
export class PdfKitProofRenderer implements ProofRenderer {
  pdf(input: Parameters<ProofRenderer['pdf']>[0]): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: input.title, Author: 'Cleaning Plan Manager' } });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const left = doc.page.margins.left;
      const width = doc.page.width - left - doc.page.margins.right;

      // Header
      doc.rect(0, 0, doc.page.width, 6).fill(ACCENT);
      doc.fillColor(MUTED).font('Helvetica').fontSize(9).text('CLEANING PLAN MANAGER · PROOF TRAIL', left, 30, { characterSpacing: 1 });
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(20).text(input.title, left, 46, { width });
      doc.fillColor(MUTED).font('Helvetica').fontSize(10).text(
        `${input.subtitle}  ·  generated ${formatLocal(input.generatedAt, input.timeZone)} (${input.timeZone})`,
      );

      // Chain status
      doc.moveDown(0.8);
      const y0 = doc.y;
      doc.roundedRect(left, y0, width, 44, 6).fill(input.chain.valid ? '#ECFDF5' : '#FEF2F2');
      doc.fillColor(input.chain.valid ? OK : BAD).font('Helvetica-Bold').fontSize(11).text(
        input.chain.valid ? `Audit chain verified — ${input.chain.checked} entries, no gaps or edits` : `Audit chain BROKEN at entry #${input.chain.brokenAtId}`,
        left + 12, y0 + 9,
      );
      doc.fillColor(MUTED).font('Courier').fontSize(7.5).text(`head ${input.chain.headHash}`, left + 12, y0 + 27);
      doc.y = y0 + 58;

      // Totals
      const late = input.rows.filter((r) => r.late).length;
      const photos = input.rows.filter((r) => r.photoSha256).length;
      const offline = input.rows.filter((r) => r.source === 'offline').length;
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(10).text(
        `${input.rows.length} cleanings   ·   ${photos} with photo   ·   ${offline} synced from offline   ·   ${late} late`,
        left,
      );
      doc.moveDown(0.6);

      // Table
      const cols = [
        { label: 'When (local)', w: 92 },
        { label: 'Room', w: 98 },
        { label: 'Staff', w: 84 },
        { label: 'Checklist', w: 48 },
        { label: 'Source', w: 48 },
        { label: 'Audit hash', w: width - 92 - 98 - 84 - 48 - 48 },
      ];
      const header = () => {
        const y = doc.y;
        doc.rect(left, y, width, 18).fill('#F3F4F6');
        let x = left + 6;
        doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8);
        for (const c of cols) {
          doc.text(c.label.toUpperCase(), x, y + 5, { width: c.w - 8 });
          x += c.w;
        }
        doc.y = y + 22;
      };
      header();
      if (input.rows.length === 0) {
        doc.fillColor(MUTED).font('Helvetica').fontSize(10).text('No cleanings recorded for this room and period.', left + 6);
      }
      for (const r of input.rows) {
        if (doc.y > doc.page.height - 70) {
          doc.addPage();
          header();
        }
        const y = doc.y;
        const cells = [
          formatLocal(r.scannedAt, input.timeZone) + (r.late ? '  LATE' : ''),
          `${r.roomName} · F${r.floor}`,
          r.staffName,
          checklistSummary(r.checklist) || '—',
          r.source === 'offline' ? 'offline' : 'live',
          r.auditHash ? `${r.auditHash.slice(0, 32)}…` : '—',
        ];
        let x = left + 6;
        cells.forEach((text, i) => {
          const isLate = i === 0 && r.late;
          doc.fillColor(isLate ? BAD : i === 5 ? MUTED : INK).font(i === 5 ? 'Courier' : 'Helvetica').fontSize(i === 5 ? 7.5 : 9);
          doc.text(text, x, y, { width: cols[i]!.w - 8, lineBreak: false, ellipsis: true });
          x += cols[i]!.w;
        });
        doc.moveTo(left, y + 16).lineTo(left + width, y + 16).strokeColor(LINE).lineWidth(0.5).stroke();
        doc.y = y + 21;
      }

      doc.moveDown(1.2);
      doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(
        'Each cleaning is recorded in an append-only audit log. Every entry stores the SHA-256 hash of its content and of the previous entry, so changing or removing any record breaks the chain. Photo hashes are part of the chain as well.',
        left, doc.y, { width },
      );
      doc.end();
    });
  }
}
