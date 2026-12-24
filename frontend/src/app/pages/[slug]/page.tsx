import { notFound } from 'next/navigation';
import { OwnPage, ownPageMetadata } from '@/components/layout/own-page';
import { getOwnPage } from '@/lib/server/site';

interface Props {
  params: Promise<{ slug: string }>;
}

export const generateMetadata = async ({ params }: Props) => ownPageMetadata((await params).slug);

export default async function Page({ params }: Props) {
  const { slug } = await params;
  if (!(await getOwnPage(slug))) notFound();
  return <OwnPage slug={slug} />;
}
