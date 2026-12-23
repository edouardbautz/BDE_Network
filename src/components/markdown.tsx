import { Fragment, type ReactNode } from 'react';
import { parseMarkdown, type Block, type Inline, type ListBlock } from '@/lib/markdown';

/**
 * Draws the Markdown of a description (see `lib/markdown.ts`): elements built from a tree, never HTML, so nothing a member
 * typed can add a tag, a script or a picture to the page. Links open in a new tab and carry no referrer.
 */

function inline(nodes: readonly Inline[]): ReactNode {
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'text':
        return <Fragment key={index}>{node.text}</Fragment>;
      case 'strong':
        return <strong key={index}>{inline(node.children)}</strong>;
      case 'em':
        return <em key={index}>{inline(node.children)}</em>;
      case 'strike':
        return <s key={index}>{inline(node.children)}</s>;
      case 'code':
        return (
          <code key={index} className="bg-surface-2 rounded-xs px-1 font-mono text-small">
            {node.text}
          </code>
        );
      case 'link':
        return (
          <a
            key={index}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent-ink underline underline-offset-2"
          >
            {inline(node.children)}
          </a>
        );
    }
  });
}

/** Text typed on several lines keeps its line breaks. */
function textLines(lines: readonly (readonly Inline[])[]): ReactNode {
  return lines.map((line, index) => (
    <Fragment key={index}>
      {index > 0 && <br />}
      {inline(line)}
    </Fragment>
  ));
}

/** The bullet of each level, as a word processor draws them. */
const BULLETS = ['list-disc', 'list-[circle]', 'list-[square]'] as const;

function list(node: ListBlock, key: number, level = 0): ReactNode {
  const items = node.items.map((item, index) => (
    <li key={index}>
      {textLines(item.lines)}
      {item.lists.map((inner, innerIndex) => list(inner, innerIndex, level + 1))}
    </li>
  ));
  const className = 'flex flex-col gap-0.5 pl-5';
  return node.ordered ? (
    <ol
      key={key}
      start={node.start === 1 ? undefined : node.start}
      className={`list-decimal ${className}`}
    >
      {items}
    </ol>
  ) : (
    <ul key={key} className={`${BULLETS[level % BULLETS.length]} ${className}`}>
      {items}
    </ul>
  );
}

/** The six sizes of Markdown in three looks: under the title of the page (1) and of the card (2), each one a step down. */
function heading(level: number, children: ReactNode, key: number): ReactNode {
  if (level === 1) {
    return (
      <h3 key={key} className="text-title-3 mt-1.5">
        {children}
      </h3>
    );
  }
  if (level === 2) {
    return (
      <h4 key={key} className="text-card-title mt-1">
        {children}
      </h4>
    );
  }
  return (
    <h5 key={key} className="text-body-strong text-muted-foreground">
      {children}
    </h5>
  );
}

function blocks(nodes: readonly Block[]): ReactNode {
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'heading':
        return heading(node.level, inline(node.children), index);
      case 'paragraph':
        return <p key={index}>{textLines(node.lines)}</p>;
      case 'list':
        return list(node, index);
      case 'quote':
        return (
          <blockquote
            key={index}
            className="border-line text-muted-foreground flex flex-col gap-2 border-l-2 pl-3"
          >
            {blocks(node.blocks)}
          </blockquote>
        );
      case 'code':
        return (
          <pre
            key={index}
            className="bg-surface-2 rounded-sm p-3 font-mono text-small whitespace-pre-wrap"
          >
            {node.text}
          </pre>
        );
      case 'rule':
        return <hr key={index} className="border-line" />;
    }
  });
}

export function Markdown({ source, className }: { source: string; className?: string }) {
  return (
    <div className={`flex min-w-0 flex-col gap-2 wrap-anywhere ${className ?? ''}`}>
      {blocks(parseMarkdown(source))}
    </div>
  );
}
