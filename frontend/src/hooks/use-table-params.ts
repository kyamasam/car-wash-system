import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export type TableParams = Record<string, string>;
/** Keys set to undefined or "" are removed. */
export type TableParamsPatch = Record<string, string | undefined>;

function applyPatch(base: URLSearchParams, patch: TableParamsPatch) {
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined || value === "") base.delete(key);
    else base.set(key, value);
  }
  return base;
}

/**
 * Filter / pagination state for a table, kept either in the URL query string (so the view can be
 * linked to and survives a reload) or in component state. URL mode leaves unrelated query keys alone.
 * Callers must sit inside a Suspense boundary, since this reads useSearchParams.
 */
export function useTableParams(syncUrl: boolean): [TableParams, (patch: TableParamsPatch) => void] {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [local, setLocal] = React.useState<TableParams>({});

  const qs = searchParams.toString();
  const params = React.useMemo(
    () => (syncUrl ? Object.fromEntries(new URLSearchParams(qs)) : local),
    [syncUrl, qs, local],
  );

  const update = React.useCallback(
    (patch: TableParamsPatch) => {
      if (!syncUrl) {
        setLocal((prev) => Object.fromEntries(applyPatch(new URLSearchParams(prev), patch)));
        return;
      }
      const next = applyPatch(new URLSearchParams(qs), patch).toString();
      router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
    },
    [syncUrl, qs, pathname, router],
  );

  return [params, update];
}
