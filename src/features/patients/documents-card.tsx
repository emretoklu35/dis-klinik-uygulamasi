/**
 * Hasta sayfası · Belgeler: imzalı kâğıt formların fotoğrafları.
 * Resepsiyon/hekim yükler; anamnezi sağlık bilgisi yetkisi olan açar; yönetim geçersiz sayabilir.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { BottomSheet } from '@/components/bottom-sheet';
import { PrintFormSheet } from '@/features/patients/print-form-sheet';
import { Button, Card, Divider, TextField } from '@/components/ui';
import { Colors, Fonts, Radius, Spacing } from '@/constants/theme';
import {
  documentKinds,
  documentsRepository,
  KIND_ORDER,
  MAX_FILE_BYTES,
  usePatientDocuments,
  type DocumentKind,
  type NewPage,
  type PatientDocument,
} from '@/features/patients/documents';
import {
  fetchConsentCandidates,
  treatmentLabel,
  type ConsentCandidate,
} from '@/features/consent/consent';
import { useClinicSession } from '@/features/session/session-context';
import { formatDateInput, formatDayShort, parseDateInput, todayKey } from '@/lib/dates';

type IconName = ComponentProps<typeof Ionicons>['name'];

const kindIcon: Record<DocumentKind, IconName> = {
  kvkk: 'shield-checkmark-outline',
  anamnez: 'medkit-outline',
  tedavi_onam: 'document-text-outline',
  diger: 'folder-open-outline',
};

const longDate = (key: string) =>
  new Date(`${key}T12:00:00`).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

export function DocumentsCard({
  patientId,
  patientName,
  patientInfo,
  onChanged,
  style,
  autoUpload,
}: {
  patientId: string;
  patientName: string;
  /** Boş formların üstüne basılır */
  patientInfo?: { birthDate?: string; phone?: string };
  /** KVKK yüklenince hasta bilgisi (onam durumu) yenilensin */
  onChanged?: () => void;
  style?: ViewStyle;
  /** Verilirse yükleme penceresi bu türle hemen açılır (ör. ?belge=anamnez) */
  autoUpload?: DocumentKind;
}) {
  const { can } = useClinicSession();
  const { data, loading, error, reload } = usePatientDocuments(patientId);
  const [adding, setAdding] = useState(() => !!autoUpload);
  const [preset, setPreset] = useState<DocumentKind | undefined>(autoUpload);
  const [viewing, setViewing] = useState<PatientDocument | null>(null);
  const [printing, setPrinting] = useState(false);
  const allowed = KIND_ORDER.filter((k) =>
    k === 'kvkk' ? can('belge.kvkk') : k === 'anamnez' ? can('belge.anamnez') : can('belge.yaz'),
  );
  const canUpload = allowed.length > 0;
  const active = data.filter((d) => !d.voidedAt);
  const hasKvkk = active.some((d) => d.kind === 'kvkk');

  return (
    <Card
      title={`Belgeler${active.length ? ` · ${active.length}` : ''}`}
      style={style}
      action={
        canUpload ? (
          <View style={styles.headerBtns}>
            <Pressable
              onPress={() => setPrinting(true)}
              accessibilityRole="button"
              hitSlop={6}
              style={styles.headerBtn}>
              <Ionicons name="print-outline" size={16} color={Colors.primary} />
              <Text style={styles.headerBtnText}>Form yazdır</Text>
            </Pressable>
            <Pressable
              onPress={() => setAdding(true)}
              accessibilityRole="button"
              hitSlop={6}
              style={styles.headerBtn}>
              <Ionicons name="cloud-upload-outline" size={16} color={Colors.primary} />
              <Text style={styles.headerBtnText}>Belge yükle</Text>
            </Pressable>
          </View>
        ) : undefined
      }>
      {!loading && !hasKvkk && can('kvkk.takip') ? (
        <View style={styles.warn}>
          <Ionicons name="alert-circle-outline" size={16} color={Colors.warning} />
          <Text style={styles.warnText}>KVKK onam formu yüklenmedi.</Text>
        </View>
      ) : null}

      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : loading && data.length === 0 ? (
        <ActivityIndicator color={Colors.primary} />
      ) : data.length === 0 ? (
        <Text style={styles.empty}>
          {canUpload
            ? 'Henüz belge yok. Hastanın el yazısıyla doldurup imzaladığı formların fotoğrafını çekip yükleyin.'
            : 'Bu hastaya henüz belge yüklenmedi. Formlar resepsiyon ya da asistan tarafından yüklenir.'}
        </Text>
      ) : (
        data.map((d, i) => (
          <View key={d.id}>
            {i > 0 ? <Divider /> : null}
            <Pressable
              onPress={() => setViewing(d)}
              accessibilityRole="button"
              accessibilityLabel={`${documentKinds[d.kind].label}, ${longDate(d.signedOn)}`}
              style={({ pressed }) => [
                styles.doc,
                pressed && { opacity: 0.7 },
                d.voidedAt && { opacity: 0.55 },
              ]}>
              {d.locked ? (
                <View style={[styles.thumb, styles.thumbLocked]}>
                  <Ionicons name="lock-closed" size={18} color={Colors.textMuted} />
                </View>
              ) : d.files[0]?.pdf ? (
                <PdfTile style={styles.thumb} small />
              ) : (
                <Image source={{ uri: d.urls[0] }} style={styles.thumb} resizeMode="cover" />
              )}
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View style={styles.titleRow}>
                  <Ionicons name={kindIcon[d.kind]} size={15} color={Colors.primary} />
                  <Text style={[styles.docTitle, d.voidedAt && styles.struck]} numberOfLines={1}>
                    {documentKinds[d.kind].label}
                    {d.title ? ` · ${d.title}` : ''}
                  </Text>
                </View>
                <Text style={styles.meta}>
                  İmza {longDate(d.signedOn)} · {pageCount(d)}
                  {d.uploadedByName ? ` · ${d.uploadedByName}` : ''}
                </Text>
                {d.voidedAt ? (
                  <Text style={[styles.meta, { color: Colors.danger }]}>
                    Geçersiz: {d.voidReason}
                  </Text>
                ) : d.locked ? (
                  <Text style={styles.meta}>Sağlık bilgisi içerir · yetkiniz yok</Text>
                ) : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
            </Pressable>
          </View>
        ))
      )}

      {adding && canUpload ? (
        <UploadSheet
          patientId={patientId}
          patientName={patientName}
          kinds={allowed}
          defaultKind={
            preset && allowed.includes(preset)
              ? preset
              : !hasKvkk && allowed.includes('kvkk')
                ? 'kvkk'
                : allowed[0]
          }
          onClose={() => {
            setAdding(false);
            setPreset(undefined);
          }}
          onSaved={() => {
            setAdding(false);
            setPreset(undefined);
            reload();
            onChanged?.();
          }}
        />
      ) : null}
      {printing ? (
        <PrintFormSheet
          patientId={patientId}
          patientName={patientName}
          patientInfo={patientInfo}
          onClose={() => setPrinting(false)}
        />
      ) : null}
      {viewing ? (
        <Viewer
          doc={viewing}
          patientName={patientName}
          onClose={() => setViewing(null)}
          onVoided={() => {
            setViewing(null);
            reload();
          }}
        />
      ) : null}
    </Card>
  );
}

function UploadSheet({
  patientId,
  patientName,
  kinds,
  defaultKind,
  onClose,
  onSaved,
}: {
  patientId: string;
  patientName: string;
  kinds: DocumentKind[];
  defaultKind: DocumentKind;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { clinic } = useClinicSession();
  const [kind, setKind] = useState<DocumentKind>(defaultKind);
  const [pages, setPages] = useState<NewPage[]>([]);
  const [dateText, setDateText] = useState(formatDateInput(todayKey()));
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  // Tedavi onamı: hangi plan işlemleri için
  const [candidates, setCandidates] = useState<ConsentCandidate[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);

  useEffect(() => {
    if (kind !== 'tedavi_onam' || candidates) return;
    let alive = true;
    fetchConsentCandidates(patientId)
      .then((list) => {
        if (!alive) return;
        setCandidates(list);
        // Onamı eksik tek işlem varsa hazır işaretli gelir
        const open = list.filter((c) => !c.covered);
        if (open.length === 1) setPicked([open[0].id]);
      })
      .catch(() => alive && setCandidates([]));
    return () => {
      alive = false;
    };
  }, [kind, candidates, patientId]);

  const togglePick = (id: string) =>
    setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const pick = async (from: 'kamera' | 'galeri') => {
    setError(null);
    if (from === 'kamera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return setError('Kamera izni verilmedi.');
    }
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 1,
      exif: false,
      allowsMultipleSelection: from === 'galeri',
      selectionLimit: 10,
    };
    const res =
      from === 'kamera'
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled) return;
    const ok = res.assets.filter(
      (a) => !a.mimeType || ['image/jpeg', 'image/png'].includes(a.mimeType),
    );
    if (ok.length < res.assets.length) setError('Yalnızca JPEG veya PNG fotoğraf yüklenebilir.');
    setPages((p) => [...p, ...ok.map((a) => ({ uri: a.uri, width: a.width }))].slice(0, 10));
  };

  const pickPdf = async () => {
    setError(null);
    const res = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      multiple: true,
      copyToCacheDirectory: true,
    });
    if (res.canceled) return;
    const ok = res.assets.filter(
      (a) =>
        (a.mimeType === 'application/pdf' || a.name.toLowerCase().endsWith('.pdf')) &&
        (a.size == null || a.size <= MAX_FILE_BYTES),
    );
    if (ok.length < res.assets.length) {
      setError('Yalnızca 10 MB’a kadar PDF dosyaları eklenebilir.');
    }
    setPages((p) =>
      [...p, ...ok.map((a) => ({ uri: a.uri, pdf: true, name: a.name }))].slice(0, 10),
    );
  };

  const save = async () => {
    const date = parseDateInput(dateText);
    if (!pages.length) return setError('En az bir sayfa ekleyin.');
    if (!date) return setError('İmza tarihini GG.AA.YYYY biçiminde girin.');
    if (date > todayKey()) return setError('İmza tarihi ileri bir gün olamaz.');
    const consentFor =
      kind === 'tedavi_onam' ? (candidates ?? []).filter((c) => picked.includes(c.id)) : [];
    if (kind === 'tedavi_onam' && candidates?.length && !consentFor.length)
      return setError('Onamın hangi işlem için olduğunu seçin.');
    setError(null);
    setProgress(`Yükleniyor 0/${pages.length}`);
    try {
      await documentsRepository.upload(
        clinic.id,
        patientId,
        {
          kind,
          signedOn: date,
          // Başlık boşsa seçilen işlemlerden (ör. "İmplant · 36")
          title: title.trim() || consentFor.map(treatmentLabel).join(', ').slice(0, 120),
          note,
          pages,
          treatmentIds: consentFor.map((c) => c.id),
        },
        (d, t) => setProgress(`Yükleniyor ${d}/${t}`),
      );
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Belge yüklenemedi.');
      setProgress(null);
    }
  };

  return (
    <BottomSheet title={`Belge yükle · ${patientName}`} onClose={onClose}>
      <View style={styles.form}>
        <View style={{ gap: Spacing.sm }}>
          <Text style={styles.label}>Belge türü</Text>
          <View style={styles.kinds}>
            {kinds.map((k) => {
              const on = k === kind;
              return (
                <Pressable
                  key={k}
                  onPress={() => setKind(k)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={[styles.kind, on && styles.kindOn]}>
                  <Ionicons
                    name={kindIcon[k]}
                    size={18}
                    color={on ? Colors.primaryDeep : Colors.textSecondary}
                  />
                  <Text style={[styles.kindText, on && styles.kindTextOn]}>
                    {documentKinds[k].label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.meta}>{documentKinds[kind].hint}</Text>
        </View>

        {kind === 'tedavi_onam' ? (
          <View style={{ gap: Spacing.sm }}>
            <Text style={styles.label}>Hangi işlem için?</Text>
            {candidates === null ? (
              <ActivityIndicator color={Colors.primary} style={{ alignSelf: 'flex-start' }} />
            ) : candidates.length === 0 ? (
              <Text style={styles.meta}>
                Uygulanan tedavi planında onam isteyen işlem yok. Belge yine de kaydedilir.
              </Text>
            ) : (
              <>
                <Text style={styles.meta}>
                  Tedavi planındaki onam isteyen işlemler. Tek formda birden fazla işlem varsa
                  hepsini işaretleyin.
                </Text>
                {candidates.map((c) => {
                  const on = picked.includes(c.id);
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => togglePick(c.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      style={[styles.pickItem, on && styles.pickItemOn]}>
                      <Ionicons
                        name={on ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={on ? Colors.primary : Colors.textMuted}
                      />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.pickTitle}>{treatmentLabel(c)}</Text>
                        <Text style={styles.meta}>
                          {c.covered
                            ? 'Onamı zaten var'
                            : c.nextStart
                              ? `Randevu ${formatDayShort(c.nextStart.slice(0, 10))} ${c.nextStart.slice(11, 16)}`
                              : 'Onam bekliyor'}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </>
            )}
          </View>
        ) : null}

        <View style={{ gap: Spacing.sm }}>
          <Text style={styles.label}>
            {pages.some((p) => p.pdf) ? 'Dosyalar' : 'Sayfalar'}{' '}
            {pages.length ? `· ${pages.length}` : ''}
          </Text>
          {pages.length ? (
            <View style={styles.pages}>
              {pages.map((p, i) => (
                <View key={`${p.uri}-${i}`} style={styles.page}>
                  {p.pdf ? (
                    <PdfTile style={styles.pageImg} name={p.name} />
                  ) : (
                    <Image source={{ uri: p.uri }} style={styles.pageImg} resizeMode="cover" />
                  )}
                  <Text style={styles.pageNo}>{i + 1}</Text>
                  <Pressable
                    onPress={() => setPages((list) => list.filter((_, j) => j !== i))}
                    accessibilityRole="button"
                    accessibilityLabel={`${i + 1}. sayfayı kaldır`}
                    hitSlop={6}
                    style={styles.pageDel}>
                    <Ionicons name="close" size={14} color="#FFFFFF" />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
          <View style={styles.pickRow}>
            <Button
              label="Fotoğraf çek"
              icon="camera-outline"
              variant="secondary"
              onPress={() => pick('kamera')}
            />
            <Button
              label="Galeriden seç"
              icon="images-outline"
              variant="secondary"
              onPress={() => pick('galeri')}
            />
            <Button label="PDF seç" icon="document-outline" variant="secondary" onPress={pickPdf} />
          </View>
          <Text style={styles.meta}>
            Formun tamamı, el yazısı, imza ve tarih okunur olmalı. Her sayfayı ayrı çekin; taranmış
            belgeyi PDF olarak da ekleyebilirsiniz (dosya başına en fazla 10 MB).
          </Text>
        </View>

        <TextField
          label="İmza tarihi"
          value={dateText}
          onChangeText={setDateText}
          placeholder="GG.AA.YYYY"
          keyboardType="numbers-and-punctuation"
        />
        {kind === 'tedavi_onam' || kind === 'diger' ? (
          <TextField
            label="Başlık (isteğe bağlı)"
            value={title}
            onChangeText={setTitle}
            placeholder={kind === 'tedavi_onam' ? 'Ör. İmplant onamı' : 'Ör. Sevk yazısı'}
            maxLength={120}
          />
        ) : null}
        <TextField
          label="Not (isteğe bağlı)"
          value={note}
          onChangeText={setNote}
          placeholder="Ör. Asıl form arşiv klasöründe"
          maxLength={500}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.actions}>
          <Button label="Vazgeç" variant="secondary" onPress={onClose} />
          <Button
            label={
              progress ??
              `Belgeyi kaydet${pages.length ? ` (${pages.length} ${pages.some((p) => p.pdf) ? 'dosya' : 'sayfa'})` : ''}`
            }
            icon="checkmark"
            onPress={save}
            disabled={!!progress || !pages.length}
          />
        </View>
      </View>
    </BottomSheet>
  );
}

/** "2 sayfa" ya da PDF varsa "2 dosya" */
function pageCount(d: PatientDocument) {
  if (d.files.some((f) => f.pdf)) return `${d.pages} dosya`;
  return `${d.pages} sayfa`;
}

function PdfTile({
  style,
  name,
  small,
}: {
  style: StyleProp<ViewStyle>;
  name?: string;
  small?: boolean;
}) {
  return (
    <View style={[style, styles.pdfTile]}>
      <Ionicons name="document-text-outline" size={small ? 20 : 26} color={Colors.danger} />
      <Text style={styles.pdfLabel}>PDF</Text>
      {name && !small ? (
        <Text style={styles.pdfName} numberOfLines={2}>
          {name}
        </Text>
      ) : null}
    </View>
  );
}

function Viewer({
  doc,
  patientName,
  onClose,
  onVoided,
}: {
  doc: PatientDocument;
  patientName: string;
  onClose: () => void;
  onVoided: () => void;
}) {
  const { roles } = useClinicSession();
  const isManager = roles.includes('sahip') || roles.includes('yonetici');
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const doVoid = async () => {
    setBusy(true);
    setError(null);
    try {
      await documentsRepository.void(doc.id, reason);
      onVoided();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'İşlem yapılamadı.');
      setBusy(false);
    }
  };

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} transparent>
      <View style={styles.viewerBg}>
        <View style={styles.viewer}>
          <View style={styles.viewerHead}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.viewerTitle} numberOfLines={1}>
                {documentKinds[doc.kind].label}
                {doc.title ? ` · ${doc.title}` : ''}
              </Text>
              <Text style={styles.meta}>
                {patientName} · İmza {longDate(doc.signedOn)} · {pageCount(doc)}
                {doc.uploadedByName ? ` · Yükleyen: ${doc.uploadedByName}` : ''}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Kapat"
              hitSlop={8}
              style={styles.close}>
              <Ionicons name="close" size={22} color={Colors.text} />
            </Pressable>
          </View>

          {doc.voidedAt ? (
            <View style={[styles.warn, { backgroundColor: Colors.dangerSoft }]}>
              <Ionicons name="close-circle-outline" size={16} color={Colors.danger} />
              <Text style={[styles.warnText, { color: Colors.danger }]}>
                Geçersiz sayıldı: {doc.voidReason}
              </Text>
            </View>
          ) : null}

          <ScrollView contentContainerStyle={styles.viewerBody}>
            {doc.locked ? (
              <View style={styles.lockedBox}>
                <Ionicons name="lock-closed-outline" size={28} color={Colors.textMuted} />
                <Text style={styles.empty}>
                  Bu belge sağlık bilgisi içerir; açma yetkiniz yok. Yüklendiği kayıt altında.
                </Text>
              </View>
            ) : (
              doc.files.map((f, i) => (
                <View key={f.url} style={{ gap: 4 }}>
                  <Text style={styles.meta}>
                    {f.pdf ? 'PDF' : 'Sayfa'} {i + 1}
                  </Text>
                  {f.pdf ? (
                    <View style={styles.pdfBox}>
                      <PdfTile style={styles.pdfIcon} />
                      <View style={{ flex: 1, gap: 6 }}>
                        <Text style={styles.empty}>Taranmış belge (PDF)</Text>
                        <Button
                          label="PDF'i aç"
                          icon="open-outline"
                          variant="secondary"
                          onPress={() => WebBrowser.openBrowserAsync(f.url)}
                        />
                      </View>
                    </View>
                  ) : (
                    <Image
                      source={{ uri: f.url }}
                      style={styles.full}
                      resizeMode="contain"
                      accessibilityLabel={`Sayfa ${i + 1}`}
                    />
                  )}
                </View>
              ))
            )}
            {doc.note ? <Text style={styles.meta}>Not: {doc.note}</Text> : null}
          </ScrollView>

          {isManager && !doc.voidedAt ? (
            <View style={styles.viewerFoot}>
              {voiding ? (
                <>
                  <TextField
                    label="Neden geçersiz sayılıyor?"
                    value={reason}
                    onChangeText={setReason}
                    placeholder="Ör. Yanlış hastaya yüklendi"
                    maxLength={300}
                  />
                  {error ? <Text style={styles.error}>{error}</Text> : null}
                  <View style={styles.actions}>
                    <Button label="Vazgeç" variant="secondary" onPress={() => setVoiding(false)} />
                    <Button
                      label={busy ? 'Kaydediliyor…' : 'Geçersiz say'}
                      variant="danger"
                      onPress={doVoid}
                      disabled={busy || reason.trim().length < 3}
                    />
                  </View>
                </>
              ) : (
                <Pressable onPress={() => setVoiding(true)} accessibilityRole="button" hitSlop={6}>
                  <Text style={[styles.headerBtnText, { color: Colors.danger }]}>
                    Belgeyi geçersiz say…
                  </Text>
                </Pressable>
              )}
              <Text style={styles.meta}>
                Belgeler silinemez; geçersiz sayılan belge kayıtta kalır.
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  headerBtns: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg },
  headerBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  headerBtnText: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.primary },
  warn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: Spacing.sm,
    borderRadius: Radius.sm,
    backgroundColor: Colors.warningSoft,
  },
  warnText: { flex: 1, fontSize: 13, color: Colors.warning, fontFamily: Fonts.bodyMedium },
  empty: { fontSize: 14, color: Colors.textSecondary, lineHeight: 20 },
  error: { fontSize: 13, color: Colors.danger },
  doc: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm },
  thumb: { width: 44, height: 56, borderRadius: 6, backgroundColor: '#EEF1F0' },
  thumbLocked: { alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  docTitle: { flexShrink: 1, fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  struck: { textDecorationLine: 'line-through', color: Colors.textMuted },
  meta: { fontSize: 12, color: Colors.textMuted, lineHeight: 17 },
  form: { gap: Spacing.lg, paddingBottom: Spacing.md },
  label: { fontSize: 14, fontFamily: Fonts.bodySemi, color: Colors.text },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  kind: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 44,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  kindOn: { borderColor: Colors.primary, backgroundColor: Colors.primarySoft },
  kindText: { fontSize: 14, fontFamily: Fonts.bodyMedium, color: Colors.text },
  kindTextOn: { color: Colors.primaryDeep, fontFamily: Fonts.bodySemi },
  pages: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  page: { width: 76, height: 98, borderRadius: 8, overflow: 'hidden', backgroundColor: '#EEF1F0' },
  pageImg: { width: '100%', height: '100%' },
  pdfTile: { alignItems: 'center', justifyContent: 'center', gap: 2, padding: 4 },
  pdfLabel: { fontSize: 10, fontFamily: Fonts.bodyBold, color: Colors.danger },
  pdfName: { fontSize: 9, color: Colors.textSecondary, textAlign: 'center' },
  pdfBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pdfIcon: { width: 56, height: 72, borderRadius: 6, backgroundColor: '#EEF1F0' },
  pageNo: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    paddingHorizontal: 6,
    borderRadius: 6,
    backgroundColor: 'rgba(11,23,34,0.7)',
    color: '#FFFFFF',
    fontSize: 11,
    fontFamily: Fonts.bodySemi,
  },
  pageDel: {
    position: 'absolute',
    right: 4,
    top: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(11,23,34,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 52,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: '#F3F5F4',
  },
  pickItemOn: { backgroundColor: Colors.primarySoft },
  pickTitle: { fontSize: 15, fontFamily: Fonts.bodySemi, color: Colors.text },
  pickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: Spacing.sm },
  viewerBg: {
    flex: 1,
    backgroundColor: 'rgba(11,23,34,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  viewer: {
    width: '100%',
    maxWidth: 760,
    maxHeight: '100%',
    borderRadius: 18,
    backgroundColor: Colors.surface,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  viewerHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  viewerTitle: { fontSize: 18, fontFamily: Fonts.headingSemi, color: Colors.text },
  close: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F2F4F3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerBody: { gap: Spacing.lg },
  full: { width: '100%', aspectRatio: 0.72, borderRadius: 8, backgroundColor: '#F2F4F3' },
  lockedBox: { alignItems: 'center', gap: Spacing.sm, padding: Spacing.xl },
  viewerFoot: {
    gap: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingTop: Spacing.md,
  },
});
