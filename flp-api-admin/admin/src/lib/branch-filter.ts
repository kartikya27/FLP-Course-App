import { useEffect, useState } from "react";
import { useBranches } from "@/api/hooks";
import { useAuth } from "@/auth/AuthProvider";

const STORAGE_KEY = "flp-branch-filter";

function readStored(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

// The branch the admin is looking at: one branch's id, 'none' (no branch yet) or '' (all).
// Shared by the Students, Batches and Teachers pages and kept between visits.
export function useBranchFilter() {
  const [value, setValue] = useState(readStored);
  const branches = useBranches(useAuth().status === "admin");
  // A deleted branch falls back to all branches.
  const known =
    !value ||
    value === "none" ||
    !branches.data ||
    branches.data.some((b) => b.id === value);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // Private windows may refuse storage; the filter still works for this visit.
    }
  }, [value]);
  return [known ? value : "", setValue] as const;
}

// Whether a row belongs to the branch filter.
export function inBranch(filter: string, branchId: string | null) {
  return (
    !filter || (filter === "none" ? branchId === null : branchId === filter)
  );
}

// Branch names by id, for tables (admins only: teachers don't see branches).
export function useBranchNames() {
  const branches = useBranches(useAuth().status === "admin");
  const names = new Map((branches.data ?? []).map((b) => [b.id, b.name]));
  return (id: string | null) => (id ? (names.get(id) ?? "—") : null);
}
