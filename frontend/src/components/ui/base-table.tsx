"use client";

import { Grid, Table } from "antd";
import type { TableProps } from "antd";

export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

const showTotal = (total: number, [from, to]: [number, number]) => `${from}–${to} of ${total}`;

/**
 * Thin antd Table wrapper with the app's pagination defaults (size changer, "x–y of n")
 * and horizontal scrolling so wide tables never overflow the page on mobile.
 */
export function BaseTable<T extends object>({ pagination, scroll, ...props }: TableProps<T>) {
  // Compact cells on phones so typical tables fit without horizontal scrolling.
  const screens = Grid.useBreakpoint();
  return (
    <Table<T>
      size={screens.md ? "middle" : "small"}
      scroll={{ x: "max-content", ...scroll }}
      pagination={
        pagination === false
          ? false
          : {
              showSizeChanger: true,
              pageSizeOptions: PAGE_SIZE_OPTIONS,
              showTotal,
              hideOnSinglePage: false,
              ...pagination,
            }
      }
      {...props}
    />
  );
}
