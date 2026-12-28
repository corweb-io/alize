import { todayInStBarth } from './dates'

/**
 * Whether an unpaid invoice is past its due date (YYYY-MM-DD). It becomes
 * overdue the day after, in Saint-Barthélemy.
 */
export function isOverdue(dueDate: string, status: string, now?: Date): boolean {
  if (status === 'paid' || status === 'cancelled') return false
  return dueDate < todayInStBarth(now)
}

/**
 * Update invoice status based on payment and due date
 */
export function calculateInvoiceStatus(
  dueDate: string,
  currentStatus: string,
  isPaid: boolean
): string {
  if (isPaid) return 'paid'

  if (isOverdue(dueDate, currentStatus === 'paid' ? 'sent' : currentStatus)) {
    return 'overdue'
  }

  if (currentStatus === 'draft') return 'draft'
  return 'sent'
}

