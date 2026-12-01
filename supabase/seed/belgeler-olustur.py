"""
Demo belgeleri (SAHTE) üretir: KVKK formu, anamnez formu ve implant onam formu.
Gerçek bir kişiye ya da kliniğe ait değildir; her sayfada "SAHTE DEMO BELGESİ" yazar.

Kullanım (macOS):
  python3 belgeler-olustur.py
  for f in kvkk anamnez implant; do sips -s format png $f.svg --out $f.png && \
    sips -s format jpeg -s formatOptions 82 $f.png --out $f.jpg; done
Çıkan JPEG'ler seed/belgeler/<klinik>/<hasta>/<tür>/<belge>/1.jpg yoluna konur.
"""
W, H = 1000, 1414
HAND = "Bradley Hand, Noteworthy, Marker Felt, cursive"
def page(title, body, sig_name, date):
    s = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">',
         f'<rect x="0" y="0" width="{W}" height="{H}" fill="#FFFFFF"/>',
         f'<rect x="40" y="40" width="{W-80}" height="{H-80}" fill="none" stroke="#2B3A44" stroke-width="3"/>',
         '<text x="80" y="120" font-family="Helvetica" font-size="30" font-weight="bold" fill="#0B1722">Örnek Diş Polikliniği</text>',
         '<text x="80" y="150" font-family="Helvetica" font-size="16" fill="#56636F">Demo Mahallesi, Örnek Caddesi No:1 · 0500 000 00 00</text>',
         f'<line x1="80" y1="175" x2="{W-80}" y2="175" stroke="#2B3A44" stroke-width="2"/>',
         f'<text x="80" y="225" font-family="Helvetica" font-size="26" font-weight="bold" fill="#0B1722">{title}</text>',
         f'<text x="{W/2}" y="{H/2}" font-family="Helvetica" font-size="78" font-weight="bold" fill="#F6DEDB" text-anchor="middle" transform="rotate(-30 {W/2} {H/2})">SAHTE DEMO BELGESİ</text>']
    s += body
    s += [f'<text x="80" y="{H-210}" font-family="Helvetica" font-size="17" fill="#2B3A44">Hasta adı soyadı:</text>',
          f'<text x="245" y="{H-212}" font-family="{HAND}" font-size="30" fill="#1E3A8A">{sig_name}</text>',
          f'<line x1="240" y1="{H-205}" x2="560" y2="{H-205}" stroke="#2B3A44"/>',
          f'<text x="600" y="{H-210}" font-family="Helvetica" font-size="17" fill="#2B3A44">Tarih:</text>',
          f'<text x="660" y="{H-212}" font-family="{HAND}" font-size="30" fill="#1E3A8A">{date}</text>',
          f'<line x1="655" y1="{H-205}" x2="900" y2="{H-205}" stroke="#2B3A44"/>',
          f'<text x="80" y="{H-140}" font-family="Helvetica" font-size="17" fill="#2B3A44">İmza:</text>',
          f'<path d="M150 {H-130} c30 -40 60 30 90 -10 s40 -30 70 5 s40 20 80 -15" stroke="#1E3A8A" stroke-width="3" fill="none"/>',
          f'<line x1="140" y1="{H-120}" x2="460" y2="{H-120}" stroke="#2B3A44"/>',
          f'<text x="{W/2}" y="{H-70}" font-family="Helvetica" font-size="14" fill="#B42318" text-anchor="middle">Bu belge uygulama tanıtımı için üretilmiş sahte bir örnektir; gerçek bir kişiye ait değildir.</text>',
          '</svg>']
    return "\n".join(s)

def para(lines, y0, size=17, gap=28):
    return [f'<text x="80" y="{y0+i*gap}" font-family="Helvetica" font-size="{size}" fill="#2B3A44">{l}</text>' for i, l in enumerate(lines)]

def box(x, y, label, checked):
    out = [f'<rect x="{x}" y="{y-16}" width="18" height="18" fill="none" stroke="#2B3A44" stroke-width="1.5"/>',
           f'<text x="{x+28}" y="{y}" font-family="Helvetica" font-size="17" fill="#2B3A44">{label}</text>']
    if checked:
        out.append(f'<path d="M{x-2} {y-8} l7 9 l14 -20" stroke="#1E3A8A" stroke-width="3" fill="none"/>')
    return out

# 1) KVKK
kv = para([
 "6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında; kimlik, iletişim, sağlık,",
 "görüntüleme (röntgen, fotoğraf) ve ödeme bilgilerim teşhis, tedavi, randevu, faturalama",
 "ve yasal yükümlülükler amacıyla kliniğiniz tarafından işlenecektir.",
 "",
 "Verilerim; laboratuvar, sigorta kuruluşları, Sağlık Bakanlığı sistemleri ve mali",
 "müşavir ile yalnızca bu amaçlarla paylaşılabilir. Kanun'un 11. maddesindeki haklarım",
 "(bilgi talep etme, düzeltme, silme, itiraz) konusunda bilgilendirildim.",
], 290)
kv += para(["Açık rıza (isteğe bağlı):"], 520, size=18)
kv += box(90, 565, "Randevu hatırlatmaları için SMS / WhatsApp mesajı almak istiyorum.", True)
kv += box(90, 605, "Kampanya ve tanıtım mesajları almak istiyorum.", False)
kv += box(90, 645, "Tedavi öncesi/sonrası fotoğraflarımın yüzüm gizlenerek tanıtımda kullanılmasına izin veriyorum.", False)
kv += para(["Aydınlatma metnini okudum, anladım."], 720, size=18)
kv += [f'<text x="420" y="722" font-family="{HAND}" font-size="30" fill="#1E3A8A">Okudum, anladım.</text>']
open("kvkk.svg","w").write(page("KVKK Aydınlatma ve Açık Rıza Formu", kv, "Demo Hasta", "03.02.2025"))

# 2) Anamnez
an = para(["Lütfen sağlık durumunuzla ilgili soruları eksiksiz yanıtlayınız."], 270)
qs = [("Yüksek tansiyon",False),("Kalp hastalığı / kalp krizi",False),("Diyabet",False),("Astım / KOAH",False),
      ("Kanama / pıhtılaşma sorunu",False),("Hepatit B / C, HIV, Tüberküloz",False),("Kan sulandırıcı ilaç kullanımı",False),
      ("Daha önce anestezide sorun",False),("Gebelik / emzirme",False),("Sigara kullanımı",False)]
y = 330
for q, yes in qs:
    an += [f'<text x="80" y="{y}" font-family="Helvetica" font-size="17" fill="#2B3A44">{q}</text>']
    an += box(640, y, "Evet", yes) + box(760, y, "Hayır", not yes)
    y += 44
an += [f'<text x="80" y="{y+20}" font-family="Helvetica" font-size="17" fill="#2B3A44">Alerjiniz var mı? Varsa yazınız:</text>',
       f'<text x="380" y="{y+18}" font-family="{HAND}" font-size="30" fill="#1E3A8A">Penisilin</text>',
       f'<line x1="375" y1="{y+26}" x2="900" y2="{y+26}" stroke="#2B3A44"/>',
       f'<text x="80" y="{y+75}" font-family="Helvetica" font-size="17" fill="#2B3A44">Düzenli kullandığınız ilaçlar:</text>',
       f'<text x="360" y="{y+73}" font-family="{HAND}" font-size="30" fill="#1E3A8A">Yok</text>',
       f'<line x1="355" y1="{y+81}" x2="900" y2="{y+81}" stroke="#2B3A44"/>',
       f'<text x="80" y="{y+135}" font-family="Helvetica" font-size="16" fill="#2B3A44">Verdiğim bilgilerin doğru olduğunu beyan ederim.</text>']
open("anamnez.svg","w").write(page("Anamnez (Sağlık Bilgi) Formu", an, "Demo Hasta", "03.02.2025"))

# 3) Tedavi onamı - implant
im = para([
 "İşlem: Diş implantı uygulaması · Bölge: 46",
 "",
 "Hekimim tarafından; işlemin nasıl yapılacağı, beklenen sonuç ve süresi, alternatif",
 "tedaviler (köprü, hareketli protez) ve tedavi yapılmazsa oluşabilecek durumlar",
 "hakkında bilgilendirildim.",
 "",
 "Olası riskler: ağrı, şişlik, morarma, kanama, enfeksiyon, geçici ya da kalıcı",
 "uyuşma (sinir hasarı), implantın kemikle kaynaşmaması ve yeniden işlem gerekmesi,",
 "sinüs ile ilgili sorunlar.",
 "",
 "İşlem sonrası bakım ve kontrol randevularına uymam gerektiği, sigaranın başarıyı",
 "olumsuz etkileyebileceği bana anlatıldı. Sorularım yanıtlandı.",
], 290)
im += para(["Yukarıdaki bilgileri okudum, anladım ve işlemin yapılmasını kabul ediyorum."], 680, size=18)
im += [f'<text x="80" y="760" font-family="{HAND}" font-size="32" fill="#1E3A8A">Okudum, anladım, kabul ediyorum.</text>',
       '<text x="560" y="1110" font-family="Helvetica" font-size="17" fill="#2B3A44">Hekim: Dr. Demo B</text>',
       '<path d="M560 1150 c25 -30 50 20 75 -5 s35 -25 60 5" stroke="#0B6E69" stroke-width="3" fill="none"/>']
open("implant.svg","w").write(page("Bilgilendirilmiş Onam Formu · İmplant", im, "Demo Hasta 3", "20.11.2026"))
