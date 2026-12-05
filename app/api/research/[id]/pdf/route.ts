import PDFDocument from "pdfkit";
import { requireUser, isResponse, jsonError } from "../../../../../lib/http";
import { collection } from "../../../../../lib/db";
import type { Document } from "mongodb";

type ExportSession = { _id: string; user_id: string; status: string; answer?: string; title: string; mode: string; updated_at: Date } & Document;

export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const { id } = await context.params;
  const session = await (await collection<ExportSession>("research_sessions")).findOne({ _id: id, user_id: auth.id, status: "completed" });
  if (!session || typeof session.answer !== "string") return jsonError("Completed research not found", 404);
  const sources = await (await collection("sources")).find({ session_id: id, user_id: auth.id }).sort({ citation: 1 }).limit(100).toArray();
  const pdf = new PDFDocument({ size: "A4", margins: { top: 56, bottom: 64, left: 58, right: 58 }, bufferPages: true, info: { Title: String(session.title).slice(0, 120), Author: "ResearchIQ" } });
  const chunks: Buffer[] = [];
  const output = new Promise<Buffer>((resolve, reject) => {
    pdf.on("data", (chunk: Buffer) => chunks.push(chunk));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);
  });
  pdf.font("Helvetica-Bold").fontSize(24).fillColor("#183a2e").text("ResearchIQ", { continued: false });
  pdf.moveDown(0.5).fontSize(18).text(String(session.title).slice(0, 160));
  pdf.moveDown(0.5).font("Helvetica").fontSize(9).fillColor("#65736c").text(`Mode: ${String(session.mode)}    Generated: ${new Date(session.updated_at).toLocaleDateString("en-US")}`);
  pdf.moveDown(1).strokeColor("#d9e4dd").moveTo(58, pdf.y).lineTo(537, pdf.y).stroke();
  pdf.moveDown(1).fontSize(11).fillColor("#1b2721").text(String(session.answer).slice(0, 60_000), { lineGap: 4 });
  pdf.addPage();
  pdf.font("Helvetica-Bold").fontSize(17).fillColor("#183a2e").text("References");
  pdf.moveDown(0.8).font("Helvetica").fontSize(10).fillColor("#1b2721");
  for (const source of sources) {
    pdf.font("Helvetica-Bold").text(`[${source.citation}] ${String(source.title).slice(0, 300)}`);
    if (typeof source.url === "string" && /^https?:\/\//i.test(source.url)) {
      pdf.font("Helvetica").fillColor("#287052").text(source.url.slice(0, 2000), { link: source.url, underline: true });
    } else if (source.kind === "document") {
      pdf.font("Helvetica").fillColor("#65736c").text(`Uploaded document${source.page_number ? `, page ${source.page_number}` : ""}`);
    }
    pdf.moveDown(0.6).fillColor("#1b2721");
  }
  const pageRange = pdf.bufferedPageRange();
  for (let page = pageRange.start; page < pageRange.start + pageRange.count; page += 1) {
    pdf.switchToPage(page);
    pdf.font("Helvetica").fontSize(8).fillColor("#65736c").text(`ResearchIQ  •  ${page + 1} / ${pageRange.count}`, 58, 780, { width: 479, align: "right", lineBreak: false });
  }
  pdf.end();
  const buffer = await output;
  return new Response(buffer, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="researchiq-${id}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
