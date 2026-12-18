import * as React from 'react'
import { Body, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Props { code?: string; name?: string; reference?: string; where?: string; ignore?: string }

const CheckoutCode = ({ code = '000000', name, reference, where, ignore }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>Your VectorPay code is {code}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={brand}>VectorPay</Text>
        <Section style={card}>
          <Heading style={h1}>Confirm it's you</Heading>
          <Text style={text}>{name ? `Hi ${name},` : 'Hi there,'}</Text>
          <Text style={text}>Enter this code {where ?? 'on the checkout page'}{reference ? ` for order ${reference}` : ''}:</Text>
          <Text style={codeStyle}>{code}</Text>
          <Text style={muted}>It expires in 10 minutes. {ignore ?? "If you didn't start an order, you can ignore this email."}</Text>
        </Section>
        <Text style={footer}>VectorPay LLC is a FinCEN-registered Money Services Business.</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: CheckoutCode,
  subject: (d: Record<string, any>) => `Your VectorPay code: ${d['code'] ?? ''}`,
  displayName: 'Checkout email code',
  previewData: { code: '482913', name: 'Jane', reference: 'BK-10293' },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Helvetica, Arial, sans-serif' }
const container = { padding: '24px 20px', maxWidth: '560px' }
const brand = { fontSize: '22px', fontWeight: 700, color: '#16304f', margin: '0 0 16px' }
const card = { border: '1px solid #e3e8ef', borderRadius: '10px', padding: '28px 24px' }
const h1 = { fontSize: '22px', color: '#16304f', margin: '0 0 12px' }
const text = { fontSize: '15px', lineHeight: '22px', color: '#2b3a4d', margin: '0 0 10px' }
const codeStyle = { fontSize: '32px', letterSpacing: '8px', fontWeight: 700, color: '#16304f', margin: '16px 0' }
const muted = { fontSize: '13px', color: '#6b7a8c', margin: '0' }
const footer = { fontSize: '12px', color: '#8592a3', marginTop: '20px' }
