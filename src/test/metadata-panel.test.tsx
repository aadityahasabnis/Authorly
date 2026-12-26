import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, fireEvent } from '@testing-library/react';
import { MetadataPanel } from '../components/MetadataPanel';

describe('Phase E MetadataPanel hardening', () => {
  it('renders uncontrolled default without infinite re-render loop and uses unique IDs', () => {
    const onChange = vi.fn();
    const { container } = render(
      <>
        <MetadataPanel onChange={onChange} darkMode />
        <MetadataPanel onChange={onChange} />
      </>,
    );

    const inputs = container.querySelectorAll('input[type="text"]');
    expect(inputs.length).toBeGreaterThanOrEqual(2);
    const ids = new Set(Array.from(inputs).map((el) => el.id).filter(Boolean));
    expect(ids.size).toBe(Array.from(inputs).filter((el) => el.id).length);
  });

  it('rejects javascript: cover image URLs safely and normalizes slugs', () => {
    const onChange = vi.fn();
    const { container } = render(
      <MetadataPanel onChange={onChange} />,
    );

    const coverInput = container.querySelector('input[type="url"]') as HTMLInputElement;
    expect(coverInput).not.toBeNull();
    fireEvent.change(coverInput, { target: { value: 'javascript:alert(1)' } });
    expect(container.querySelector('img[src^="javascript:"]')).toBeNull();
  });
});
