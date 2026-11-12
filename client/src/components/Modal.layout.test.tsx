import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Button } from './Button';
import { Modal } from './Modal';

const rule = (css: string, selector: string) => new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';

describe('Modal layout: fixed header and footer, only the body scrolls', () => {
  it('puts the fields in a scrolling body between the header and footer, not in a fieldset that cannot shrink', () => {
    render(<Modal open onOpenChange={() => {}} title="Tall" footer={<Button>Save</Button>}><div style={{ height: 5000 }}>content</div></Modal>);
    const dialog = screen.getByRole('dialog');
    const body = dialog.querySelector('[data-modal-body]') as HTMLElement;
    const footer = dialog.querySelector('footer') as HTMLElement;
    expect(body).not.toBeNull();
    expect(body.tagName).toBe('DIV');
    expect(body.nextElementSibling).toBe(footer);
    expect(body.querySelector('fieldset')).not.toBeNull();
    expect(body.previousElementSibling?.textContent).toContain('Tall');
  });

  it('the stylesheet makes the dialog a height-limited flex column whose body is the only scroller', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/components/Modal.module.css'), 'utf8');
    expect(rule(css, '.modal')).toMatch(/display:\s*flex/);
    expect(rule(css, '.modal')).toMatch(/max-height:/);
    expect(rule(css, '.body')).toMatch(/overflow:\s*auto/);
    expect(rule(css, '.body')).toMatch(/min-height:\s*0/);
    expect(rule(css, '.header')).toMatch(/flex:\s*none/);
    expect(rule(css, '.footer')).toMatch(/flex:\s*none/);
    expect(rule(css, '.fields')).not.toMatch(/overflow/);
  });
});
