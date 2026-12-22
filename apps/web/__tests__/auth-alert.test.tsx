import { renderToStaticMarkup } from 'react-dom/server';
import { AuthAlert } from '@/components/auth-alert';

describe('AuthAlert', () => {
  it('announces an error with role=alert and theme tokens', () => {
    const html = renderToStaticMarkup(<AuthAlert variant="error">Wrong password</AuthAlert>);
    expect(html).toContain('role="alert"');
    expect(html).toContain('Wrong password');
    expect(html).toContain('text-error');
    expect(html).not.toMatch(/\b(red|emerald)-\d/);
  });

  it('announces a success with role=status and theme tokens', () => {
    const html = renderToStaticMarkup(<AuthAlert variant="success">Email sent</AuthAlert>);
    expect(html).toContain('role="status"');
    expect(html).toContain('Email sent');
    expect(html).not.toMatch(/\b(red|emerald)-\d/);
  });
});
