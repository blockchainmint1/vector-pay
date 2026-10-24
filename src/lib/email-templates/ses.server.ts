import { AwsClient } from 'aws4fetch'

export interface SesMessage {
  to: string
  subject: string
  html: string
  text?: string
  replyTo?: string
}

export class SesSendError extends Error {
  constructor(public status: number, public code: string, public requestId: string | null) {
    super(`AWS SES rejected email (${code}; HTTP ${status}; request ${requestId ?? 'unavailable'})`)
    this.name = 'SesSendError'
  }
}

// No AWS credentials or signed requests may leave server code.
export async function sendSesEmail(message: SesMessage): Promise<{ sent: true; messageId: string }> {
  const accessKeyId = process.env['AWS_SES_ACCESS_KEY_ID']
  const secretAccessKey = process.env['AWS_SES_SECRET_ACCESS_KEY']
  const region = process.env['AWS_SES_REGION']
  if (!accessKeyId || !secretAccessKey || !region) throw new Error('AWS SES is not configured')

  // Disable automatic retries: SES SendEmail has no idempotency token, and an
  // ambiguous timeout must not cause duplicate customer notifications.
  const client = new AwsClient({ accessKeyId, secretAccessKey, region, service: 'ses', retries: 0 })
  const response = await client.fetch(`https://email.${region}.amazonaws.com/v2/email/outbound-emails`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      FromEmailAddress: 'VectorPay <noreply@vector-pay.com>',
      Destination: { ToAddresses: [message.to] },
      ...(message.replyTo ? { ReplyToAddresses: [message.replyTo] } : {}),
      Content: {
        Simple: {
          Subject: { Data: message.subject, Charset: 'UTF-8' },
          Body: {
            Html: { Data: message.html, Charset: 'UTF-8' },
            ...(message.text ? { Text: { Data: message.text, Charset: 'UTF-8' } } : {}),
          },
        },
      },
    }),
    signal: AbortSignal.timeout(15_000),
  })
  const result = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok) {
    // Never log the response body: provider messages can include customer data.
    const rawCode = result['__type'] ?? result['code'] ?? 'SesRequestFailed'
    const code = typeof rawCode === 'string' && /^[A-Za-z0-9_.#:-]+$/.test(rawCode) ? rawCode : 'SesRequestFailed'
    throw new SesSendError(response.status, code, response.headers.get('x-amzn-requestid'))
  }
  const messageId = result['MessageId']
  if (typeof messageId !== 'string' || !messageId) throw new Error('AWS SES returned no message confirmation')
  return { sent: true, messageId }
}