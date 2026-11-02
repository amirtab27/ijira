import { lazy, Suspense } from 'react';
import type { RichTextEditorProps } from './RichTextEditorImpl';
import { Skeleton } from './Spinner';

const Impl = lazy(() => import('./RichTextEditorImpl'));

export type { MentionUser, RichTextDoc, RichTextEditorProps } from './RichTextEditorImpl';

/** Loads the editor on demand, as it is the largest component and most pages need it late. */
export function RichTextEditor(props: RichTextEditorProps) {
  return (
    <Suspense fallback={<Skeleton height="var(--space-600)" />}>
      <Impl {...props} />
    </Suspense>
  );
}
