// Server-only: emails the customer when their order reaches a notable status.
// Never throws — email problems must not block order processing.
import { sendTemplateEmail } from './send-email'

type Copy = { headline: string; message: string; step: number; cta?: 'checkout' | 'none' }

const COPY: Record<'topup' | 'cashout', Record<string, Copy>> = {
  topup: {
    pending: { headline: 'We received your order', message: 'Finish checkout to connect your bank and authorize the payment.', step: 1, cta: 'checkout' },
    verifying: { headline: 'Your order is under review', message: 'Your bank is connected. A quick review is in progress — we’ll email you when it clears.', step: 2 },
    debit_submitted: { headline: 'Payment authorized', message: 'Your ACH debit has been submitted. It usually clears within 1–3 business days, then we send your crypto.', step: 3 },
    completed: { headline: 'Your crypto has been delivered', message: 'Your purchase is complete and the coins are in your wallet.', step: 4 },
    failed: { headline: 'We couldn’t complete your order', message: 'Something stopped this order. No crypto was sent. Reply to this email and we’ll help.', step: 1 },
    returned: { headline: 'Your bank returned the payment', message: 'The ACH debit was returned by your bank, so this order was not completed. Reply to this email and we’ll help.', step: 2 },
  },
  cashout: {
    pending: { headline: 'We received your cash-out', message: 'Open checkout to choose the bank account we’ll pay.', step: 1, cta: 'checkout' },
    awaiting_deposit: { headline: 'Payout bank confirmed', message: 'Your bank is set. Your wallet sends the coins to us — we’ll email you as soon as they arrive.', step: 2 },
    confirming: { headline: 'We see your coins', message: 'Your transfer is on-chain and waiting for confirmations.', step: 2 },
    review: { headline: 'Your cash-out is in a quick review', message: 'Your coins are confirmed. Because of the amount, a teammate is giving it a final look — we’ll email you as soon as your payout is on its way.', step: 3 },
    paying: { headline: 'Coins confirmed — payout coming', message: 'Your coins are confirmed. We’re sending your ACH credit now; it usually lands in 1–3 business days.', step: 3 },
    paid: { headline: 'Your payout has been sent', message: 'We sent your ACH credit. It usually lands in 1–3 business days.', step: 4 },
    completed: { headline: 'Your payout has been sent', message: 'We sent your ACH credit. It usually lands in 1–3 business days.', step: 4 },
    failed: { headline: 'We couldn’t complete your cash-out', message: 'Something stopped this cash-out. Reply to this email and we’ll help.', step: 1 },
  },
}

const usd = (n: unknown) => (typeof n === 'number' || typeof n === 'string') && n !== '' ? `$${Number(n).toFixed(2)}` : undefined

export async function emailOrderUpdate(orderId: string, statusOverride?: string, opts?: { needsBank?: boolean }) {
  try {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
    const { data: o } = await supabaseAdmin
      .from('crypto_transactions')
      .select('id, direction, status, merchant_name, merchant_email, asset, chain, asset_amount, usd_amount, fee_usd, external_reference, onchain_txid, bank_summary')
      .eq('id', orderId)
      .maybeSingle()
    if (!o?.merchant_email) return
    const direction = o.direction === 'cashout' ? 'cashout' : 'topup'
    const status = statusOverride ?? o.status
    const site = (process.env['SITE_URL'] ?? 'https://vector-pay.com').replace(/\/$/, '')
    const checkoutUrl = o.external_reference ? `${site}/checkout?reference=${encodeURIComponent(o.external_reference)}` : undefined

    let copy: Copy | undefined = COPY[direction][status]
    let key = status
    if (opts?.needsBank) {
      copy = { headline: 'We have your coins — add a payout bank', message: 'Your coins arrived. Connect the bank account we should pay and we’ll send your payout right away.', step: 2, cta: 'checkout' }
      key = 'needs_bank'
    }
    if (!copy) return

    const bs = (o.bank_summary ?? {}) as Record<string, unknown>
    const bank = bs['mask'] ? `${bs['institution'] ?? 'Your bank'} ···· ${bs['mask']}` : undefined
    const fee = Number(o.fee_usd ?? 0)
    const total = direction === 'cashout' ? Number(o.usd_amount ?? 0) - fee : Number(o.usd_amount ?? 0)

    await sendTemplateEmail('order-update', o.merchant_email, {
      idempotencyKey: `order-update-${o.id}-${key}`,
      templateData: {
        name: o.merchant_name ?? undefined,
        direction,
        headline: copy.headline,
        message: copy.message,
        step: copy.step,
        reference: o.external_reference ?? undefined,
        asset: o.asset ?? undefined,
        assetAmount: o.asset_amount != null ? String(o.asset_amount) : undefined,
        chain: o.chain ?? undefined,
        feeUsd: usd(fee),
        totalUsd: usd(total),
        bank,
        txid: o.onchain_txid ?? undefined,
        ...(copy.cta === 'checkout' && checkoutUrl ? { ctaUrl: checkoutUrl, ctaLabel: 'Continue checkout' } : {}),
      },
    })
  } catch (e) {
    console.error('[email] order update failed', e)
  }
}
