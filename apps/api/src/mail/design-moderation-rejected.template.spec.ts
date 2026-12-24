import { join } from 'node:path';
import { buildMailTemplateRenderer } from './mail-template.factory';

describe('design-moderation-rejected template (TTW-394)', () => {
  const previousEnv = process.env.NODE_ENV;
  let render: (context: Record<string, unknown>) => string;

  beforeAll(() => {
    process.env.NODE_ENV = 'development';
    const renderer = buildMailTemplateRenderer(join(__dirname, 'templates'));
    render = (context) =>
      renderer.render('design-moderation-rejected', context);
  });
  afterAll(() => {
    process.env.NODE_ENV = previousEnv;
  });

  const base = {
    designId: 'd1',
    designName: 'Team shirt',
    productName: 'T-shirt',
    firstName: 'Ada',
  };

  it('shows the reason from the team and the appeal sentence', () => {
    const html = render({
      ...base,
      reason: 'The logo belongs to another brand.',
      canAppeal: true,
    });
    expect(html).toContain('Reason from our team');
    expect(html).toContain('The logo belongs to another brand.');
    expect(html).toContain('appeal within 14 days');
  });

  it('omits the reason line and the appeal sentence when there is none', () => {
    const html = render(base);
    expect(html).not.toContain('Reason from our team');
    expect(html).not.toContain('appeal');
    expect(html).toContain('was not approved');
  });

  it('shows the reason without the appeal sentence when appeal is not offered', () => {
    const html = render({ ...base, reason: 'Blurry text.', canAppeal: false });
    expect(html).toContain('Blurry text.');
    expect(html).not.toContain('appeal');
  });

  it('escapes HTML in the reason', () => {
    const html = render({
      ...base,
      reason: '<script>alert(1)</script> <b>x</b>',
      canAppeal: true,
    });
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<b>x</b>');
    expect(html).toContain('&lt;script&gt;');
  });
});
