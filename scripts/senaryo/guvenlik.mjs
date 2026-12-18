/**
 * Dentumi — erişim güvenliği testleri (yerel Supabase).
 *
 * 1) Giriş yapmamış (anonim) istemci: hiçbir tablo/görünümden satır okuyamaz, yazamaz, hiçbir
 *    fonksiyonu çağıramaz, hiçbir dosyayı indiremez ya da listeleyemez.
 * 2) Dosyalar (belgeler, röntgenler, profil fotoğrafları): başka klinik, platform yöneticisi
 *    ve mesai tableti erişemez; rol izinleri (anamnez = sağlık bilgisi) dosyada da geçerli;
 *    yalnızca izin verilen türde ve boyutta dosya yüklenir; salt okunur klinik yükleyemez.
 *
 * Test dosyalarının adı "zz-senaryo" içerir; temizlik-guvenlik.sql başta ve sonda çalışır.
 */
import { C1, anonClient, check, finish, loginAll, section, sql, sqlFile, step } from './ortak.mjs';

const cleanup = () => sqlFile('temizlik-guvenlik.sql');
cleanup();
const U = await loginAll();
const anon = anonClient();

const E1 = 'e0000000-0000-4000-8000-000000000001';
const KVKK = `${C1}/${E1}/kvkk/dd000000-0000-4000-8000-0000000000d1/1.jpg`;
const ANAMNEZ = `${C1}/${E1}/anamnez/dd000000-0000-4000-8000-0000000000d2/1.jpg`;
const PROFIL = sql(
  `select name from storage.objects where bucket_id = 'profil' and name like '${C1}/%' limit 1`,
);
const DOC_ID = 'eeeeeeee-0000-4000-8000-000000000001';
const upPath = (kind, file = 'zz-senaryo.jpg') => `${C1}/${E1}/${kind}/${DOC_ID}/${file}`;
const jpeg = (size = 2048) =>
  new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(size).fill(0), 0xff, 0xd9])], {
    type: 'image/jpeg',
  });

const download = (c, bucket, path) => c.storage.from(bucket).download(path);
const upload = (c, bucket, path, body = jpeg(), contentType = 'image/jpeg') =>
  c.storage.from(bucket).upload(path, body, { contentType, upsert: false });
/** Liste boş ya da hata: dışarıya dosya adı sızmıyor */
const emptyOrError = (r) =>
  r.error ? true : (r.data?.length ?? 0) === 0 ? true : `${r.data.length} kayıt göründü`;

// ---------------------------------------------------------------------------
section('1 · Giriş yapmamış (anonim) istemci');
const relations = sql(
  `select string_agg(c.relname, ' ' order by c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'v', 'm')`,
).split(' ');
const leaks = [];
for (const t of relations) {
  const r = await anon.from(t).select('*').limit(1);
  if (!r.error && r.data?.length) leaks.push(t);
}
await check(`Hiçbir tablo/görünümden satır okunamaz (${relations.length} ilişki denendi)`, () =>
  leaks.length ? `okunabilen: ${leaks.join(', ')}` : true,
);
await check('Anonim rol hiçbir fonksiyonu çalıştıramaz', () => {
  const v = sql(
    `select coalesce(string_agg(p.proname, ', '), '') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`,
  );
  const priv = sql(`select has_schema_privilege('anon', 'private', 'usage')`);
  return v === '' && priv === 'f' ? true : `public: ${v || '-'}, private şemasına erişim: ${priv}`;
});
await check('Anonim rolün tablolarda hiçbir izni yok (TRUNCATE dahil)', () => {
  const v = sql(
    `select count(*) from information_schema.role_table_grants where grantee = 'anon' and table_schema in ('public', 'private')`,
  );
  return v === '0' ? true : `${v} izin`;
});
await step(
  'Anonim hasta ekleyemez',
  () => anon.from('patients').insert({ clinic_id: C1, first_name: 'ZZ', last_name: 'Senaryo' }),
  'err',
);
await step(
  'Anonim klinik ayarını değiştiremez',
  () => anon.rpc('close_cash_day', { p_clinic: C1, p_day: '2027-01-01', p_counted: 0, p_note: '' }),
  'err',
);
await step('Anonim belge indiremez', () => download(anon, 'belgeler', KVKK), 'err');
await step('Anonim profil fotoğrafı indiremez', () => download(anon, 'profil', PROFIL), 'err');
await step(
  'Anonim belge klasörünü listeleyemez',
  () => anon.storage.from('belgeler').list(`${C1}/${E1}/kvkk`),
  emptyOrError,
);
await step('Anonim dosya yükleyemez', () => upload(anon, 'belgeler', upPath('kvkk')), 'err');
await step(
  'Anonim imzalı bağlantı alamaz',
  () => anon.storage.from('belgeler').createSignedUrl(KVKK, 60),
  'err',
);

// ---------------------------------------------------------------------------
section('2 · Hasta belgeleri (belgeler)');
await step('Resepsiyon KVKK belgesini indirir', () => download(U.resepsiyon, 'belgeler', KVKK));
await step('Hekim anamnez formunu indirir (sağlık bilgisi)', () =>
  download(U.hekim, 'belgeler', ANAMNEZ),
);
await step('Muhasebe belgeleri indiremez', () => download(U.muhasebe, 'belgeler', KVKK), 'err');
await step(
  'Başka kliniğin sahibi belgeyi indiremez',
  () => download(U.klinik2, 'belgeler', KVKK),
  'err',
);
await step(
  'Başka klinik imzalı bağlantı da alamaz',
  () => U.klinik2.storage.from('belgeler').createSignedUrl(KVKK, 60),
  'err',
);
await step(
  'Başka klinik klasörü listeleyemez',
  () => U.klinik2.storage.from('belgeler').list(`${C1}/${E1}/kvkk`),
  emptyOrError,
);
await step(
  'Platform yöneticisi hasta belgesi indiremez',
  () => download(U.platform, 'belgeler', KVKK),
  'err',
);
await step('Mesai tableti belge indiremez', () => download(U.ekran, 'belgeler', KVKK), 'err');
await step('Resepsiyon KVKK belgesi yükler', () =>
  upload(U.resepsiyon, 'belgeler', upPath('kvkk')),
);
await step(
  'Hekim belge yükleyemez (yalnızca görür)',
  () => upload(U.hekim, 'belgeler', upPath('tedavi_onam')),
  'err',
);
await step(
  'Tanımsız belge türüne yüklenemez',
  () => upload(U.resepsiyon, 'belgeler', upPath('baska')),
  'err',
);
await step(
  'Başka klinik bu kliniğin klasörüne yükleyemez',
  () => upload(U.klinik2, 'belgeler', upPath('kvkk', 'zz-senaryo-2.jpg')),
  'err',
);
await step(
  'HTML dosyası yüklenemez (yalnızca JPEG/PNG/PDF)',
  () =>
    upload(
      U.resepsiyon,
      'belgeler',
      upPath('kvkk', 'zz-senaryo.html'),
      new Blob(['<script>alert(1)</script>'], { type: 'text/html' }),
      'text/html',
    ),
  'err',
);
await step(
  '10 MB üstü dosya yüklenemez',
  () =>
    upload(
      U.resepsiyon,
      'belgeler',
      upPath('kvkk', 'zz-senaryo-buyuk.jpg'),
      jpeg(11 * 1024 * 1024),
    ),
  'err',
);
await step('PDF yüklenebilir', () =>
  upload(
    U.resepsiyon,
    'belgeler',
    upPath('kvkk', 'zz-senaryo.pdf'),
    new Blob(['%PDF-1.4\n%%EOF\n'], { type: 'application/pdf' }),
    'application/pdf',
  ),
);
await step(
  'Var olan dosyanın üzerine yazılamaz',
  () =>
    U.resepsiyon.storage
      .from('belgeler')
      .upload(KVKK, jpeg(), { contentType: 'image/jpeg', upsert: true }),
  'err',
);
await step(
  'Resepsiyon belge dosyasını silemez',
  () => U.resepsiyon.storage.from('belgeler').remove([KVKK]),
  (r) => {
    const still = sql(
      `select count(*) from storage.objects where bucket_id = 'belgeler' and name = '${KVKK}'`,
    );
    return still === '1' ? true : 'dosya silindi!';
  },
);
sql(`update clinic_subscriptions set status = 'salt_okunur' where clinic_id = '${C1}'`);
await step(
  'Salt okunur klinik belge yükleyemez',
  () => upload(U.resepsiyon, 'belgeler', upPath('kvkk', 'zz-senaryo-salt.jpg')),
  'err',
);
await step('Salt okunur klinik belgeleri hâlâ indirir', () =>
  download(U.resepsiyon, 'belgeler', KVKK),
);
sql(`update clinic_subscriptions set status = 'aktif' where clinic_id = '${C1}'`);

// ---------------------------------------------------------------------------
section('3 · Röntgenler (radiographs)');
const RX = `${C1}/${E1}/zz-senaryo-rontgen.jpg`;
await step('Hekim röntgen yükler', () => upload(U.hekim, 'radiographs', RX));
await step('Hekim röntgeni görür', () => download(U.hekim, 'radiographs', RX));
await step('Resepsiyon röntgeni göremez', () => download(U.resepsiyon, 'radiographs', RX), 'err');
await step('Başka klinik röntgeni göremez', () => download(U.klinik2, 'radiographs', RX), 'err');
await step(
  'Başka klinik bu kliniğe röntgen yükleyemez',
  () => upload(U.klinik2, 'radiographs', `${C1}/${E1}/zz-senaryo-rontgen-2.jpg`),
  'err',
);
await step(
  'Resepsiyon röntgen yükleyemez',
  () => upload(U.resepsiyon, 'radiographs', `${C1}/${E1}/zz-senaryo-rontgen-3.jpg`),
  'err',
);

// ---------------------------------------------------------------------------
section('4 · Profil fotoğrafları (profil)');
await step('Ekip arkadaşı profil fotoğrafını görür', () => download(U.asistan, 'profil', PROFIL));
await step(
  'Başka klinik profil fotoğrafını göremez',
  () => download(U.klinik2, 'profil', PROFIL),
  'err',
);
await step(
  'Başkasının klasörüne profil fotoğrafı yüklenemez',
  () => upload(U.asistan, 'profil', `${PROFIL.split('/').slice(0, 2).join('/')}/zz-senaryo.jpg`),
  'err',
);
await step(
  'Başkasının profil fotoğrafı silinemez',
  () => U.asistan.storage.from('profil').remove([PROFIL]),
  () => {
    const still = sql(
      `select count(*) from storage.objects where bucket_id = 'profil' and name = '${PROFIL}'`,
    );
    return still === '1' ? true : 'fotoğraf silindi!';
  },
);

finish(cleanup);
