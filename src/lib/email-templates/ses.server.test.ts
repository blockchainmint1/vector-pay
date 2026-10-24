import { afterEach, describe, expect, it, vi } from 'vitest'
import { sendSesEmail, SesSendError } from './ses.server'

vi.mock('aws4fetch', () => ({ AwsClient: vi.fn() }))
import { AwsClient } from 'aws4fetch'

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks() })

function setup(response: Response) {
  vi.stubEnv('AWS_SES_ACCESS_KEY_ID', 'test-key')
  vi.stubEnv('AWS_SES_SECRET_ACCESS_KEY', 'test-secret')
  vi.stubEnv('AWS_SES_REGION', 'us-east-1')
  const fetch = vi.fn().mockResolvedValue(response)
  vi.mocked(AwsClient).mockImplementation(function () { return { fetch } as unknown as AwsClient })
  return fetch
}

describe('SES transport', () => {
  it('sends only the specified recipient and disables automatic retries', async () => {
    const fetch = setup(Response.json({ MessageId: 'accepted-message' }))
    const result = await sendSesEmail({ to: 'customer@example.com', subject: 'Order', html: '<p>Order</p>', text: 'Order' })
    const body = JSON.parse(fetch.mock.calls[0]?.[1].body)
    expect(body.Destination.ToAddresses).toEqual(['customer@example.com'])
    expect(vi.mocked(AwsClient).mock.calls[0]?.[0].retries).toBe(0)
    expect(result).toEqual({ sent: true, messageId: 'accepted-message' })
  })

  it('does not treat an AWS refusal as a successful send', async () => {
    setup(Response.json({ __type: 'AccessDeniedException' }, { status: 403, headers: { 'x-amzn-requestid': 'request-123' } }))
    await expect(sendSesEmail({ to: 'customer@example.com', subject: 'Order', html: 'Order' }))
      .rejects.toMatchObject({ status: 403, code: 'AccessDeniedException', requestId: 'request-123' })
  })

  it('keeps provider error messages containing personal data out of errors', async () => {
    setup(Response.json({ __type: 'MessageRejected', message: 'Private customer information' }, { status: 400 }))
    try {
      await sendSesEmail({ to: 'customer@example.com', subject: 'Order', html: 'Order' })
      throw new Error('Expected rejection')
    } catch (error) {
      expect(error).toBeInstanceOf(SesSendError)
      expect(String(error)).not.toContain('Private customer information')
    }
  })
})