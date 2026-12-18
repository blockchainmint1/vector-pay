import * as React from 'react'
import { Body, Button, Container, Head, Heading, Html, Link, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Props {
  partner?: string
  idEnding?: string
  linkedAt?: string
  hasBank?: boolean
  manageUrl?: string
  supportEmail?: string
}

const WalletLinked = ({
  partner = 'A wallet',
  idEnding = '',
  linkedAt = 'just now',
  hasBank = false,
  manageUrl = 'https://vector-pay.com/dashboard?tab=wallets',
  supportEmail = 'support@vector-pay.com',
}: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>A wallet was linked to your VectorPay account</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={brand}>VectorPay</Text>
        <Section style={card}>
          <Heading style={h1}>A wallet was linked to your account</Heading>
          <Text style={text}>Cash-outs from this wallet can now be paid to the bank on your VectorPay account.</Text>
          <Section style={details}>
            <Text style={row}><strong>Wallet:</strong> {partner}</Text>
            {idEnding ? <Text style={row}><strong>Wallet ID ending in:</strong> {idEnding}</Text> : null}
            <Text style={row}><strong>Linked:</strong> {linkedAt}</Text>
            <Text style={row}><strong>Payout bank on file:</strong> {hasBank ? 'Yes' : 'Not yet'}</Text>
          </Section>
          <Text style={text}><strong>If this was you,</strong> there is nothing to do.</Text>
          <Text style={text}>
            <strong>If this wasn't you,</strong> sign in and disconnect the wallet right away, then tell us at{' '}
            <Link href={`mailto:${supportEmail}`} style={link}>{supportEmail}</Link>.
          </Text>
          <Button href={manageUrl} style={button}>Review linked wallets</Button>
          <Text style={muted}>We will never ask for your recovery words, password or bank sign-in by email.</Text>
        </Section>
        <Text style={footer}>VectorPay LLC is a FinCEN-registered Money Services Business.</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: WalletLinked,
  subject: 'A wallet was linked to your VectorPay account',
  displayName: 'Wallet linked security notice',
  previewData: { partner: 'BeeKeeper', idEnding: '9f2c', linkedAt: 'December 18, 2026 at 11:30 PM UTC', hasBank: true },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Helvetica, Arial, sans-serif' }
const container = { padding: '24px 20px', maxWidth: '560px' }
const brand = { fontSize: '22px', fontWeight: 700, color: '#16304f', margin: '0 0 16px' }
const card = { border: '1px solid #e3e8ef', borderRadius: '10px', padding: '28px 24px' }
const h1 = { fontSize: '22px', color: '#16304f', margin: '0 0 12px' }
const text = { fontSize: '15px', lineHeight: '22px', color: '#2b3a4d', margin: '0 0 10px' }
const details = { backgroundColor: '#f5f7fa', borderRadius: '8px', padding: '12px 16px', margin: '14px 0' }
const row = { fontSize: '14px', lineHeight: '20px', color: '#2b3a4d', margin: '4px 0' }
const link = { color: '#16304f', textDecoration: 'underline' }
const button = { backgroundColor: '#16304f', color: '#ffffff', fontSize: '15px', fontWeight: 700, borderRadius: '8px', padding: '12px 20px', textDecoration: 'none', display: 'inline-block', margin: '10px 0 16px' }
const muted = { fontSize: '13px', color: '#6b7a8c', margin: '0' }
const footer = { fontSize: '12px', color: '#8592a3', marginTop: '20px' }
