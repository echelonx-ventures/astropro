'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DataView, EmptyState, PageHeader } from '@/components/data-view';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { adminApi } from '@/lib/api';
import { cn } from '@/lib/utils/cn';
import { humanize, saveFile } from '@/lib/utils/format';

export default function EmailTemplatesPage() {
  const [chosen, setChosen] = useState(0);
  const query = useQuery({ queryKey: ['admin', 'emails'], queryFn: adminApi.previewEmails });

  return (
    <div className="space-y-6">
      <PageHeader title="Email templates" description="What customers and consultants receive, filled with sample data." />
      <DataView query={query}>
        {({ templates }) => {
          const template = templates[chosen];
          if (!template) {
            return (
              <Card>
                <EmptyState title="No templates found" />
              </Card>
            );
          }
          return (
            <div className="grid gap-6 lg:grid-cols-[240px,1fr]">
              <Card className="h-fit p-2">
                {templates.map(({ templateName }, i) => (
                  <button
                    key={templateName}
                    type="button"
                    aria-pressed={i === chosen}
                    onClick={() => setChosen(i)}
                    className={cn(
                      'w-full rounded-md px-3 py-2 text-left text-sm',
                      i === chosen ? 'bg-primary text-primary-foreground' : 'hover:bg-accent',
                    )}
                  >
                    {humanize(templateName.replace(/-/g, ' '))}
                  </button>
                ))}
              </Card>
              <Card className="space-y-3 p-4">
                {template.error ? (
                  <p role="alert" className="text-destructive">
                    This template is broken: {template.error}
                  </p>
                ) : (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => saveFile(template.html, 'text/html', `${template.templateName}.html`)}
                    >
                      Download HTML
                    </Button>
                    {/* sandbox: a template must not be able to act as the signed-in admin. */}
                    <iframe
                      title={`Preview of ${template.templateName}`}
                      srcDoc={template.html}
                      sandbox=""
                      className="h-[70vh] w-full rounded border bg-white"
                    />
                  </>
                )}
              </Card>
            </div>
          );
        }}
      </DataView>
    </div>
  );
}
