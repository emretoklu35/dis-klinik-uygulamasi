/**
 * Kasa: dönem tahsilatı (yönteme göre), gün sonu kapanışı ve fatura işareti.
 * e-Arşiv entegratörü bağlı değil; fatura numarası elle işaretlenir.
 */

import { useCallback } from 'react';

import { useClinicSession } from '@/features/session/session-context';
import { unwrap } from '@/lib/db-errors';
import { fetchAll } from '@/lib/fetch-all';
import { supabase } from '@/lib/supabase';
import { useFocusLoad } from '@/lib/use-focus-load';

export type PaymentMethod = 'nakit' | 'kredi_karti' | 'havale' | 'diger';

export const methodLabels: Record<PaymentMethod, string> = {
  nakit: 'Nakit',
  kredi_karti: 'Kredi kartı (POS)',
  havale: 'Havale / EFT',
  diger: 'Diğer',
};

export type CashPayment = {
  id: string;
  patientId: string;
  patientName: string;
  amount: number;
  method: PaymentMethod;
  paidOn: string;
  invoiceNo?: string;
};

export type CashClosing = {
  day: string;
  expectedCash: number;
  countedCash: number;
  note?: string;
  closedByName?: string;
  createdAt: string;
};

/** Kapatılıp sonra yeniden açılmış kasa (kim, ne zaman, neden) */
export type CashReopen = { at: string; byName?: string; reason: string };

/** Günün kasası: geçerli kapanış (varsa) ve son yeniden açılış (varsa) */
export type CashDay = { closing: CashClosing | null; lastReopen: CashReopen | null };

export const cashRepository = {
  async payments(clinicId: string, fromKey: string, toKey: string): Promise<CashPayment[]> {
    // Uzun dönemlerde (yıllık) 1.000 tahsilatı geçebilir: sayfalarla hepsi alınır
    const rows = unwrap(
      await fetchAll((a, b) =>
        supabase
          .from('patient_payments')
          .select(
            'id, patient_id, amount, method, paid_on, invoice_no, patients(first_name, last_name)',
          )
          .eq('clinic_id', clinicId)
          .is('cancelled_at', null)
          .gte('paid_on', fromKey)
          .lte('paid_on', toKey)
          .order('paid_on', { ascending: false })
          .order('id')
          .range(a, b),
      ),
      'Ödemeler yüklenemedi.',
    );
    return rows.map((r) => ({
      id: r.id,
      patientId: r.patient_id,
      patientName: r.patients ? `${r.patients.first_name} ${r.patients.last_name}` : '—',
      amount: r.amount,
      method: r.method,
      paidOn: r.paid_on,
      invoiceNo: r.invoice_no ?? undefined,
    }));
  },

  async closing(clinicId: string, day: string): Promise<CashDay> {
    const { data, error } = await supabase
      .from('cash_closings')
      .select(
        'day, expected_cash, counted_cash, note, closed_by_name, created_at, reopened_at, reopened_by_name, reopen_reason',
      )
      .eq('clinic_id', clinicId)
      .eq('day', day)
      .order('created_at', { ascending: false });
    if (error) throw error;
    const open = data.find((r) => !r.reopened_at);
    const reopened = data.find((r) => r.reopened_at);
    return {
      closing: open
        ? {
            day: open.day,
            expectedCash: open.expected_cash,
            countedCash: open.counted_cash,
            note: open.note ?? undefined,
            closedByName: open.closed_by_name ?? undefined,
            createdAt: open.created_at,
          }
        : null,
      lastReopen: reopened?.reopened_at
        ? {
            at: reopened.reopened_at,
            byName: reopened.reopened_by_name ?? undefined,
            reason: reopened.reopen_reason ?? '',
          }
        : null,
    };
  },

  async reopenDay(clinicId: string, day: string, reason: string) {
    const { error } = await supabase.rpc('reopen_cash_day', {
      p_clinic: clinicId,
      p_day: day,
      p_reason: reason,
    });
    if (error) throw new Error(error.message || 'Kasa yeniden açılamadı.');
  },

  async closeDay(clinicId: string, day: string, counted: number, note: string) {
    const { error } = await supabase.rpc('close_cash_day', {
      p_clinic: clinicId,
      p_day: day,
      p_counted: counted,
      p_note: (note || null) as string, // RPC null kabul eder
    });
    if (error) throw new Error(error.message || 'Kasa kapatılamadı.');
  },

  async markInvoiced(paymentId: string, invoiceNo: string) {
    const { error } = await supabase.rpc('mark_payment_invoiced', {
      p_payment: paymentId,
      p_invoice_no: invoiceNo,
    });
    if (error) throw new Error(error.message || 'Fatura işaretlenemedi.');
  },
};

export function useCashPayments(fromKey: string, toKey: string) {
  const { clinic } = useClinicSession();
  const load = useCallback(
    () => cashRepository.payments(clinic.id, fromKey, toKey),
    [clinic.id, fromKey, toKey],
  );
  return useFocusLoad<CashPayment[]>(load, [], 'Ödemeler yüklenemedi.');
}

export function useCashClosing(day: string) {
  const { clinic } = useClinicSession();
  const load = useCallback(() => cashRepository.closing(clinic.id, day), [clinic.id, day]);
  return useFocusLoad<CashDay>(
    load,
    { closing: null, lastReopen: null },
    'Kasa bilgisi yüklenemedi.',
  );
}
