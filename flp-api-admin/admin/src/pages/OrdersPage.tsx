import { Receipt } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAdminOrders } from '@/api/hooks'
import type { OrderStatus } from '@/api/types'
import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorState, LoadingRows } from '@/components/States'
import { StatusBadge } from '@/components/StatusBadge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatAmount, formatIstDateTime, formatPhone, formatPrice } from '@/lib/format'
import { cn } from '@/lib/utils'

const filters: Array<{ value: OrderStatus | undefined; label: string }> = [
  { value: undefined, label: 'All' },
  { value: 'paid', label: 'Paid' },
  { value: 'created', label: 'Not completed' },
  { value: 'failed', label: 'Failed' },
  { value: 'refunded', label: 'Refunded' },
]

export function OrdersPage() {
  const [status, setStatus] = useState<OrderStatus | undefined>(undefined)
  const orders = useAdminOrders(status)

  return (
    <>
      <PageHeader title="Orders" description="Every purchase, newest first. Payments go through Razorpay." />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="bg-muted inline-flex rounded-lg p-1" role="tablist">
          {filters.map((f) => (
            <button
              key={f.label}
              role="tab"
              aria-selected={status === f.value}
              onClick={() => setStatus(f.value)}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                status === f.value ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        {orders.data ? (
          <p className="text-sm">
            <span className="font-semibold">{formatAmount(orders.data.totals.paidPaise)}</span>
            <span className="text-muted-foreground"> from {orders.data.totals.paidCount} paid orders</span>
          </p>
        ) : null}
      </div>

      {orders.isPending ? (
        <LoadingRows />
      ) : orders.isError ? (
        <ErrorState error={orders.error} onRetry={() => orders.refetch()} />
      ) : orders.data.items.length === 0 ? (
        <EmptyState icon={Receipt} title="No orders here" message="Orders appear when students buy in the app." />
      ) : (
        <div className="bg-background rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date (IST)</TableHead>
                <TableHead>Student</TableHead>
                <TableHead>Item</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Razorpay order</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.data.items.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="text-sm whitespace-nowrap">{formatIstDateTime(o.paidAt ?? o.createdAt)}</TableCell>
                  <TableCell>
                    <Link to={`/students/${o.student.id}`} className="text-primary text-sm font-medium hover:underline">
                      {o.student.fullName || formatPhone(o.student.phone)}
                    </Link>
                    {o.student.fullName ? (
                      <p className="text-muted-foreground text-xs tabular-nums">{formatPhone(o.student.phone)}</p>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-sm">
                    {o.itemTitle}
                    <p className="text-muted-foreground text-xs">{o.itemType === 'course' ? 'Course' : 'Live class'}</p>
                  </TableCell>
                  <TableCell className="text-right">{formatPrice(o.amountPaise)}</TableCell>
                  <TableCell>
                    <StatusBadge value={o.status} />
                  </TableCell>
                  <TableCell className="text-muted-foreground font-mono text-xs">
                    {o.razorpayOrderId ?? (o.provider === 'free' ? 'Free' : '—')}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {orders.data.total > orders.data.items.length ? (
            <p className="text-muted-foreground border-t px-4 py-3 text-sm">
              Showing the latest {orders.data.items.length} of {orders.data.total}.
            </p>
          ) : null}
        </div>
      )}
    </>
  )
}
