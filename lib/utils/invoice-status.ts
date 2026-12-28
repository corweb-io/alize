import { todayInStBarth } from './dates'

/**
 * Whether a document was issued, and so must be kept: it can be cancelled by a
 * credit note but not deleted. A DB trigger applies the same rule.
 */
export function isIssued(doc: { document_type?: string | null; status: string }): boolean {
  return doc.document_type !== 'quote' && doc.status !== 'draft'
}

/**
 * Whether an unpaid invoice is past its due date (YYYY-MM-DD). It becomes
 * overdue the day after, in Saint-Barthélemy. A draft isn't due yet.
 */
export function isOverdue(dueDate: string, status: string, now?: Date): boolean {
  if (status === 'draft' || status === 'paid' || status === 'cancelled') return false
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

