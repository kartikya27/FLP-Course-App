import type { SelectHTMLAttributes } from "react";
import { useBranches } from "@/api/hooks";
import { NativeSelect } from "@/components/Field";

export function BranchFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const branches = useBranches();
  if (!branches.data?.length) return null;
  return (
    <NativeSelect
      aria-label="Branch"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-auto min-w-44"
    >
      <option value="">All branches</option>
      {branches.data.map((b) => (
        <option key={b.id} value={b.id}>
          {b.name}
        </option>
      ))}
      <option value="none">No branch yet</option>
    </NativeSelect>
  );
}

// Picks a branch in a form; '' means no branch.
export function BranchSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  const branches = useBranches();
  return (
    <NativeSelect {...props}>
      <option value="">
        {branches.isPending ? "Loading branches…" : "No branch"}
      </option>
      {(branches.data ?? []).map((b) => (
        <option key={b.id} value={b.id}>
          {b.name}
        </option>
      ))}
    </NativeSelect>
  );
}
