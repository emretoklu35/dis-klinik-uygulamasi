/**
 * Proforma: tedavi planından hazırlanan, hastanın imzaladığı fiyat teklifi belgesi.
 *  - buildProformaHtml: yazdırma / PDF için bağımsız HTML sayfası
 *  - printProforma: telefonda yazdırma penceresi; web'de ayrı pencerede yazdırır
 *    (web'de expo-print yalnızca açık sayfayı yazdırabildiği için)
 *  - shareProforma: telefonda PDF oluşturup paylaşma menüsünü açar
 */

import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { odontogramSvg } from '@/features/notes/odontogram';
import type { ToothState } from '@/features/notes/teeth';
import { formatTL } from '@/lib/money';

import { PROFORMA_TEXTS, proformaDate, type ProformaOptions } from './proforma-options';
import type { PlanApproval, Treatment } from './types';

export type ProformaData = {
  clinicName: string;
  clinicAddress?: string;
  clinicPhone?: string;
  clinicEmail?: string;
  patientName: string;
  patientBirthDate?: string;
  planTitle: string;
  doctorName: string;
  date: string;
  items: Treatment[];
  states: Map<number, ToothState>;
  approval?: PlanApproval;
  options: ProformaOptions;
  /** İşlem adı (seçilen dilde) */
  nameOf: (t: Treatment) => string;
};

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export function proformaTotal(items: Treatment[]) {
  return items.reduce((s, t) => s + (t.amount ?? 0), 0);
}

export function proformaListTotal(items: Treatment[]) {
  return items.reduce((s, t) => s + (t.listAmount ?? t.amount ?? 0), 0);
}

/** Proformadaki satır: aynı işlem, aynı durum ve aynı fiyattaki işlemler tek satırda (ör. "×9") */
export type ProformaRow = {
  key: string;
  ids: string[];
  procedure: string;
  count: number;
  teeth: string;
  status: Treatment['status'];
  completedOn?: string;
  unit?: number;
  unitList?: number;
  total?: number;
  totalList?: number;
};

export function groupProformaRows(
  items: Treatment[],
  nameOf: (t: Treatment) => string = (t) => t.procedure,
  wholeMouth = 'Tüm ağız',
): ProformaRow[] {
  const rows = new Map<string, ProformaRow>();
  for (const t of items) {
    const key = [t.procedure, t.tdbCode ?? '', t.status, t.amount ?? '', t.listAmount ?? ''].join('|');
    const r = rows.get(key);
    if (r) {
      r.ids.push(t.id);
      r.count += 1;
      if (t.tooth) r.teeth = r.teeth ? `${r.teeth}, ${t.tooth}` : t.tooth;
      if (t.status === 'tamamlandi' && (!r.completedOn || t.date > r.completedOn))
        r.completedOn = t.date;
    } else {
      rows.set(key, {
        key,
        ids: [t.id],
        procedure: nameOf(t),
        count: 1,
        teeth: t.tooth ?? '',
        status: t.status,
        completedOn: t.status === 'tamamlandi' ? t.date : undefined,
        unit: t.amount,
        unitList: t.listAmount ?? t.amount,
      });
    }
  }
  return [...rows.values()].map((r) => ({
    ...r,
    teeth: r.teeth || wholeMouth,
    total: r.unit != null ? r.unit * r.count : undefined,
    totalList: r.unitList != null ? r.unitList * r.count : undefined,
  }));
}

const money = (now: number | undefined, list: number | undefined, showList: boolean) =>
  now == null
    ? '—'
    : showList && list != null && list > now
      ? `<s>${formatTL(list)}</s><br>${formatTL(now)}`
      : formatTL(now);

export function buildProformaHtml(d: ProformaData) {
  const o = d.options;
  const s = o.show;
  const tx = PROFORMA_TEXTS[o.lang];
  const priced = o.priced;
  const showUnit = priced && s.unit;
  const showList = priced && s.discount;
  const rows = groupProformaRows(d.items, d.nameOf, tx.wholeMouth)
    .map(
      (r) => `<tr>
  <td>${esc(r.procedure)}${r.count > 1 ? ` ×${r.count}` : ''}</td>
  <td>${esc(r.teeth)}</td>
  ${s.status ? `<td><span class="st st-${r.status}">${esc(tx.statuses[r.status])}</span></td><td>${r.completedOn ? esc(proformaDate(o.lang, r.completedOn)) : ''}</td>` : ''}
  ${showUnit ? `<td class="num">${money(r.unit, r.unitList, showList)}</td>` : ''}
  ${priced ? `<td class="num">${money(r.total, r.totalList, showList)}</td>` : ''}
</tr>`,
    )
    .join('');
  const total = proformaTotal(d.items);
  const listTotal = proformaListTotal(d.items);
  const contact = s.contact
    ? [d.clinicAddress, d.clinicPhone, d.clinicEmail].filter(Boolean).map((x) => esc(x!))
    : [];
  const sig = !s.sign
    ? ''
    : d.approval
      ? `<div class="sign">
  <svg viewBox="0 0 ${d.approval.signature.w} ${d.approval.signature.h}" preserveAspectRatio="xMidYMid meet">
    <path d="${esc(d.approval.signature.d)}" fill="none" stroke="#0F1E2C" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
  <div class="signmeta">${esc(tx.approved)} · ${esc(new Date(d.approval.signedAt).toLocaleString(tx.locale))}
  ${priced ? `· ${esc(tx.total)} ${formatTL(d.approval.total)}` : ''}${d.approval.recordedByName ? ` · ${esc(tx.recordedBy)}: ${esc(d.approval.recordedByName)}` : ''}</div>
</div>`
      : `<div class="sign empty"><div class="signline"></div><div class="signmeta">${esc(tx.sign)}</div></div>`;
  const notes = o.notes.trim();
  const title = priced ? tx.title : tx.planTitle;

  return `<!DOCTYPE html>
<html lang="${o.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ${esc(d.patientName)}</title>
<style>
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { font-family: Helvetica, Arial, sans-serif; color: #0F1E2C; margin: 0; font-size: 12px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0F1E2C; padding-bottom: 10px; }
  .clinic { font-size: 18px; font-weight: 700; }
  .muted { color: #56636F; }
  .title { text-align: right; }
  .title h1 { margin: 0; font-size: 20px; letter-spacing: 2px; }
  .info { display: flex; gap: 32px; margin: 14px 0; }
  .info b { display: block; font-size: 10px; color: #6B7781; text-transform: uppercase; letter-spacing: .5px; margin-bottom: 2px; }
  .chart { margin: 8px 0 14px; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 10px; color: #6B7781; text-transform: uppercase; letter-spacing: .5px; border-bottom: 1px solid #C9D2D8; padding: 6px 4px; }
  td { padding: 7px 4px; border-bottom: 1px solid #EEF1F0; vertical-align: top; }
  .num { text-align: right; white-space: nowrap; }
  .st { font-size: 10px; padding: 2px 6px; border-radius: 6px; background: #EEF1F0; }
  .st-tamamlandi { background: #E3F4EA; color: #15803D; }
  .st-devam { background: #FDF0E1; color: #B45309; }
  s { color: #9AA8B2; }
  .sub { display: flex; justify-content: flex-end; gap: 40px; margin-top: 6px; color: #56636F; }
  .disc { color: #15803D; }
  .total { display: flex; justify-content: flex-end; gap: 40px; margin-top: 10px; font-size: 15px; font-weight: 700; }
  .notes { margin-top: 16px; padding: 10px 12px; border: 1px solid #DDE4E1; border-radius: 8px; white-space: pre-line; line-height: 1.5; }
  .notes b { display: block; font-size: 10px; color: #6B7781; text-transform: uppercase; letter-spacing: .5px; margin-bottom: 4px; }
  .sign { margin: 28px auto 0; width: 280px; text-align: center; }
  .sign svg { width: 280px; height: 110px; background: #F6F8F7; border-radius: 8px; }
  .signline { height: 90px; border-bottom: 1px solid #0F1E2C; }
  .signmeta { font-size: 10px; color: #56636F; margin-top: 6px; }
  .note { font-size: 10px; color: #6B7781; margin-top: 18px; }
  .foot { margin-top: 24px; text-align: center; font-size: 9px; color: #9AA8B2; }
</style></head>
<body>
  <div class="head">
    <div><div class="clinic">${esc(d.clinicName)}</div>${contact.length ? `<div class="muted">${contact.join(' · ')}</div>` : ''}${s.doctor ? `<div class="muted">${esc(d.doctorName)}</div>` : ''}</div>
    <div class="title"><h1>${esc(title)}</h1><div class="muted">${esc(tx.date)}: ${esc(d.date)}</div></div>
  </div>
  <div class="info">
    <div><b>${esc(tx.patient)}</b>${esc(d.patientName)}</div>
    ${s.birthDate && d.patientBirthDate ? `<div><b>${esc(tx.birthDate)}</b>${esc(proformaDate(o.lang, d.patientBirthDate))}</div>` : ''}
    <div><b>${esc(tx.plan)}</b>${esc(d.planTitle)}</div>
  </div>
  ${s.chart ? `<div class="chart">${odontogramSvg(d.states)}</div>` : ''}
  <table>
    <thead><tr><th>${esc(tx.treatment)}</th><th>${esc(tx.tooth)}</th>${s.status ? `<th>${esc(tx.status)}</th><th>${esc(tx.completed)}</th>` : ''}${showUnit ? `<th class="num">${esc(tx.unit)}</th>` : ''}${priced ? `<th class="num">${esc(tx.total)}</th>` : ''}</tr></thead>
    <tbody>${rows}</tbody>
  </table>
  ${showList && listTotal > total ? `<div class="sub"><span>${esc(tx.listPrice)}</span><span>${formatTL(listTotal)}</span></div><div class="sub disc"><span>${esc(tx.discount)}</span><span>−${formatTL(listTotal - total)}</span></div>` : ''}
  ${priced ? `<div class="total"><span>${esc(tx.total)}</span><span>${formatTL(total)}</span></div>` : ''}
  ${notes ? `<div class="notes"><b>${esc(tx.notes)}</b>${esc(notes)}</div>` : ''}
  ${sig}
  <div class="note">${esc(priced ? tx.disclaimer : tx.disclaimerPlain)}</div>
  <div class="foot">${o.lang === 'en' ? 'Prepared with Dentumi.' : 'Dentumi ile hazırlanmıştır.'}</div>
</body></html>`;
}

/** Yazdır / PDF olarak kaydet (yazdırma penceresinden). */
export async function printProforma(html: string) {
  if (Platform.OS === 'web') {
    const win = window.open('', '_blank');
    if (!win)
      throw new Error(
        'Yazdırma penceresi açılamadı; tarayıcının açılır pencere iznini kontrol edin.',
      );
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    // Yazı tipleri ve SVG yerleşsin diye kısa bekleme
    setTimeout(() => win.print(), 300);
    return;
  }
  await Print.printAsync({ html });
}

/** Telefonda PDF oluşturup paylaş (WhatsApp, e-posta…). Web'de yazdırma penceresine düşer. */
export async function shareProforma(html: string, fileTitle: string) {
  if (Platform.OS === 'web') return printProforma(html);
  const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842 });
  if (!(await Sharing.isAvailableAsync())) throw new Error('Bu cihazda paylaşma kullanılamıyor.');
  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: fileTitle,
  });
}
