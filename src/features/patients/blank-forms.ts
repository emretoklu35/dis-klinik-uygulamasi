/**
 * Boş formlar: hasta adı ve klinik bilgisi basılı, elle doldurulup ıslak imzalanacak kâğıt formlar
 * (KVKK onamı, anamnez, tedavi onamı). İmzalanan form sonra Belgeler'e fotoğraf/PDF olarak yüklenir.
 *
 * Metinler genel örnek metinlerdir; klinik kendi hukuk danışmanıyla gözden geçirmelidir.
 */

import { ANAMNESIS_GROUPS } from './anamnesis';

export type BlankFormKind = 'kvkk' | 'anamnez' | 'tedavi_onam';

export const BLANK_FORMS: { kind: BlankFormKind; label: string; hint: string }[] = [
  { kind: 'kvkk', label: 'KVKK onam formu', hint: 'Aydınlatma metni ve açık rıza' },
  { kind: 'anamnez', label: 'Anamnez formu', hint: 'Sağlık soruları, alerji ve ilaçlar' },
  {
    kind: 'tedavi_onam',
    label: 'Tedavi onam formu',
    hint: 'Onam isteyen plan işlemleri basılı gelir; yoksa elle yazılır',
  },
];

export type BlankFormData = {
  clinic: { name: string; address?: string; phone?: string; email?: string };
  patient: { name: string; birthDate?: string; phone?: string };
  /** Tedavi onamı: plandaki tamamlanmamış işlemler */
  treatments?: { procedure: string; tooth?: string }[];
};

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

const longDate = (key: string) =>
  new Date(`${key}T12:00:00`).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

const box = '<span class="box"></span>';

function header(d: BlankFormData, title: string) {
  const contact = [d.clinic.address, d.clinic.phone, d.clinic.email].filter(Boolean).join(' · ');
  return `
<div class="head">
  <div><div class="clinic">${esc(d.clinic.name)}</div>${contact ? `<div class="muted">${esc(contact)}</div>` : ''}</div>
  <h1>${esc(title)}</h1>
</div>
<div class="info">
  <div><b>Hasta</b>${esc(d.patient.name)}</div>
  <div><b>Doğum tarihi</b>${d.patient.birthDate ? esc(longDate(d.patient.birthDate)) : '<span class="blank"></span>'}</div>
  <div><b>Telefon</b>${d.patient.phone ? esc(d.patient.phone) : '<span class="blank"></span>'}</div>
</div>`;
}

function signBlock(withDoctor: boolean) {
  const one = (label: string) => `
  <div class="signcol">
    <div class="signline"></div>
    <div class="signmeta">${label}</div>
  </div>`;
  return `
<div class="signs">
  ${one('Hasta / yasal temsilci adı soyadı ve imzası')}
  ${withDoctor ? one('Hekim adı soyadı ve imzası') : ''}
</div>
<div class="date">Tarih: ...... / ...... / ............</div>`;
}

function kvkk(d: BlankFormData) {
  return `
${header(d, 'KVKK AYDINLATMA VE AÇIK RIZA')}
<div class="text">
  <p>${esc(d.clinic.name)} (“Klinik”) olarak, 6698 sayılı Kişisel Verilerin Korunması Kanunu uyarınca kimlik,
  iletişim ve sağlık verilerinizi; muayene ve tedavinin yürütülmesi, randevu yönetimi, faturalandırma ve yasal
  yükümlülüklerin yerine getirilmesi amacıyla işlemekteyiz.</p>
  <p>Verileriniz yalnızca yetkili klinik çalışanlarınca görülür; yasal zorunluluk dışında üçüncü kişilerle
  paylaşılmaz. Tedavi için gerektiğinde (ör. diş laboratuvarı, röntgen merkezi) yalnızca gerekli bilgi aktarılır.
  Verilerinize erişme, düzeltilmesini veya silinmesini isteme ve diğer haklarınız için Klinik'e yazılı olarak
  başvurabilirsiniz.</p>
</div>
<div class="section">Açık rıza</div>
<div class="checks">
  <div>${box} Sağlık verilerimin muayene ve tedavim amacıyla işlenmesine onay veriyorum.</div>
  <div>${box} Randevu hatırlatmalarının SMS ile gönderilmesini istiyorum.</div>
  <div>${box} Randevu hatırlatmalarının WhatsApp ile gönderilmesini istiyorum.</div>
  <div>${box} Gerektiğinde telefonla aranmayı kabul ediyorum.</div>
</div>
<p class="small">Onayınızı dilediğiniz zaman Klinik'e bildirerek geri alabilirsiniz.</p>
${signBlock(false)}`;
}

function anamnez(d: BlankFormData) {
  const groups = ANAMNESIS_GROUPS.map(
    (g) => `
<div class="section">${esc(g.title)}</div>
<table class="qs">
  ${g.items
    .map(
      (q) =>
        `<tr><td>${esc(q.label)}</td><td class="yn">${box} Evet</td><td class="yn">${box} Hayır</td></tr>`,
    )
    .join('')}
</table>`,
  ).join('');
  return `
${header(d, 'ANAMNEZ FORMU')}
<p class="small">Lütfen her soruyu işaretleyin. Bilgileriniz yalnızca tedaviniz için kullanılır.</p>
${groups}
<div class="section">Diğer bilgiler</div>
<div class="lines">
  <div><b>Alerjiler</b> (ilaç, lateks, gıda…)<span class="line"></span></div>
  <div><b>Düzenli kullanılan ilaçlar</b><span class="line"></span></div>
  <div><b>Diğer hastalık / ameliyat</b><span class="line"></span></div>
</div>
<p class="small">Verdiğim bilgilerin doğru ve eksiksiz olduğunu, sağlık durumumda bir değişiklik olursa hekime
bildireceğimi beyan ederim.</p>
${signBlock(false)}`;
}

function tedaviOnam(d: BlankFormData) {
  const rows = d.treatments?.length
    ? d.treatments
        .map(
          (t) =>
            `<tr><td>${box}</td><td>${esc(t.procedure)}</td><td>${t.tooth ? esc(t.tooth) : '—'}</td></tr>`,
        )
        .join('')
    : [1, 2, 3, 4]
        .map(() => `<tr><td>${box}</td><td><span class="line"></span></td><td></td></tr>`)
        .join('');
  return `
${header(d, 'TEDAVİ ONAM FORMU')}
<div class="section">Yapılacak işlemler</div>
<table class="tx">
  <thead><tr><th></th><th>İşlem</th><th>Diş</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
<div class="text">
  <p>Hekimim tarafından; tedavinin amacı, nasıl yapılacağı, tahmini süresi, olası alternatifleri ve tedavi
  yapılmazsa oluşabilecek sonuçlar hakkında bilgilendirildim.</p>
  <p>Her tıbbi işlemde olduğu gibi bu işlemlerde de ağrı, şişlik, kanama, enfeksiyon, hassasiyet, uyuşukluk
  ve ek tedavi gereksinimi gibi riskler olabileceğini; sonucun kişiden kişiye değişebileceğini anladım.
  Sorularımı sorma fırsatım oldu ve yanıtlandı.</p>
  <p>Yukarıda işaretlenen işlemlerin yapılmasını kendi isteğimle kabul ediyorum.</p>
</div>
<div class="lines">
  <div><b>Hekimin ek açıklaması</b><span class="line"></span></div>
</div>
${signBlock(true)}`;
}

const CSS = `
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { font-family: Helvetica, Arial, sans-serif; color: #0F1E2C; margin: 0; font-size: 12px; line-height: 1.45; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2px solid #0F1E2C; padding-bottom: 10px; }
  .clinic { font-size: 17px; font-weight: 700; }
  .muted { color: #56636F; font-size: 11px; }
  h1 { margin: 0; font-size: 15px; letter-spacing: 1.5px; text-align: right; }
  .info { display: flex; gap: 32px; margin: 14px 0 6px; }
  .info b, .lines b { display: block; font-size: 10px; color: #6B7781; text-transform: uppercase; letter-spacing: .5px; margin-bottom: 2px; }
  .blank { display: inline-block; width: 120px; border-bottom: 1px solid #9AA8B2; height: 14px; }
  .section { margin: 14px 0 6px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .5px; color: #0F5E57; }
  .text p { margin: 0 0 8px; }
  .small { font-size: 10.5px; color: #56636F; }
  .box { display: inline-block; width: 12px; height: 12px; border: 1.2px solid #0F1E2C; border-radius: 2px; vertical-align: -2px; margin-right: 6px; }
  .checks div { margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; }
  .qs td { padding: 5px 4px; border-bottom: 1px solid #EEF1F0; }
  .qs .yn { width: 80px; white-space: nowrap; }
  .tx th { text-align: left; font-size: 10px; color: #6B7781; text-transform: uppercase; border-bottom: 1px solid #C9D2D8; padding: 5px 4px; }
  .tx td { padding: 7px 4px; border-bottom: 1px solid #EEF1F0; }
  .tx td:first-child { width: 26px; }
  .tx td:last-child { width: 80px; }
  .line { display: block; border-bottom: 1px solid #9AA8B2; height: 22px; }
  .lines div { margin: 10px 0; }
  .signs { display: flex; gap: 40px; margin-top: 30px; }
  .signcol { flex: 1; text-align: center; }
  .signline { height: 70px; border-bottom: 1px solid #0F1E2C; }
  .signmeta { font-size: 10px; color: #56636F; margin-top: 6px; }
  .date { margin-top: 14px; font-size: 11px; }
  .foot { margin-top: 20px; text-align: center; font-size: 9px; color: #9AA8B2; }
`;

export function buildBlankFormHtml(kind: BlankFormKind, d: BlankFormData) {
  const body = kind === 'kvkk' ? kvkk(d) : kind === 'anamnez' ? anamnez(d) : tedaviOnam(d);
  const title = BLANK_FORMS.find((f) => f.kind === kind)!.label;
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(title)} · ${esc(d.patient.name)}</title>
<style>${CSS}</style></head><body>${body}
<div class="foot">İmzalı formu Belgeler'e yükleyin · Dentumi</div></body></html>`;
}
