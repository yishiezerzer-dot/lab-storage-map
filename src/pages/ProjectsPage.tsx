// Projects & tags: every project and tag in use, with counts that open the filtered lists.
import { useMemo } from 'react'
import { Link } from 'react-router'
import { FolderKanban, Tag } from 'lucide-react'
import { PageHeader } from '@/app/PageHeader'
import { useStore } from '@/data/store'
import { projectsAndTags, type LabelCount } from '@/lib/dashboard'

export function ProjectsPage() {
  const items = useStore((s) => s.db.items)
  const { projects, tags } = useMemo(() => projectsAndTags(items), [items])
  return (
    <>
      <PageHeader help="finding" eyebrow="Find & organize" title="Projects & tags" description="What each project uses and makes, and every tag in use. Numbers open the list." />
      <div className="brand-band mb-6" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <LabelTable
          title="Projects"
          icon={FolderKanban}
          param="project"
          rows={projects}
          empty="No item has a project yet. Set one in an item’s “Sharing and notes”."
        />
        <LabelTable title="Tags" icon={Tag} param="tag" rows={tags} empty="No item has a tag yet. Add tags in an item’s “Sharing and notes”, e.g. dry, light-sensitive." />
      </div>
    </>
  )
}

function LabelTable({ title, icon: Icon, param, rows, empty }: { title: string; icon: typeof Tag; param: 'project' | 'tag'; rows: LabelCount[]; empty: string }) {
  const link = (path: string, name: string) => `${path}?${new URLSearchParams({ [param]: name })}`
  const num = (n: number, path: string, name: string) =>
    n ? (
      <Link to={link(path, name)} className="tabular font-medium text-brand-teal hover:underline">
        {n}
      </Link>
    ) : (
      <span className="tabular text-muted-foreground/60">0</span>
    )
  return (
    <section aria-labelledby={`${param}-title`} className="rounded-xl border bg-card">
      <h2 id={`${param}-title`} className="flex items-center gap-2 border-b px-4 py-3 font-heading text-[0.95rem] font-medium">
        <Icon className="size-4 text-brand-crimson" strokeWidth={1.75} />
        {title}
        <span className="tabular rounded-full bg-muted px-2 text-xs font-normal text-muted-foreground">{rows.length}</span>
      </h2>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-normal">Name</th>
              <th className="w-24 px-2 py-2 text-right font-normal">Reagents</th>
              <th className="w-24 px-4 py-2 text-right font-normal">Products</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.name}>
                <td className="px-4 py-2 font-medium break-words" dir="auto">
                  {r.name}
                </td>
                <td className="px-2 py-2 text-right">{num(r.reagents, '/reagents', r.name)}</td>
                <td className="px-4 py-2 text-right">{num(r.products, '/products', r.name)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
