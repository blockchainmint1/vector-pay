import { template as orderUpdate } from './order-update'
import { template as checkoutCode } from './checkout-code'
import { template as walletLinked } from './wallet-linked'
import type { ComponentType } from 'react'

export interface TemplateEntry {
  component: ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  displayName?: string
  previewData?: Record<string, any>
  /** Fixed recipient — overrides caller-provided recipientEmail when set. */
  to?: string
}

/**
 * Template registry — maps template names to their React Email components.
 * Import and register new templates here after creating them in this directory.
 *
 * Example:
 *   import { template as welcomeTemplate } from './welcome'
 *   // then add to TEMPLATES: 'welcome': welcomeTemplate
 */
export const TEMPLATES: Record<string, TemplateEntry> = {
  'order-update': orderUpdate,
  'checkout-code': checkoutCode,
  'wallet-linked': walletLinked,
  // Add templates here as they are created, e.g.:
  // 'welcome': welcomeTemplate,
}
