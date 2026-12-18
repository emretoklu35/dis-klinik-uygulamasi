/**
 * Seansı kapat: randevu bitince yapılanlar, ücretler, kullanılan malzemeler, seans notu ve
 * sonraki adım tek ekranda girilir ve TEK İŞLEMDE kaydedilir (veritabanında close_visit).
 * Yalnızca hekim kapatabilir.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  Badge,
  Button,
  Card,
  CenteredMessage,
  Chip,
  Divider,
  Screen,
  TextField,
} from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { visitTypeLabels } from '@/features/appointments/clinic';
import { useAppointment } from '@/features/appointments/hooks';
import {
  NEXT_AFTER,
  NEXT_DURATIONS,
  nextVisitRepository,
  nextVisitSummary,
} from '@/features/appointments/next-visits';
import { costRepository } from '@/features/costs/costs';
import { closeVisit, isVisitClosed, usePatientNotes } from '@/features/notes/notes';
import { Odontogram } from '@/features/notes/odontogram';
import { parseTeeth } from '@/features/notes/teeth';
import { NOTE_TEMPLATES } from '@/features/notes/templates';
import { healthRepository, isMajorKind, useHealthSummary } from '@/features/patients/health';
import { usePatient, useTreatmentPlans } from '@/features/patients/hooks';
import { quoteTotal, toothCount, usePatientPricer } from '@/features/pricing/pricing';
import type { Treatment } from '@/features/patients/types';
import { fullName, normalizeForSearch, treatmentStatusLabels } from '@/features/patients/utils';
import {
  matchPrice,
  usePatientAccount,
  usePriceList,
  type PriceItem,
} from '@/features/payments/payments';
import { useClinicSession } from '@/features/session/session-context';
import { formatQty, useStockItems, type StockItem } from '@/features/stock/stock';
import { addDays, formatDayLong, todayKey, toClinicLocal } from '@/lib/dates';
import { formatTL } from '@/lib/money';

type Extra = {
  key: string;
  procedure: string;
  tooth: string;
  priceItemId?: string;
  /** Birim fiyat; diş başına TDB fiyatında girilen diş sayısıyla çarpılır (extraAmount) */
  unit?: number;
  perTooth?: boolean;
  institutionId?: string;
  tdbCode?: string;
};
const extraAmount = (e: Extra) =>
  e.unit === undefined ? undefined : e.unit * (e.perTooth ? toothCount(e.tooth) : 1);
type Usage = { itemId: string; quantity: number; lotNo?: string };

/** Son kullanma tarihi en yakın, süresi geçmemiş parti (önce o kullanılır) */
function firstLot(item: StockItem) {
  const today = todayKey();
  return item.lots.find((l) => l.quantity > 0 && (!l.expiryDate || l.expiryDate >= today))?.lotNo;
}

export default function CloseVisitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { can, clinic } = useClinicSession();
  const { data: appt, loading: apptLoading } = useAppointment(id);
  const { data: patient } = usePatient(appt?.patientId ?? undefined);
  const { data: plans } = useTreatmentPlans(appt?.patientId ?? undefined, can('tedavi.oku'));
  const { data: notes, loading: notesLoading } = usePatientNotes(appt?.patientId ?? undefined);
  const { data: prices } = usePriceList(can('odeme.yaz'));
  // Kurumlu hastada liste fiyatı kurum kuralına göre hesaplanır
  const pricer = usePatientPricer(patient?.institution.id, can('odeme.yaz'));
  const { data: account } = usePatientAccount(appt?.patientId ?? undefined);
  const { data: stock } = useStockItems(can('stok.kullanim'));
  const { data: health, reload: reloadHealth } = useHealthSummary(appt?.patientId ?? undefined);
  const [confirming, setConfirming] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [done, setDone] = useState<Set<string> | null>(null);
  const [chargeOff, setChargeOff] = useState<Set<string>>(new Set());
  const [extras, setExtras] = useState<Extra[]>([]);
  const [freeText, setFreeText] = useState('');
  const [usage, setUsage] = useState<Usage[]>([]);
  // Malzeme → tedavi (maliyet için); seçilmezse işaretlenen ilk tedavi
  const [materialFor, setMaterialFor] = useState<Record<string, string>>({});
  const [stockQuery, setStockQuery] = useState('');
  const [body, setBody] = useState('');
  const [manualTeeth, setManualTeeth] = useState<number[]>([]);
  const [showTeeth, setShowTeeth] = useState(false);
  const [important, setImportant] = useState(false);
  const [followTitle, setFollowTitle] = useState('');
  const [followDays, setFollowDays] = useState<number | null>(null);
  const [followDuration, setFollowDuration] = useState(30);
  const [followNote, setFollowNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    next?: { summary: string; day: string; id?: string };
  } | null>(null);

  if (!can('seans.kapat')) {
    return (
      <Screen inStack>
        <Card>
          <CenteredMessage icon="lock-closed-outline" title="Seansı yalnızca hekim kapatabilir." />
        </Card>
      </Screen>
    );
  }
  if (appt && !appt.patientId) {
    return (
      <Screen inStack>
        <Card>
          <CenteredMessage
            icon="person-add-outline"
            title="Bu randevuya henüz hasta bağlanmamış."
            text="Seansı kapatmadan önce randevu ayrıntısından “Hasta bağla” ile hastayı seçin."
          />
        </Card>
      </Screen>
    );
  }
  if ((apptLoading && !appt) || !patient || (notesLoading && notes.length === 0 && !appt)) {
    return (
      <Screen inStack>
        {!apptLoading && !appt ? (
          <Card>
            <CenteredMessage icon="calendar-outline" title="Randevu bulunamadı." />
          </Card>
        ) : (
          <ActivityIndicator color={Colors.primary} style={{ paddingVertical: Spacing.xxl }} />
        )}
      </Screen>
    );
  }
  if (!appt) return null;

  // Yalnızca uygulanan plandaki açık işlemler (alternatif planlar seansta görünmez)
  const activePlan = plans.find((p) => p.isActive);
  const activePlanId = activePlan?.id;
  const open: Treatment[] = (patient.treatments ?? []).filter(
    (t) => t.status !== 'tamamlandi' && (!activePlanId || t.planId === activePlanId),
  );
  /**
   * İşlemin ücreti: planda ücret varsa o (tamamlanınca zaten borca eklenir, kapatılamaz);
   * yoksa fiyat listesinde adına uyan kalem.
   */
  const priceFor = (t: Treatment) =>
    t.amount != null
      ? {
          id: undefined,
          name: t.procedure,
          amount: t.amount,
          institutionId: undefined as string | undefined,
          fromPlan: true,
        }
      : (() => {
          const m = matchPrice(t.procedure, prices);
          const q = m ? pricer.quote(m) : null;
          return m && q
            ? {
                id: m.id as string | undefined,
                name: m.name,
                amount: quoteTotal(q, pricer.tariff, t.tooth).total,
                institutionId: q.institutionId,
                fromPlan: false,
              }
            : undefined;
        })();
  // Varsayılan: randevudaki işlemle aynı adlı açık tedavi işaretli gelir
  const plannedProc = normalizeForSearch(appt.clinical?.procedure ?? '');
  const selected =
    done ??
    new Set(
      open
        .filter((t) => plannedProc && normalizeForSearch(t.procedure).startsWith(plannedProc))
        .map((t) => t.id),
    );
  const toggleDone = (tid: string) => {
    const next = new Set(selected);
    if (next.has(tid)) next.delete(tid);
    else next.add(tid);
    setDone(next);
  };

  const alreadyCharged = (name: string, tooth?: string) =>
    (account?.charges ?? []).some(
      (c) =>
        !c.cancelled &&
        normalizeForSearch(c.description) === normalizeForSearch(name) &&
        (c.tooth ?? '') === (tooth ?? ''),
    );

  const doneList = open.filter((t) => selected.has(t.id));
  // Büyük işlem (implant, çekim, cerrahi…): hekim sağlık bilgisinin bugün teyit edildiğini görür
  const isMajor =
    clinic.anamnez.majorCheck &&
    (doneList.some((t) => isMajorKind(t.kind, clinic)) ||
      extras.some((e) => /implant|çekim|cekim|cerrahi/i.test(e.procedure)));
  const checkedToday = !!health?.checkedToday;
  const blocked = isMajor && clinic.anamnez.block && !!health && !checkedToday;
  const charges = can('odeme.yaz')
    ? doneList
        .map((t) => ({ t, price: priceFor(t) }))
        .filter(
          (x) =>
            x.price &&
            (x.price.fromPlan || !chargeOff.has(x.t.id)) &&
            !alreadyCharged(x.price.name, x.t.tooth),
        )
    : [];

  const autoTeeth = [
    ...doneList.flatMap((t) => parseTeeth(t.tooth)),
    ...extras.flatMap((e) => parseTeeth(e.tooth)),
  ];
  const teeth = [...new Set([...autoTeeth, ...manualTeeth])].sort((a, b) => a - b);
  const remaining = open.filter((t) => !selected.has(t.id));
  const total =
    charges.reduce((s, c) => s + c.price!.amount, 0) +
    extras.reduce((s, e) => s + (extraAmount(e) ?? 0), 0);
  const closed = isVisitClosed(notes, appt.id);

  const stockMatches = stockQuery.trim()
    ? stock.filter(
        (i) =>
          i.active &&
          i.quantity > 0 &&
          !usage.some((u) => u.itemId === i.id) &&
          normalizeForSearch(i.name).includes(normalizeForSearch(stockQuery)),
      )
    : [];
  const addUsage = (item: StockItem) => {
    setUsage((u) => [
      ...u,
      { itemId: item.id, quantity: 1, lotNo: item.trackLots ? firstLot(item) : undefined },
    ]);
    setStockQuery('');
  };
  const setQty = (itemId: string, delta: number) =>
    setUsage((u) =>
      u.map((x) => (x.itemId === itemId ? { ...x, quantity: Math.max(1, x.quantity + delta) } : x)),
    );

  const addExtra = (price?: PriceItem) => {
    const procedure = price ? price.name : freeText.trim();
    if (!procedure) return;
    setExtras((x) => [
      ...x,
      {
        key: `${Date.now()}-${x.length}`,
        procedure,
        tooth: '',
        priceItemId: price?.id,
        ...(() => {
          const q = price ? pricer.quote(price) : null;
          if (!price) return {};
          if (!q) return { unit: price.amount };
          return {
            unit: q.amount,
            perTooth: quoteTotal(q, pricer.tariff).perTooth,
            institutionId: q.institutionId,
            tdbCode: q.tdbCode,
          };
        })(),
      },
    ]);
    if (!price) setFreeText('');
  };

  const confirmHealth = async () => {
    setConfirming(true);
    setHealthError(null);
    try {
      await healthRepository.record({
        patientId: patient.id,
        appointmentId: appt.id,
        changed: false,
        source: 'hekim',
      });
      reloadHealth();
    } catch (e) {
      setHealthError(e instanceof Error ? e.message : 'Sağlık teyidi kaydedilemedi.');
    } finally {
      setConfirming(false);
    }
  };

  const submit = async () => {
    if (blocked) return setError('Ayarlara göre sağlık teyidi yapılmadan kapatılamaz.');
    const missingLot = usage.find((u) => {
      const item = stock.find((i) => i.id === u.itemId);
      return item?.trackLots && !u.lotNo;
    });
    if (missingLot) return setError('Parti takipli malzemede hangi partinin kullanıldığını seçin.');
    if (doneList.length === 0 && extras.length === 0 && !body.trim())
      return setError('Yapılan bir işlem işaretleyin ya da seans notu yazın.');
    const wantsNext = !!followTitle.trim();
    if (wantsNext && followDays === null) return setError('Sonraki seans için “ne zaman” seçin.');
    setSaving(true);
    setError(null);
    try {
      await closeVisit(appt.id, {
        doneTreatmentIds: doneList.map((t) => t.id),
        newTreatments: extras.map((e) => ({
          procedure: e.procedure,
          tooth: e.tooth.trim() || undefined,
          priceItemId: e.priceItemId,
          amount: can('odeme.yaz') ? extraAmount(e) : undefined,
          institutionId: e.institutionId,
          tdbCode: e.tdbCode,
        })),
        charges: charges.map((c) => ({
          treatmentId: c.t.id,
          priceItemId: c.price!.id,
          description: c.price!.name,
          tooth: c.t.tooth,
          amount: c.price!.amount,
          institutionId: c.price!.institutionId,
        })),
        stock: usage,
        note: { body, teeth, important },
      });
      // Sonraki seans (resepsiyon çıkışta randevu verir). Kaydedilemezse seans yine kapanmıştır.
      let nextId: string | undefined;
      if (wantsNext && followDays !== null) {
        await nextVisitRepository
          .set(appt.id, {
            procedure: followTitle.trim(),
            afterDays: followDays,
            durationMin: followDuration,
            note: followNote,
          })
          .then((id) => (nextId = id))
          .catch(() => undefined);
      }
      // Kullanılan malzemeyi tedaviye bağla (tedavi kârlılığında malzeme maliyeti olarak görünür).
      // Bağlanamazsa seans yine kapanmış sayılır; yalnızca maliyet eksik kalır.
      if (doneList.length > 0 && usage.length > 0) {
        await costRepository
          .linkVisitMaterials(
            appt.id,
            usage.map((u) => ({
              itemId: u.itemId,
              treatmentId:
                materialFor[u.itemId] && doneList.some((t) => t.id === materialFor[u.itemId])
                  ? materialFor[u.itemId]
                  : doneList[0].id,
            })),
          )
          .catch(() => undefined);
      }
      setResult({
        next:
          wantsNext && followDays !== null
            ? {
                summary: nextVisitSummary({
                  procedure: followTitle.trim(),
                  afterDays: followDays,
                  durationMin: followDuration,
                }),
                day: addDays(todayKey(), followDays),
                id: nextId,
              }
            : undefined,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Seans kapatılamadı.');
    } finally {
      setSaving(false);
    }
  };

  const backToPatient = () =>
    router.replace({ pathname: '/hastalar/[id]', params: { id: patient.id, sekme: 'notlar' } });

  // ------------------------------ Başarılı ------------------------------
  if (result) {
    return (
      <Screen inStack>
        <Stack.Screen options={{ title: 'Seans kapatıldı' }} />
        <Card>
          <CenteredMessage
            icon="checkmark-circle-outline"
            title="Seans kapatıldı"
            text="Tedaviler, ücretler, kullanılan malzemeler ve seans notu kaydedildi.">
            {result.next ? (
              <View style={styles.nextBox}>
                <Text style={styles.nextTitle}>
                  {result.next.id
                    ? 'Sonraki seans resepsiyona iletildi'
                    : 'Sonraki seans kaydedilemedi'}
                </Text>
                <Text style={styles.muted}>
                  {result.next.summary} · {formatDayLong(result.next.day)} civarı
                </Text>
                {result.next.id ? (
                  <Text style={styles.muted}>
                    Hasta çıkışta resepsiyona uğradığında bu bilgiyle randevusu verilir.
                  </Text>
                ) : null}
              </View>
            ) : null}
            <View style={styles.actions}>
              {result.next?.id && can('randevu.yaz') ? (
                <Button
                  label="Randevuyu şimdi ver"
                  icon="calendar-outline"
                  variant="secondary"
                  onPress={() =>
                    router.push(
                      {
                        pathname: '/takvim/yeni',
                        params: { patientId: patient.id, sonraki: result.next!.id! },
                      },
                      { withAnchor: true },
                    )
                  }
                />
              ) : null}
              <Button label="Hasta kartına dön" icon="person-outline" onPress={backToPatient} />
            </View>
          </CenteredMessage>
        </Card>
      </Screen>
    );
  }

  if (closed) {
    return (
      <Screen inStack>
        <Card>
          <CenteredMessage icon="checkmark-done-outline" title="Bu seans zaten kapatılmış.">
            <Button label="Hasta kartına dön" variant="secondary" onPress={backToPatient} />
          </CenteredMessage>
        </Card>
      </Screen>
    );
  }

  const klinikTemplates = NOTE_TEMPLATES.filter((t) => t.kind === 'klinik' && !t.structured);

  return (
    <Screen inStack>
      <Stack.Screen options={{ title: 'Seansı Kapat' }} />

      <Card>
        <Text style={styles.patient}>{fullName(patient)}</Text>
        <Text style={styles.sub}>
          {formatDayLong(appt.start.slice(0, 10))} {appt.start.slice(11, 16)} ·{' '}
          {visitTypeLabels[appt.visitType]} · {appt.doctorName} · {appt.chairName}
        </Text>
        {appt.clinical?.procedure ? (
          <Text style={styles.sub}>Planlanan işlem: {appt.clinical.procedure}</Text>
        ) : null}
      </Card>

      {/* 1. Yapılanlar */}
      <Card title="1. Yapılanlar">
        {open.length === 0 ? (
          <Text style={styles.muted}>Planlanan ya da devam eden tedavi yok.</Text>
        ) : (
          open.map((t, i) => {
            const on = selected.has(t.id);
            const price = priceFor(t);
            const charged = price ? alreadyCharged(price.name, t.tooth) : false;
            return (
              <View key={t.id} style={{ gap: 6 }}>
                {i > 0 ? <Divider /> : null}
                <Pressable
                  onPress={() => toggleDone(t.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  style={styles.checkRow}>
                  <Ionicons
                    name={on ? 'checkbox' : 'square-outline'}
                    size={24}
                    color={on ? Colors.primary : Colors.textMuted}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>
                      {t.procedure}
                      {t.tooth ? <Text style={styles.tooth}> · {t.tooth}</Text> : null}
                    </Text>
                    <Text style={styles.muted}>{treatmentStatusLabels[t.status]}</Text>
                  </View>
                </Pressable>
                {on && can('odeme.yaz') ? (
                  price ? (
                    charged ? (
                      <Text style={styles.chargeNote}>
                        Ücreti daha önce hesaba eklenmiş ({price.name}).
                      </Text>
                    ) : price.fromPlan ? (
                      <Text style={styles.chargeNote}>
                        Plandaki ücret hesaba eklenecek · {formatTL(price.amount)}
                      </Text>
                    ) : (
                      <View style={styles.chargeRow}>
                        <Text style={styles.chargeText}>
                          Ücreti hesaba ekle · {formatTL(price.amount)}
                        </Text>
                        <Switch
                          value={!chargeOff.has(t.id)}
                          onValueChange={(v) =>
                            setChargeOff((s) => {
                              const n = new Set(s);
                              if (v) n.delete(t.id);
                              else n.add(t.id);
                              return n;
                            })
                          }
                          trackColor={{ true: Colors.primary, false: Colors.border }}
                          thumbColor="#FFFFFF"
                          accessibilityLabel={`${t.procedure} ücretini hesaba ekle`}
                        />
                      </View>
                    )
                  ) : (
                    <Text style={styles.chargeNote}>
                      Fiyat listesinde karşılığı yok; ücreti Ödemeler’den ekleyin.
                    </Text>
                  )
                ) : null}
              </View>
            );
          })
        )}

        <Divider />
        <Text style={styles.label}>Bugün yapılan başka işlem</Text>
        {extras.map((e) => (
          <View key={e.key} style={styles.extraRow}>
            <Text style={[styles.itemTitle, { flex: 1 }]}>
              {e.procedure}
              {e.unit !== undefined && can('odeme.yaz') ? (
                <Text style={styles.muted}> · {formatTL(extraAmount(e)!)}</Text>
              ) : null}
            </Text>
            <TextInput
              value={e.tooth}
              onChangeText={(v) =>
                setExtras((x) => x.map((y) => (y.key === e.key ? { ...y, tooth: v } : y)))
              }
              placeholder="Diş"
              placeholderTextColor={Colors.textMuted}
              keyboardType="numbers-and-punctuation"
              accessibilityLabel={`${e.procedure} diş numarası`}
              style={styles.toothInput}
            />
            <Pressable
              onPress={() => setExtras((x) => x.filter((y) => y.key !== e.key))}
              accessibilityRole="button"
              accessibilityLabel={`${e.procedure} işlemini kaldır`}
              hitSlop={8}>
              <Ionicons name="close-circle-outline" size={22} color={Colors.textMuted} />
            </Pressable>
          </View>
        ))}
        {can('odeme.yaz') && prices.length > 0 ? (
          <View style={styles.chips}>
            {prices
              .filter((p) => p.active)
              .map((p) => (
                <Chip key={p.id} label={p.name} onPress={() => addExtra(p)} />
              ))}
          </View>
        ) : null}
        <View style={styles.inline}>
          <TextInput
            value={freeText}
            onChangeText={setFreeText}
            placeholder="Listede olmayan işlem (ücretsiz)"
            placeholderTextColor={Colors.textMuted}
            accessibilityLabel="Listede olmayan işlem"
            style={styles.inlineInput}
            onSubmitEditing={() => addExtra()}
          />
          <Button label="Ekle" icon="add" variant="secondary" onPress={() => addExtra()} />
        </View>
        {extras.length > 0 && activePlan?.lockedAt ? (
          <View style={styles.lockNote}>
            <Ionicons name="lock-closed-outline" size={16} color={Colors.warning} />
            <Text style={[styles.sub, { flex: 1 }]}>
              &quot;{activePlan.title}&quot; hastaya imzalatıldı, değişmez. Bu işlemler hastanın
              &quot;Ek işlemler&quot; planına yazılır; ücretli olanlar için hastadan ayrıca onay
              alın.
            </Text>
          </View>
        ) : null}
      </Card>

      {/* 2. Kullanılan malzemeler */}
      {can('stok.kullanim') ? (
        <Card title="2. Kullanılan malzemeler">
          {usage.length === 0 ? (
            <Text style={styles.muted}>
              Seçtiğiniz malzemeler stoktan bu hastayla birlikte düşülür (implant partisi
              izlenebilir).
            </Text>
          ) : null}
          {usage.map((u) => {
            const item = stock.find((i) => i.id === u.itemId);
            if (!item) return null;
            return (
              <View key={u.itemId} style={styles.usage}>
                <View style={styles.usageHead}>
                  <Text style={[styles.itemTitle, { flex: 1 }]}>{item.name}</Text>
                  <View style={styles.stepper}>
                    <Pressable
                      onPress={() => setQty(u.itemId, -1)}
                      accessibilityRole="button"
                      accessibilityLabel="Azalt"
                      style={styles.stepBtn}>
                      <Ionicons name="remove" size={18} color={Colors.primary} />
                    </Pressable>
                    <Text style={styles.qty}>{formatQty(u.quantity, item.unit)}</Text>
                    <Pressable
                      onPress={() => setQty(u.itemId, 1)}
                      accessibilityRole="button"
                      accessibilityLabel="Artır"
                      style={styles.stepBtn}>
                      <Ionicons name="add" size={18} color={Colors.primary} />
                    </Pressable>
                  </View>
                  <Pressable
                    onPress={() => setUsage((x) => x.filter((y) => y.itemId !== u.itemId))}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.name} malzemesini kaldır`}
                    hitSlop={8}>
                    <Ionicons name="close-circle-outline" size={22} color={Colors.textMuted} />
                  </Pressable>
                </View>
                {item.trackLots ? (
                  <View style={styles.chips}>
                    {item.lots
                      .filter((l) => l.quantity > 0)
                      .map((l) => (
                        <Chip
                          key={l.lotNo}
                          label={`Parti ${l.lotNo} · ${l.quantity} ${item.unit}`}
                          selected={u.lotNo === l.lotNo}
                          onPress={() =>
                            setUsage((x) =>
                              x.map((y) => (y.itemId === u.itemId ? { ...y, lotNo: l.lotNo } : y)),
                            )
                          }
                        />
                      ))}
                  </View>
                ) : null}
                {doneList.length > 1 ? (
                  <View style={styles.chips}>
                    <Text style={styles.muted}>Hangi tedavi için?</Text>
                    {doneList.map((t) => (
                      <Chip
                        key={t.id}
                        label={`${t.tooth ? `${t.tooth} · ` : ''}${t.procedure}`}
                        selected={(materialFor[u.itemId] ?? doneList[0].id) === t.id}
                        onPress={() => setMaterialFor((m) => ({ ...m, [u.itemId]: t.id }))}
                      />
                    ))}
                  </View>
                ) : doneList.length === 1 ? (
                  <Text style={styles.muted}>
                    → {doneList[0].tooth ? `${doneList[0].tooth} · ` : ''}
                    {doneList[0].procedure} (maliyete eklenir)
                  </Text>
                ) : null}
              </View>
            );
          })}
          <View style={styles.search}>
            <Ionicons name="search" size={18} color={Colors.textMuted} />
            <TextInput
              value={stockQuery}
              onChangeText={setStockQuery}
              placeholder="Malzeme ara (ör. eldiven, anestezik)"
              placeholderTextColor={Colors.textMuted}
              accessibilityLabel="Malzeme ara"
              style={styles.searchInput}
            />
          </View>
          {stockMatches.slice(0, 6).map((i) => (
            <Pressable
              key={i.id}
              onPress={() => addUsage(i)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.match, pressed && { opacity: 0.6 }]}>
              <Ionicons name="add-circle-outline" size={20} color={Colors.primary} />
              <Text style={[styles.itemTitle, { flex: 1 }]}>{i.name}</Text>
              <Text style={styles.muted}>{formatQty(i.quantity, i.unit)}</Text>
            </Pressable>
          ))}
        </Card>
      ) : null}

      {/* 3. Seans notu */}
      <Card title="3. Seans notu">
        <View style={styles.chips}>
          {klinikTemplates.map((t) => (
            <Chip
              key={t.key}
              label={t.label}
              onPress={() => setBody((b) => (b.trim() ? `${b.trimEnd()}\n${t.body}` : t.body))}
            />
          ))}
        </View>
        <TextInput
          value={body}
          onChangeText={setBody}
          multiline
          textAlignVertical="top"
          placeholder="Ne yapıldı, neye bakıldı? (ör. Kanallar dolduruldu, hassasiyet yok.)"
          placeholderTextColor={Colors.textMuted}
          accessibilityLabel="Seans notu"
          style={styles.textarea}
        />
        <Pressable
          onPress={() => setShowTeeth((v) => !v)}
          accessibilityRole="button"
          style={styles.rowBetween}>
          <Text style={styles.label}>Dişler{teeth.length ? `: ${teeth.join(', ')}` : ''}</Text>
          <Ionicons
            name={showTeeth ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={Colors.textSecondary}
          />
        </Pressable>
        {showTeeth ? (
          <Odontogram
            selected={teeth}
            compact
            showLegend={false}
            onPress={(n) =>
              setManualTeeth((t) => (t.includes(n) ? t.filter((x) => x !== n) : [...t, n]))
            }
          />
        ) : null}
        <View style={styles.rowBetween}>
          <Text style={styles.label}>Önemli not</Text>
          <Switch
            value={important}
            onValueChange={setImportant}
            trackColor={{ true: Colors.danger, false: Colors.border }}
            thumbColor="#FFFFFF"
            accessibilityLabel="Önemli not"
          />
        </View>
      </Card>

      {/* 4. Sonraki seans */}
      <Card title="4. Sonraki seans">
        <Text style={styles.muted}>
          Resepsiyon çıkışta bu bilgiyle randevu verir. Gerek yoksa boş bırakın.
        </Text>
        {remaining.length > 0 ? (
          <View style={styles.chips}>
            {remaining.map((t) => {
              const label = `${t.tooth ? `${t.tooth} ` : ''}${t.procedure}`;
              return (
                <Chip
                  key={t.id}
                  label={label}
                  selected={followTitle === label}
                  onPress={() => setFollowTitle(label)}
                />
              );
            })}
          </View>
        ) : null}
        <TextField
          label="İşlem"
          value={followTitle}
          onChangeText={setFollowTitle}
          placeholder="Ör. 36 kanal tedavisi 2. seans"
        />
        <Text style={styles.label}>Ne zaman?</Text>
        <View style={styles.chips}>
          {NEXT_AFTER.map((f) => (
            <Chip
              key={f.days}
              label={f.label}
              selected={followDays === f.days}
              onPress={() => setFollowDays((d) => (d === f.days ? null : f.days))}
            />
          ))}
        </View>
        {followDays ? (
          <Text style={styles.muted}>
            Hedef gün: {formatDayLong(addDays(todayKey(), followDays))} civarı
          </Text>
        ) : null}
        <Text style={styles.label}>Süre</Text>
        <View style={styles.chips}>
          {NEXT_DURATIONS.map((m) => (
            <Chip
              key={m}
              label={`${m} dk`}
              selected={followDuration === m}
              onPress={() => setFollowDuration(m)}
            />
          ))}
        </View>
        <TextField
          label="Resepsiyona not (isteğe bağlı)"
          value={followNote}
          onChangeText={setFollowNote}
          placeholder="Ör. Sabah saatlerini tercih ediyor"
          maxLength={300}
        />
      </Card>

      {/* Büyük işlem öncesi sağlık teyidi (Ayarlar → Anamnez Kuralları) */}
      {isMajor && health ? (
        <Card title="İşlem öncesi kontrol">
          {checkedToday && health.lastCheck ? (
            <View style={[styles.healthBox, styles.healthOk]}>
              <Ionicons name="shield-checkmark-outline" size={18} color={Colors.success} />
              <Text style={[styles.healthText, { color: Colors.success }]}>
                {`✓ Sağlık bilgisi bugün teyit edildi · ${toClinicLocal(health.lastCheck.at).slice(11, 16)} · ${health.lastCheck.byName ?? '—'}${health.lastCheck.changed ? ' · değişiklik bildirildi' : ''}`}
              </Text>
            </View>
          ) : (
            <View style={[styles.healthBox, styles.healthWarn]}>
              <View style={styles.inline}>
                <Ionicons name="alert-circle-outline" size={18} color={Colors.warning} />
                <Text style={[styles.healthText, { color: Colors.warning }]}>
                  Sağlık bilgisi bugün sorulmadı. Hastaya kan sulandırıcı, yeni ilaç ve yeni
                  hastalık olup olmadığını sorun.
                </Text>
              </View>
              <View style={styles.actions}>
                <Button
                  label="Değişiklik var"
                  variant="secondary"
                  icon="create-outline"
                  onPress={() =>
                    router.push({
                      pathname: '/hastalar/[id]',
                      params: { id: patient.id, saglik: 'duzenle' },
                    })
                  }
                  disabled={confirming}
                />
                <Button
                  label={confirming ? 'Kaydediliyor…' : 'Hastaya sordum · değişiklik yok'}
                  icon="checkmark"
                  onPress={confirmHealth}
                  disabled={confirming}
                />
              </View>
              {healthError ? <Text style={styles.error}>{healthError}</Text> : null}
            </View>
          )}
          <View style={[styles.healthBox, styles.healthInfo]}>
            <Text style={[styles.label, health.allergies.length > 0 && { color: Colors.danger }]}>
              {health.allergies.length ? `Alerji: ${health.allergies.join(', ')}` : 'Alerji yok'}
            </Text>
            <Text style={styles.healthInfoText}>
              {health.conditions.length
                ? `Hastalık / ilaç: ${health.conditions.join(', ')}`
                : 'Kayıtlı hastalık / ilaç yok (kan sulandırıcı, bifosfonat, diyabet yok)'}
            </Text>
          </View>
        </Card>
      ) : null}

      {/* Özet ve kaydet */}
      <Card title="Özet">
        <Text style={styles.summary}>
          {doneList.length + extras.length} işlem
          {charges.length + extras.filter((e) => e.unit !== undefined).length > 0 &&
          can('odeme.yaz')
            ? ` · hesaba ${formatTL(total)}`
            : ''}
          {usage.length ? ` · ${usage.length} malzeme` : ''}
          {followTitle.trim() ? ' · sonraki seans' : ''}
        </Text>
        <Text style={styles.muted}>
          Kaydedince randevu “tamamlandı” olur. Bir adım kaydedilemezse hiçbiri kaydedilmez.
        </Text>
        {isMajor && health && !checkedToday ? (
          <Text style={[styles.muted, blocked && { color: Colors.warning }]}>
            {blocked
              ? 'Ayarlara göre sağlık teyidi yapılmadan kapatılamaz.'
              : 'Teyit yapılmadı; yine de kapatabilirsiniz.'}
          </Text>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.actions}>
          <Button
            label="Vazgeç"
            variant="secondary"
            onPress={() => router.back()}
            disabled={saving}
          />
          <Button
            label={saving ? 'Kaydediliyor…' : 'Seansı kapat'}
            icon="checkmark-done-outline"
            onPress={submit}
            disabled={saving || blocked}
          />
        </View>
        {appt.status === 'tamamlandi' ? (
          <Badge label="Randevu zaten tamamlandı olarak işaretli" tone="muted" />
        ) : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  nextBox: {
    gap: 4,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.primarySoft,
    alignSelf: 'stretch',
  },
  nextTitle: { fontSize: 15, fontWeight: '600', color: Colors.primaryDeep },
  patient: { fontSize: 20, fontWeight: '700', color: Colors.text },
  sub: { fontSize: 13, color: Colors.textSecondary },
  muted: { fontSize: 13, color: Colors.textMuted },
  label: { fontSize: 14, fontWeight: '600', color: Colors.text },
  itemTitle: { fontSize: 15, fontWeight: '600', color: Colors.text },
  tooth: { color: Colors.primary },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 44 },
  chargeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginLeft: 36,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radius.md,
    backgroundColor: Colors.primarySoft,
  },
  chargeText: { fontSize: 13, fontWeight: '600', color: Colors.primary },
  chargeNote: { fontSize: 12, color: Colors.textMuted, marginLeft: 36 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  extraRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  lockNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.warningSoft,
  },
  toothInput: {
    width: 72,
    minHeight: 40,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    fontSize: 14,
    color: Colors.text,
    textAlign: 'center',
  },
  inline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  inlineInput: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    fontSize: 14,
    color: Colors.text,
  },
  usage: {
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  usageHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primarySoft,
  },
  qty: { minWidth: 72, textAlign: 'center', fontSize: 14, fontWeight: '600', color: Colors.text },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
  },
  searchInput: { flex: 1, minHeight: 44, fontSize: 15, color: Colors.text },
  match: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 44,
    paddingHorizontal: Spacing.sm,
  },
  textarea: {
    minHeight: 120,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    fontSize: 15,
    lineHeight: 21,
    color: Colors.text,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  summary: { fontSize: 16, fontWeight: '700', color: Colors.text },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, flexWrap: 'wrap' },
  error: { fontSize: 13, color: Colors.danger },
  healthBox: { gap: Spacing.sm, padding: Spacing.md, borderRadius: Radius.md },
  healthOk: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.successSoft },
  healthWarn: { backgroundColor: Colors.warningSoft },
  healthInfo: { gap: 4, backgroundColor: Colors.background },
  healthText: { flex: 1, fontSize: 14, fontWeight: '600' },
  healthInfoText: { fontSize: 13, color: Colors.text },
});
