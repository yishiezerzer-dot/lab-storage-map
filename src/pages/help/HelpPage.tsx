// Help & guides: the articles (searchable) and the guided tours; /help/<slug> shows one article.
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowLeft, Compass, Search } from 'lucide-react'
import { PageHeader } from '@/app/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { normalize } from '@/lib/search'
import { ARTICLES } from './articles'
import { startTour, TOURS } from './tour'

export function HelpPage() {
  const { '*': slug } = useParams()
  if (slug) {
    const article = ARTICLES.find((a) => a.slug === slug)
    return article ? (
      <ArticleView slug={slug} />
    ) : (
      <div className="rounded-xl border border-dashed p-10 text-center">
        <p className="font-heading text-lg font-medium">There is no help article here</p>
        <Button asChild variant="outline" className="mt-4">
          <Link to="/help">All help articles</Link>
        </Button>
      </div>
    )
  }
  return <HelpIndex />
}

function HelpIndex() {
  const [q, setQ] = useState('')
  const shown = useMemo(() => {
    const words = normalize(q).split(/\s+/).filter(Boolean)
    return ARTICLES.filter((a) => words.every((w) => normalize(`${a.title} ${a.summary} ${a.keywords}`).includes(w)))
  }, [q])

  return (
    <>
      <PageHeader eyebrow="Help" title="Help & guides" description="Short answers on every part of the app, and tours that show you around." />
      <div className="brand-band mb-6" />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_18rem]">
        <section aria-labelledby="articles">
          <h2 id="articles" className="sr-only">
            Articles
          </h2>
          <div className="relative mb-4 max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search help, e.g. reorder, ChemDraw, import" className="pl-9" aria-label="Search help" />
          </div>
          {shown.length === 0 && <p className="text-sm text-muted-foreground">No article mentions that. Try another word.</p>}
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {shown.map((a) => (
              <li key={a.slug}>
                <Link to={`/help/${a.slug}`} className="block h-full rounded-xl border bg-card p-4 transition-colors hover:border-brand-teal/60 hover:bg-accent/40">
                  <p className="font-heading text-lg leading-snug font-medium">{a.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{a.summary}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="tours">
          <h2 id="tours" className="mb-3 text-[0.72rem] font-medium tracking-[0.1em] text-muted-foreground uppercase">
            Guided tours
          </h2>
          <ul className="grid gap-3">
            {TOURS.map((t) => (
              <li key={t.id}>
                <Card className="gap-0 py-4">
                  <CardContent className="px-4">
                    <p className="font-medium">{t.title}</p>
                    <p className="mt-0.5 mb-3 text-sm text-muted-foreground">
                      {t.summary} {t.steps.length} steps.
                    </p>
                    <Button size="sm" variant="outline" onClick={() => startTour(t.id)}>
                      <Compass /> Start the tour
                    </Button>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  )
}

function ArticleView({ slug }: { slug: string }) {
  const i = ARTICLES.findIndex((a) => a.slug === slug)
  const a = ARTICLES[i]
  const next = ARTICLES[i + 1]
  return (
    <>
      <Link to="/help" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" /> Help & guides
      </Link>
      <PageHeader eyebrow="Help" title={a.title} description={a.summary} />
      <div className="brand-band mb-6" />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,42rem)_1fr]">
        <article className="help-prose">
          {a.body}
          {a.tour && (
            <p>
              <Button variant="outline" size="sm" onClick={() => startTour(a.tour!)}>
                <Compass /> Show me in the app
              </Button>
            </p>
          )}
          {next && (
            <p className="border-t pt-4 text-sm">
              Next: <Link to={`/help/${next.slug}`} className="font-medium text-brand-teal hover:underline">{next.title}</Link>
            </p>
          )}
        </article>
        <nav aria-label="Help articles" className="hidden lg:block">
          <ul className="sticky top-4 grid gap-0.5 border-l pl-4 text-sm">
            {ARTICLES.map((x) => (
              <li key={x.slug}>
                <Link to={`/help/${x.slug}`} aria-current={x.slug === slug ? 'page' : undefined} className="block py-1 text-muted-foreground hover:text-foreground aria-[current=page]:font-medium aria-[current=page]:text-brand-crimson">
                  {x.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </>
  )
}
