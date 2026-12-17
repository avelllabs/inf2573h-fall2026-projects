import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { guides } from '@/lib/guides';
import { MarketingHeader, MarketingFooter, CTA } from '@/components/marketing';
import Link from 'next/link';
export function generateStaticParams() {
  return guides.map((g) => ({ slug: g.slug }));
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const g = guides.find((g) => g.slug === slug);
  return g
    ? {
        title: g.title,
        description: g.description,
        alternates: { canonical: `/guides/${g.slug}` },
        openGraph: { title: g.title, description: g.description, url: `/guides/${g.slug}` },
        twitter: { title: g.title, description: g.description },
      }
    : {};
}
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = guides.find((g) => g.slug === slug);
  if (!guide) notFound();
  return (
    <>
      <MarketingHeader />
      <main id="main" className="prose">
        <span className="eyebrow">FIELD NOTES · {guide.readTime.toUpperCase()}</span>
        <h1>{guide.title}</h1>
        <p style={{ fontSize: 18 }}>{guide.description}</p>
        {guide.sections.map((s) => (
          <section key={s.heading}>
            <h2>{s.heading}</h2>
            {s.paragraphs.map((p) => (
              <p key={p.slice(0, 40)}>{p}</p>
            ))}
          </section>
        ))}
        <div className="card" style={{ marginTop: 35 }}>
          <h2 style={{ marginTop: 0 }}>Bring a little intention to your next chat.</h2>
          <p>Prepare with focus, keep what matters, and pick up the thread next time.</p>
          <CTA>Try Grid free</CTA>
        </div>
        <h2>Keep exploring</h2>
        <ul>
          {guides
            .filter((g) => g.slug !== slug)
            .map((g) => (
              <li key={g.slug}>
                <Link href={`/guides/${g.slug}`}>{g.title}</Link>
              </li>
            ))}
        </ul>
      </main>
      <MarketingFooter />
    </>
  );
}
