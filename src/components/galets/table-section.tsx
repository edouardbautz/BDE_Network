import type { ReactNode } from 'react';
import { listSectionTitle } from '@/components/galets/styles';
import { cn } from '@/lib/utils';

/**
 * The title of a section inside a table ("Members", "Backups"): first in its own `TableBody`, whose rows it names for a screen reader
 * (`scope="rowgroup"`). It is not a `TableRow`: a title has nothing to point at, so it does not light up under the pointer as a row
 * does. A line and some room set it apart from the section before; under the header of the table, whose line is already there, the room is enough.
 */
export function TableSection({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr data-slot="table-section" className="max-sm:block">
      <th
        scope="rowgroup"
        colSpan={colSpan}
        className={cn(
          listSectionTitle,
          'border-line border-t px-3 pt-7 pb-3 text-left [thead+tbody_&]:border-t-0 [thead+tbody_&]:pt-5',
          'max-sm:block max-sm:px-0 max-sm:pb-2',
        )}
      >
        {children}
      </th>
    </tr>
  );
}
