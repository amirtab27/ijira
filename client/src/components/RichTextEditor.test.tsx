import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../test/axe';
import { RichTextEditor } from './RichTextEditor';
import { isSafeHref } from './RichTextEditorImpl';

const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

describe('RichTextEditor', () => {
  it('full variant offers headings and tables; compact does not', async () => {
    const { unmount } = render(<RichTextEditor label="Description" />);
    expect(await screen.findByRole('button', { name: 'Heading 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Insert table' })).toBeInTheDocument();
    unmount();
    render(<RichTextEditor label="Comment" variant="compact" />);
    expect(await screen.findByRole('button', { name: 'Bold' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Heading 1' })).not.toBeInTheDocument();
  });
  it('toolbar is one Tab stop with arrow keys', async () => {
    const user = userEvent.setup();
    render(<RichTextEditor label="Description" variant="compact" />);
    const bold = await screen.findByRole('button', { name: 'Bold' });
    await user.tab();
    expect(bold).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: 'Italic' })).toHaveFocus();
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(screen.getByRole('button', { name: 'Link' })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(bold).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('textbox', { name: 'Description' })).toHaveFocus();
  });
  it('read-only renders content with no toolbar or textbox', async () => {
    render(<RichTextEditor readOnly value={doc('Stored text')} />);
    expect(await screen.findByText('Stored text')).toBeInTheDocument();
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
  it('collapsed placeholder opens the editor', async () => {
    const user = userEvent.setup();
    render(<RichTextEditor label="Comment" variant="compact" collapsedPlaceholder="Add a comment…" />);
    await user.click(await screen.findByRole('button', { name: 'Add a comment…' }));
    expect(await screen.findByRole('toolbar')).toBeInTheDocument();
  });
  it('Save returns the document; saving shows busy', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const { rerender } = render(<RichTextEditor label="C" value={doc('Hello')} onSave={onSave} />);
    await user.click(await screen.findByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith(doc('Hello'), '<p>Hello</p>');
    rerender(<RichTextEditor label="C" value={doc('Hello')} onSave={onSave} saving />);
    expect(screen.getByRole('button', { name: /Save/ })).toHaveAttribute('aria-busy', 'true');
  });
  it('a failed upload shows a message', async () => {
    const user = userEvent.setup();
    const uploadImage = vi.fn(async () => { throw new Error('x'); });
    const { container } = render(<RichTextEditor label="C" uploadImage={uploadImage} />);
    await screen.findByRole('toolbar');
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File(['x'], 'a.png', { type: 'image/png' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't upload the image. Try again.");
  });
  it('the image button appears only with an upload function', async () => {
    render(<RichTextEditor label="C" />);
    await screen.findByRole('toolbar');
    expect(screen.queryByRole('button', { name: 'Image' })).not.toBeInTheDocument();
  });
  it('drops script and unsafe links from stored content (N-SEC)', async () => {
    const dirty = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] }] };
    const { container } = render(<RichTextEditor readOnly value={dirty} />);
    await screen.findByText('x');
    await act(async () => {});
    expect(container.querySelector('a[href^="javascript"]')).toBeNull();
  });
  it('only accepts safe link addresses', () => {
    for (const ok of ['https://a.b', 'http://a.b', 'mailto:a@b.c', '/browse/PTB-1']) expect(isSafeHref(ok)).toBe(true);
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', '//evil.test', 'vbscript:x']) expect(isSafeHref(bad)).toBe(false);
  });
  it('passes an axe scan', async () => {
    render(<main><h1>Scan</h1><RichTextEditor label="Description" /></main>);
    await screen.findByRole('toolbar');
    await waitFor(async () => expect(await axeViolations()).toEqual([]));
  });
});
