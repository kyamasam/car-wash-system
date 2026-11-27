import type { Invoice } from "@/types/billing/invoice";
import {
  DEFAULT_RECEIPT_FOOTER,
  SYSTEM_BRANDING,
  escapeHtml,
  money,
  printHtml,
  qty,
  type JobCardOptions,
} from "@/lib/print/job-card";

function fmtDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
}

/** A4 invoice listing each credit sale with its services, paid amount and balance. */
export function renderInvoiceHtml(invoice: Invoice, opts: JobCardOptions = {}): string {
  const cur = opts.currency;
  const customer = invoice.customer;
  const branchContact = [opts.branchLocation, opts.branchPhone].filter(Boolean).join(" · ");
  const footer = opts.receiptFooter?.trim() || DEFAULT_RECEIPT_FOOTER;

  const rows = invoice.jobs
    .map((job) => {
      const balance = Math.max(Number(job.total_amount) - Number(job.amount_paid), 0);
      const services = job.items
        .map((item) => {
          const amount = item.length && item.width ? `${qty(item.length)} × ${qty(item.width)}` : `× ${qty(item.quantity)}`;
          return `<div>${escapeHtml(item.service_name || item.description || "Service")} <span class="muted">${escapeHtml(amount)}</span></div>`;
        })
        .join("");
      const discount = Number(job.discount_amount) > 0
        ? `<div class="muted">Discount − ${escapeHtml(money(job.discount_amount, cur))}</div>`
        : "";
      return `
        <tr>
          <td><div class="mono">${escapeHtml(job.job_number)}</div><div class="muted">${escapeHtml(fmtDate(job.created_at))}</div></td>
          <td class="mono">${escapeHtml(job.plate_number ?? "—")}</td>
          <td>${services}${discount}</td>
          <td class="num">${escapeHtml(money(job.total_amount, cur))}</td>
          <td class="num">${escapeHtml(money(job.amount_paid, cur))}</td>
          <td class="num strong">${escapeHtml(money(balance, cur))}</td>
        </tr>`;
    })
    .join("");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Invoice ${escapeHtml(invoice.invoice_number)}</title>
<style>
  @page { size: A4; margin: 15mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body { font: 12px/1.45 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #111; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
  .logo { max-width: 45mm; max-height: 22mm; object-fit: contain; margin-bottom: 6px; display: block; }
  .business { font-size: 18px; font-weight: 700; }
  .muted { color: #555; }
  .title { font-size: 28px; font-weight: 800; letter-spacing: 3px; text-align: right; }
  .meta { margin-top: 6px; text-align: right; }
  .meta div span:first-child { color: #555; margin-right: 8px; }
  .billto { margin: 24px 0 16px; padding: 12px 14px; border: 1px solid #ddd; border-radius: 6px; width: 60%; }
  .label { font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: #555; margin-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: .5px; color: #555; border-bottom: 2px solid #111; padding: 6px 8px; }
  td { padding: 8px; border-bottom: 1px solid #e5e5e5; vertical-align: top; }
  tr { break-inside: avoid; }
  .num { text-align: right; white-space: nowrap; }
  .mono { font-family: ui-monospace, Menlo, Consolas, monospace; }
  .strong { font-weight: 700; }
  .totals { margin-left: auto; margin-top: 16px; width: 45%; }
  .totals .row { display: flex; justify-content: space-between; padding: 4px 0; }
  .totals .due { border-top: 2px solid #111; margin-top: 4px; padding-top: 8px; font-size: 16px; font-weight: 800; }
  .notes { margin-top: 24px; white-space: pre-wrap; }
  .footer { margin-top: 32px; padding-top: 12px; border-top: 1px solid #ddd; text-align: center; white-space: pre-wrap; }
  .brand { margin-top: 8px; font-size: 10px; color: #777; text-align: center; }
</style>
</head>
<body>
  <div class="header">
    <div>
      ${opts.businessLogo ? `<img class="logo" src="${escapeHtml(opts.businessLogo)}" alt="" />` : ""}
      ${opts.businessName ? `<div class="business">${escapeHtml(opts.businessName)}</div>` : ""}
      ${opts.branchName ? `<div>${escapeHtml(opts.branchName)}</div>` : ""}
      ${branchContact ? `<div class="muted">${escapeHtml(branchContact)}</div>` : ""}
    </div>
    <div>
      <div class="title">INVOICE</div>
      <div class="meta">
        <div><span>Invoice no.</span><strong class="mono">${escapeHtml(invoice.invoice_number)}</strong></div>
        <div><span>Issued</span>${escapeHtml(fmtDate(invoice.issued_at))}</div>
        ${invoice.due_date ? `<div><span>Due</span><strong>${escapeHtml(fmtDate(invoice.due_date))}</strong></div>` : ""}
      </div>
    </div>
  </div>

  <div class="billto">
    <div class="label">Bill to</div>
    ${customer.name ? `<div class="strong">${escapeHtml(customer.name)}</div>` : ""}
    <div>${escapeHtml(customer.phone)}</div>
    ${customer.email ? `<div>${escapeHtml(customer.email)}</div>` : ""}
  </div>

  <table>
    <thead>
      <tr>
        <th>Sale</th><th>Vehicle</th><th>Services</th>
        <th class="num">Total</th><th class="num">Paid</th><th class="num">Balance</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>

  <div class="totals">
    <div class="row"><span>Total (${invoice.jobs.length} sale${invoice.jobs.length === 1 ? "" : "s"})</span><span>${escapeHtml(money(invoice.total_amount, cur))}</span></div>
    <div class="row"><span>Amount paid</span><span>− ${escapeHtml(money(invoice.amount_paid, cur))}</span></div>
    <div class="row due"><span>Balance due</span><span>${escapeHtml(money(invoice.balance_due, cur))}</span></div>
  </div>

  ${invoice.notes ? `<div class="notes"><div class="label">Notes</div>${escapeHtml(invoice.notes)}</div>` : ""}

  <div class="footer">${escapeHtml(footer)}</div>
  <div class="brand">${SYSTEM_BRANDING.map(escapeHtml).join(" · ")}</div>
</body>
</html>`;
}

/** Opens the print dialog; choosing "Save as PDF" downloads it as "Invoice INV-…". */
export function printInvoice(invoice: Invoice, opts?: JobCardOptions): void {
  printHtml(renderInvoiceHtml(invoice, opts));
}
