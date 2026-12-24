/** TTW-395: the counter next to a queue tab must stay readable (4.5:1, like every link text). */
import fs from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ModerationQueueCount } from '@/components/moderation-queue-count';
import { apiClient } from '@/lib/api';

jest.mock('@/lib/api', () => ({ apiClient: { get: jest.fn() } }));

const THEME = fs.readFileSync(
  path.join(__dirname, '../../../../packages/config/theme.css'),
  'utf8'
);

type Rgb = [number, number, number];

function token(name: string): Rgb {
  const match = THEME.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!match) throw new Error(`Unknown theme colour: ${name}`);
  const hex = match[1].slice(1);
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

/** `primary` is an alias of `primary-500` in the theme. */
const colour = (name: string): Rgb =>
  name === 'white' ? [255, 255, 255] : token(name === 'primary' ? 'primary-500' : name);

function luminance([r, g, b]: Rgb): number {
  const [lr, lg, lb] = [r, g, b].map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function contrast(foreground: Rgb, background: Rgb): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/** Lay a translucent colour over what lies under it. */
const over = (top: Rgb, alpha: number, under: Rgb): Rgb =>
  top.map((channel, i) => Math.round(channel * alpha + under[i] * (1 - alpha))) as Rgb;

describe('ModerationQueueCount contrast', () => {
  it('reads at 4.5:1 or more over a white and a gray tab', async () => {
    jest.mocked(apiClient.get).mockResolvedValue({ total: 21 });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ModerationQueueCount href="/admin/moderation/designs" />
      </QueryClientProvider>
    );
    const classes = (await screen.findByTestId('queue-count-designs')).className.split(/\s+/);

    const text = classes.find((c) => c.startsWith('text-primary'))!.replace('text-', '');
    const background = classes.find((c) => c.startsWith('bg-primary'))!.replace('bg-', '');
    const [backgroundName, opacity] = background.split('/');

    for (const tab of [colour('white'), colour('gray-100')]) {
      const fill = opacity
        ? over(colour(backgroundName), Number(opacity) / 100, tab)
        : colour(backgroundName);
      expect(contrast(colour(text), fill)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
