import Link from 'next/link';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { FieldIcon } from '@/components/field-badge';
import { Button } from '@/components/ui/button';
import type { SiteField, SiteSection } from '@/lib/api/site';
import { API_URL } from '@/lib/api-url';
import { titledLines } from '@/lib/list-setting';
import { cn } from '@/lib/utils/cn';

/** One section of the home page, as written under Tenants > Pages and menus. */
export function Section({ section, fields, index }: { section: SiteSection; fields: SiteField[]; index: number }) {
  const { kind, title, text, picture, button, link } = section;
  // With one field there is nothing to choose.
  if (kind === 'fields' && fields.length < 2) return null;
  const headingId = `section-${index}`;
  const content = <Content kind={kind} text={text} fields={fields} />;
  return (
    <section aria-labelledby={title ? headingId : undefined} className={cn('border-t py-12', index % 2 === 0 && 'bg-muted/50')}>
      <div className="mx-auto max-w-6xl px-4">
        {title && (
          <h2 id={headingId} className="mb-6 text-2xl font-bold">
            {title}
          </h2>
        )}
        {picture ? (
          <div className="grid items-start gap-8 md:grid-cols-2">
            <div>{content}</div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={API_URL + picture} alt="" loading="lazy" className="max-h-96 w-full rounded-lg object-cover" />
          </div>
        ) : (
          content
        )}
        {button && link && (
          <Button asChild className="mt-6">
            <Link href={link}>{button}</Link>
          </Button>
        )}
      </div>
    </section>
  );
}

function Content({ kind, text, fields }: { kind: string; text?: string; fields: SiteField[] }) {
  if (kind === 'fields') {
    return (
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {fields.map(({ id, name, text: description, icon, color }) => (
          <li key={id}>
            <Link
              href={`/consultants?domain=${encodeURIComponent(id)}`}
              className="block h-full rounded-lg border border-t-4 bg-card p-6 transition-shadow hover:shadow-md"
              style={{ borderTopColor: color }}
            >
              <FieldIcon icon={icon} className="mb-3 h-6 w-6" />
              <span className="block font-semibold">{name}</span>
              <span className="mt-1 block text-sm text-muted-foreground">{description}</span>
            </Link>
          </li>
        ))}
      </ul>
    );
  }
  if (kind === 'steps') {
    return (
      <ol className="grid gap-6 md:grid-cols-3">
        {titledLines(text).map((step, index) => (
          <li key={index} className="flex gap-4">
            <span aria-hidden="true" className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
              {index + 1}
            </span>
            <div>
              <h3 className="font-semibold">{step.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
    );
  }
  if (kind === 'points') {
    return (
      <ul className="grid gap-6 md:grid-cols-3">
        {titledLines(text).map((point, index) => (
          <li key={index}>
            <h3 className="font-semibold">{point.title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{point.text}</p>
          </li>
        ))}
      </ul>
    );
  }
  if (kind === 'questions') {
    return (
      <div className="max-w-3xl divide-y rounded-lg border bg-card">
        {titledLines(text).map((item, index) => (
          <details key={index} className="p-4">
            <summary className="cursor-pointer font-medium">{item.title}</summary>
            <p className="mt-2 text-sm text-muted-foreground">{item.text}</p>
          </details>
        ))}
      </div>
    );
  }
  return (
    <div className="prose prose-slate max-w-3xl dark:prose-invert">
      <Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown>
    </div>
  );
}
