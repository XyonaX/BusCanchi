// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyTheme, resolvePreferredTheme, ThemeToggle } from '@/components/layout';

describe('ThemeToggle (Dark Mode)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    delete document.documentElement.dataset.theme;
  });

  it('defaults to light mode and toggles to dark mode persisting in localStorage', () => {
    render(<ThemeToggle />);

    const button = screen.getByRole('button', { name: 'Cambiar a modo oscuro' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    fireEvent.click(button);

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem('canchi-theme')).toBe('dark');
    expect(button.getAttribute('aria-label')).toBe('Cambiar a modo claro');
    expect(button.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(button);

    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem('canchi-theme')).toBe('light');
  });

  it('restores stored dark preference on mount', () => {
    window.localStorage.setItem('canchi-theme', 'dark');
    expect(resolvePreferredTheme()).toBe('dark');

    render(<ThemeToggle />);

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    const button = screen.getByRole('button', { name: 'Cambiar a modo claro' });
    expect(button.getAttribute('aria-pressed')).toBe('true');
  });

  it('applies theme classes deterministically via applyTheme helper', () => {
    applyTheme('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.dataset.theme).toBe('dark');

    applyTheme('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
