import { Pencil, Plus, Tags } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { useAdminCategories, useSaveCategory } from '@/api/hooks'
import type { AdminCategory } from '@/api/types'
import { DeleteButton } from '@/components/DeleteButton'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorState, LoadingRows } from '@/components/States'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { errorMessage } from '@/lib/error-message'

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

// Add a category, or edit one when `category` is given.
function CategoryDialog({ category, trigger }: { category?: AdminCategory; trigger: ReactNode }) {
  const save = useSaveCategory()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [order, setOrder] = useState('')
  const [error, setError] = useState<string | null>(null)

  const onOpenChange = (next: boolean) => {
    setOpen(next)
    if (next) {
      setName(category?.name ?? '')
      setSlug(category?.slug ?? '')
      setOrder(category ? String(category.sortOrder) : '')
      setError(null)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const cleanSlug = slug.trim()
    const sortOrder = order.trim() === '' ? undefined : Number(order)
    if (name.trim().length < 2) return setError('Name must be at least 2 characters')
    if (cleanSlug && !SLUG_RE.test(cleanSlug)) return setError('Slug: use lowercase letters, numbers and dashes')
    if (sortOrder !== undefined && (!Number.isInteger(sortOrder) || sortOrder < 0)) return setError('Order must be 0 or more')
    setError(null)
    save.mutate(
      { id: category?.id, name: name.trim(), ...(cleanSlug ? { slug: cleanSlug } : {}), ...(sortOrder !== undefined ? { sortOrder } : {}) },
      {
        onSuccess: () => {
          toast.success(category ? 'Category saved' : 'Category added')
          setOpen(false)
        },
        onError: (err) => setError(errorMessage(err)),
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{category ? 'Edit category' : 'New category'}</DialogTitle>
            <DialogDescription>Students browse courses by these topics in the app.</DialogDescription>
          </DialogHeader>
          <Field id="category-name" label="Name">
            <Input id="category-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field id="category-slug" label="Slug" hint={category ? undefined : 'Leave empty to make one from the name'}>
              <Input id="category-slug" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} maxLength={60} />
            </Field>
            <Field id="category-order" label="Order" hint="Lower numbers show first">
              <Input id="category-order" inputMode="numeric" value={order} onChange={(e) => setOrder(e.target.value)} />
            </Field>
          </div>
          {error ? <p className="text-destructive text-sm">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={save.isPending}>
              {category ? 'Save category' : 'Add category'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function CategoriesPage() {
  const categories = useAdminCategories()

  return (
    <>
      <PageHeader
        title="Categories"
        description="The topics students browse courses by. Pick a course's category in the course editor."
        actions={
          <CategoryDialog
            trigger={
              <Button>
                <Plus className="size-4" /> New category
              </Button>
            }
          />
        }
      />
      {categories.isPending ? (
        <LoadingRows />
      ) : categories.isError ? (
        <ErrorState error={categories.error} onRetry={() => categories.refetch()} />
      ) : categories.data.length === 0 ? (
        <EmptyState icon={Tags} title="No categories yet" message="Add a category, then choose it on your courses." />
      ) : (
        <div className="bg-card overflow-hidden rounded-[10px] border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Category</TableHead>
                <TableHead>Slug</TableHead>
                <TableHead className="text-right">Courses</TableHead>
                <TableHead className="text-right">Order</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {categories.data.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">{c.name}</TableCell>
                  <TableCell className="text-muted-foreground font-mono text-xs">{c.slug}</TableCell>
                  <TableCell className="text-right">{c.courseCount}</TableCell>
                  <TableCell className="text-right">{c.sortOrder}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <CategoryDialog
                        category={c}
                        trigger={
                          <Button variant="ghost" size="icon" aria-label={`Edit ${c.name}`}>
                            <Pencil className="size-4" />
                          </Button>
                        }
                      />
                      <DeleteButton
                        compact
                        kind="categories"
                        id={c.id}
                        name={c.name}
                        what="category"
                        consequence={
                          c.courseCount
                            ? `Its ${c.courseCount} ${c.courseCount === 1 ? 'course stays' : 'courses stay'}, with no category.`
                            : 'No courses use it.'
                        }
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  )
}
