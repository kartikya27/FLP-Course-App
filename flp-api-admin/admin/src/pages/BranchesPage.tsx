import { Building2, Pencil, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useBranches, useDeleteBranch, useSaveBranch } from "@/api/hooks";
import type { Branch } from "@/api/types";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Field } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState, ErrorState, LoadingRows } from "@/components/States";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { errorMessage } from "@/lib/error-message";

function BranchForm({
  branch,
  onDone,
}: {
  branch: Branch | null;
  onDone: () => void;
}) {
  const save = useSaveBranch();
  const [name, setName] = useState(branch?.name ?? "");
  const [address, setAddress] = useState(branch?.address ?? "");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2)
      return setError("Enter the branch name, e.g. Delhi – Rajouri Garden");
    setError(null);
    save.mutate(
      { id: branch?.id, body: { name: name.trim(), address: address.trim() } },
      {
        onSuccess: () => {
          toast.success(branch ? "Branch saved" : "Branch added");
          onDone();
        },
        onError: (err) => setError(errorMessage(err)),
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{branch ? "Edit branch" : "Add a branch"}</DialogTitle>
        <DialogDescription>
          Students, teachers and batches can then be put in this branch. Courses
          stay open to everyone.
        </DialogDescription>
      </DialogHeader>
      <Field id="branch-name" label="Branch name">
        <Input
          id="branch-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
        />
      </Field>
      <Field id="branch-address" label="Address (optional)">
        <Input
          id="branch-address"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          maxLength={300}
        />
      </Field>
      {error ? <p className="text-destructive text-sm">{error}</p> : null}
      <DialogFooter>
        <Button type="submit" disabled={save.isPending}>
          {branch ? "Save branch" : "Add branch"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function BranchesPage() {
  const branches = useBranches();
  const remove = useDeleteBranch();
  const [editing, setEditing] = useState<Branch | null>(null);
  const [open, setOpen] = useState(false);
  const openFor = (b: Branch | null) => {
    setEditing(b);
    setOpen(true);
  };

  return (
    <>
      <PageHeader
        title="Branches"
        description="FLP's centres. Filter students, batches and teachers by branch; courses are sold everywhere."
        actions={
          <Button onClick={() => openFor(null)}>
            <Plus className="size-4" /> Add branch
          </Button>
        }
      />
      {branches.isPending ? (
        <LoadingRows />
      ) : branches.isError ? (
        <ErrorState error={branches.error} onRetry={() => branches.refetch()} />
      ) : branches.data.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No branches yet"
          message="Add your branches, then put students, teachers and batches in them."
        />
      ) : (
        <div className="bg-card overflow-hidden rounded-[10px] border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Branch</TableHead>
                <TableHead className="text-right">Students</TableHead>
                <TableHead className="text-right">Teachers</TableHead>
                <TableHead className="text-right">Batches</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {branches.data.map((b) => (
                <TableRow key={b.id}>
                  <TableCell>
                    <span className="font-medium">{b.name}</span>
                    {b.address ? (
                      <p className="text-muted-foreground text-xs">
                        {b.address}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right">{b.studentCount}</TableCell>
                  <TableCell className="text-right">{b.teacherCount}</TableCell>
                  <TableCell className="text-right">{b.batchCount}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${b.name}`}
                        onClick={() => openFor(b)}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <ConfirmButton
                        trigger={
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete ${b.name}`}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        }
                        title={`Delete ${b.name}?`}
                        description="Its students, teachers and batches are kept; they just have no branch until you give them another."
                        confirmLabel="Delete branch"
                        onConfirm={() =>
                          remove.mutate(b.id, {
                            onSuccess: () => toast.success("Branch deleted"),
                            onError: (err) => toast.error(errorMessage(err)),
                          })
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
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <BranchForm
            key={editing?.id ?? "new"}
            branch={editing}
            onDone={() => setOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
