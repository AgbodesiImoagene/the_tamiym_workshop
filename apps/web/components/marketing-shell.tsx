import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { marketingAssets } from '@/lib/assets';
import { appRegisterHref } from '@/lib/site';
import { FOOTER_LINK_GROUPS, getBreadcrumbs } from '@/lib/public-ia';
import { MarketingHeader } from '@/components/marketing-header';
import { MarketingCtaCard } from '@/components/marketing-cta-card';
import { MarketingBreadcrumbs } from '@/components/marketing-breadcrumbs';
import { JsonLd } from '@/components/json-ld';
import { buildBreadcrumbListJsonLd } from '@/lib/structured-data/builders';

const socialLinks = [
  { label: 'Instagram', href: '#', icon: marketingAssets.socialInstagram },
  { label: 'Twitter', href: '#', icon: marketingAssets.socialTwitter },
  { label: 'Facebook', href: '#', icon: marketingAssets.socialFacebook },
  { label: 'YouTube', href: '#', icon: marketingAssets.socialYoutube },
];

interface MarketingShellProps {
  children: ReactNode;
  pagePath?: string;
  ctaTitle?: string;
  ctaBody?: string;
  ctaLabel?: string;
  ctaHref?: string;
}

export function MarketingShell({
  children,
  pagePath,
  ctaTitle = 'Ready To Create Some Custom Apparel ?',
  ctaBody = '',
  ctaLabel = 'Get Started',
  ctaHref = appRegisterHref(),
}: MarketingShellProps) {
  const breadcrumbs = pagePath ? getBreadcrumbs(pagePath) : null;
  const breadcrumbJsonLd = breadcrumbs ? buildBreadcrumbListJsonLd(breadcrumbs) : null;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <MarketingHeader />
      {breadcrumbJsonLd ? <JsonLd data={breadcrumbJsonLd} /> : null}
      {breadcrumbs ? <MarketingBreadcrumbs items={breadcrumbs} /> : null}

      <main>{children}</main>

      {/* ~Half the CTA sits on white (padding reserves space), half on navy: center on the seam */}
      <div className="relative z-20 bg-background">
        <div className="relative mx-auto max-w-7xl px-6 pb-[clamp(6.5rem,18vw,9.5rem)] lg:px-8 lg:pb-[clamp(7rem,16vw,10rem)]">
          <div className="absolute bottom-0 left-1/2 z-20 w-full max-w-3xl -translate-x-1/2 translate-y-1/2 px-0 sm:px-4 lg:px-6">
            <MarketingCtaCard
              title={ctaTitle}
              body={ctaBody || undefined}
              ctaLabel={ctaLabel}
              ctaHref={ctaHref}
            />
          </div>
        </div>
      </div>

      <footer className="relative z-10 bg-tamiym-blue pt-[clamp(7.5rem,20vw,11rem)] text-white lg:pt-[clamp(8rem,18vw,11.5rem)]">
        <div className="mx-auto max-w-7xl px-6 pb-10 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-[286px_repeat(4,minmax(0,1fr))]">
            <div className="space-y-8">
              <Image
                src={marketingAssets.footerLogo}
                alt="The Tamiym Workshop"
                width={203}
                height={52}
                className="h-[52px] w-[203px]"
              />
              <div className="flex gap-4">
                {socialLinks.map((item) => (
                  <Link
                    key={item.label}
                    href={item.href}
                    aria-label={item.label}
                    className="hover:bg-white/10 transition inline-flex h-10 w-10 items-center justify-center rounded-full"
                  >
                    <Image src={item.icon} alt="" width={24} height={24} className="h-6 w-6" />
                  </Link>
                ))}
              </div>
            </div>

            <div className="space-y-6">
              <h3 className="text-lg font-bold">Company</h3>
              <div className="space-y-3 text-sm">
                {FOOTER_LINK_GROUPS.company.map((item) => (
                  <Link
                    key={item.label}
                    href={item.href}
                    className="block transition hover:underline"
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            </div>

            <div className="space-y-6">
              <h3 className="text-lg font-bold">Information</h3>
              <div className="space-y-3 text-sm">
                {FOOTER_LINK_GROUPS.information.map((item) => (
                  <Link
                    key={item.label}
                    href={item.href}
                    className="block transition hover:underline"
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            </div>

            <div className="space-y-6">
              <h3 className="text-lg font-bold">Payment Methods</h3>
              <div className="flex items-center gap-6">
                <Image
                  src={marketingAssets.paymentMastercard}
                  alt="Mastercard"
                  width={48}
                  height={29}
                  className="h-7 w-12 object-contain"
                />
                <Image
                  src={marketingAssets.paymentVisa}
                  alt="Visa"
                  width={48}
                  height={48}
                  className="h-7 w-12 object-contain brightness-0 invert"
                />
              </div>
            </div>

            <div className="space-y-6">
              <h3 className="text-lg font-bold">Get In Touch</h3>
              <div className="space-y-3 text-sm">
                <p>info@tamiym.org</p>
                <p>+(234)-916-078-9709</p>
              </div>
            </div>
          </div>

          <div className="mt-10">
            <Image
              src={marketingAssets.footerLine}
              alt=""
              width={1235}
              height={2}
              className="h-px w-full"
            />
          </div>

          <div className="mt-8 flex flex-col items-start gap-4 text-sm text-white/90 sm:flex-row sm:items-center sm:justify-between">
            <p className="w-full text-center">Copyrights. All rights reserved</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
