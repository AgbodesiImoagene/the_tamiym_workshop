import { MarketingShell } from '@/components/marketing-shell';
import { MarketingHero } from '@/components/marketing-hero';
import { PageAnswers } from '@/components/page-answers';
import { marketingAssets } from '@/lib/assets';
import { buildPageMetadata } from '@/lib/metadata';
import { webRegisterWithNext } from '@/lib/site';
import Image from 'next/image';

export const metadata = buildPageMetadata({
  title: 'Fundraise with custom merchandise',
  description:
    'Launch a Nigeria-first merch fundraiser with custom designs, supporter checkout, and organiser tools on Tamiym Workshop.',
  path: '/fundraiser',
});

export default function FundraiserPage() {
  return (
    <MarketingShell pagePath="/fundraiser">
      <MarketingHero
        imageSrc={marketingAssets.fundraiserHero}
        imageAlt="People enjoying the water during a fundraiser campaign visual"
        priority
        overlayClassName="bg-black/25"
      >
        <div className="max-w-[36rem] space-y-8 text-white">
          <div className="space-y-3">
            <h1 className="text-[3.2rem] font-bold leading-[1.05] tracking-[-0.03em]">
              Raise funds with custom merch!
            </h1>
            <p className="text-sm font-bold">Turn your cause into a movement</p>
          </div>
          <a
            href={webRegisterWithNext('/fundraiser')}
            className="hover:bg-accent-500 transition inline-flex rounded-lg bg-accent px-4 py-2 text-sm font-bold text-tamiym-blue"
          >
            Start A Fundraiser
          </a>
        </div>
      </MarketingHero>

      <section className="mx-auto max-w-7xl px-6 py-16 text-center lg:px-8">
        <div className="space-y-4 text-tamiym-blue">
          <h2 className="text-4xl font-bold tracking-[-0.03em]">
            Sell custom apparel to support your cause
          </h2>
          <p className="text-sm font-bold text-black">
            Design campaign merchandise, share your story, and let supporters checkout on your
            public campaign page.
          </p>
        </div>

        <div className="mx-auto mt-16 max-w-6xl space-y-10">
          <div className="relative h-[280px] overflow-hidden rounded-2xl sm:h-[417px]">
            <Image
              src={marketingAssets.fundraiserContent}
              alt="Laptop showing custom apparel design for campaign selling"
              fill
              className="object-cover"
              sizes="100vw"
            />
          </div>

          <div className="space-y-6 text-center">
            <h3 className="text-[3rem] font-bold leading-[1.15] tracking-[-0.03em] text-tamiym-blue">
              Launch with clear organiser responsibilities
            </h3>
            <p className="mx-auto max-w-5xl text-lg leading-[1.45] text-tamiym-blue">
              Configure your campaign, pass readiness and moderation checks, then share your public
              fundraiser link. Supporters order in NGN via Paystack while Tamiym coordinates
              production and domestic fulfilment under documented policies. Payout eligibility
              depends on campaign approval and organiser KYC requirements.
            </p>
            <a
              href={webRegisterWithNext('/fundraiser')}
              className="hover:bg-accent-500 transition inline-flex rounded-lg bg-accent px-5 py-3 text-sm font-bold text-tamiym-blue"
            >
              Get Started
            </a>
          </div>
        </div>
      </section>

      <PageAnswers path="/fundraiser" />
    </MarketingShell>
  );
}
