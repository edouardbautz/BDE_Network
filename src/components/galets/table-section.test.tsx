import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table';
import { TableSection } from './table-section';

afterEach(cleanup);

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && /(?<!\.test)\.tsx$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));

/** What an element does under the pointer: its own classes, its children's, and those that a row gives its cells. */
const hoverClasses = (element: Element): string[] =>
  [element, ...element.querySelectorAll('*')].flatMap((one) =>
    [...one.classList].filter((name) => name.includes('hover')),
  );

describe('the title of a section in a table', () => {
  it('does not react to the pointer, as the rows under it do, and names them for a screen reader', () => {
    render(
      <Table>
        <TableBody>
          <TableSection colSpan={2}>Members</TableSection>
          <TableRow>
            <TableCell>A request</TableCell>
            <TableCell>on</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );
    const [title, row] = screen.getAllByRole('row');
    expect(hoverClasses(row!)).not.toEqual([]); // the measure sees what a row does
    expect(hoverClasses(title!)).toEqual([]);
    expect(screen.getByRole('rowheader', { name: 'Members' })).toHaveAttribute('scope', 'rowgroup');
  });

  it('is what every table uses for a title across its columns', () => {
    const others = [...sources('src/components'), ...sources('src/app')]
      .filter((file) => !file.endsWith('table-section.tsx'))
      .filter((file) => /<Table(Row|Cell|Head)\b[^>]*colSpan/.test(readFileSync(file, 'utf8')));
    expect(others).toEqual([]);
  });
});
