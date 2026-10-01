import * as React from 'react'
import {
  Body, Button, Container, Head, Heading, Hr, Html, Preview, Section, Text,
} from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Props {
  name?: string
  direction?: 'topup' | 'cashout'
  headline?: string
  message?: string
  reference?: string
  asset?: string
  assetAmount?: string
  chain?: string
  totalUsd?: string
  feeUsd?: string
  bank?: string
  txid?: string
  ctaUrl?: string
  ctaLabel?: string
  step?: number
}

const STEPS = { topup: ['Order placed', 'Bank authorized', 'Payment clearing', 'Crypto delivered'],
  cashout: ['Order placed', 'Payout bank set', 'Coins confirmed', 'Payout sent'] }

const OrderUpdate = ({
  name, direction = 'topup', headline = 'Your order update', message = '', reference,
  asset, assetAmount, chain, totalUsd, feeUsd, bank, txid, ctaUrl, ctaLabel, step = 1,
}: Props) => {
  const steps = STEPS[direction] ?? STEPS.topup
  const rows: [string, string | undefined][] = [
    ['Reference', reference],
    [direction === 'cashout' ? 'You send' : 'You receive', assetAmount && asset ? `${assetAmount} ${asset}` : undefined],
    ['Network', chain?.toUpperCase()],
    ['Fee', feeUsd],
    [direction === 'cashout' ? 'Payout' : 'Total debit', totalUsd],
    [direction === 'cashout' ? 'Paid to' : 'Paid from', bank],
    ['Transaction', txid],
  ]
  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>{headline}{reference ? ` — ${reference}` : ''}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Text style={brand}>VectorPay</Text>
          <Section style={card}>
            <Heading style={h1}>{headline}</Heading>
            <Text style={text}>{name ? `Hi ${name},` : 'Hi there,'}</Text>
            <Text style={text}>{message}</Text>
            <Section style={{ margin: '20px 0' }}>
              {steps.map((s, i) => (
                <Text key={s} style={{ ...stepStyle, color: i < step ? '#16304f' : '#9aa5b4', fontWeight: i < step ? 600 : 400 }}>
                  {i < step ? '●' : '○'}&nbsp;&nbsp;{s}
                </Text>
              ))}
            </Section>
            <Hr style={hr} />
            {rows.filter(([, v]) => v).map(([k, v]) => (
              <Text key={k} style={row}>
                <span style={label}>{k}</span>&nbsp;&nbsp;<span style={value}>{v}</span>
              </Text>
            ))}
            {ctaUrl ? (
              <Button href={ctaUrl} style={button}>{ctaLabel ?? 'View your order'}</Button>
            ) : null}
          </Section>
          <Text style={footer}>
            VectorPay LLC is a FinCEN-registered Money Services Business. Questions? Just reply to this email.
          </Text>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: OrderUpdate,
  subject: (d: Record<string, any>) => `${d['headline'] ?? 'Order update'}${d['reference'] ? ` · ${d['reference']}` : ''}`,
  displayName: 'Order update',
  previewData: {
    name: 'Jane', direction: 'cashout', headline: 'Your payout is on the way',
    message: 'Your coins are confirmed on-chain and we have sent your ACH credit.',
    reference: 'BK-10293', asset: 'TSD', assetAmount: '100', chain: 'txc', totalUsd: '$99.00',
    feeUsd: '$1.00', bank: 'Texas Trust Credit Union ···· 7301', step: 4,
  },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Helvetica, Arial, sans-serif' }
const container = { padding: '24px 20px', maxWidth: '560px' }
const brand = { fontSize: '22px', fontWeight: 700, color: '#16304f', margin: '0 0 16px' }
const card = { border: '1px solid #e3e8ef', borderRadius: '10px', padding: '28px 24px' }
const h1 = { fontSize: '22px', color: '#16304f', margin: '0 0 12px' }
const text = { fontSize: '15px', lineHeight: '22px', color: '#2b3a4d', margin: '0 0 10px' }
const stepStyle = { fontSize: '14px', margin: '4px 0' }
const hr = { borderColor: '#e3e8ef', margin: '16px 0' }
const row = { fontSize: '14px', margin: '6px 0', color: '#2b3a4d' }
const label = { color: '#6b7a8c' }
const value = { color: '#16304f', fontWeight: 600, wordBreak: 'break-all' as const }
const button = { backgroundColor: '#16304f', color: '#ffffff', borderRadius: '8px', padding: '12px 20px', fontSize: '15px', fontWeight: 600, marginTop: '20px', textDecoration: 'none' }
const footer = { fontSize: '12px', color: '#8592a3', marginTop: '20px', lineHeight: '18px' }
