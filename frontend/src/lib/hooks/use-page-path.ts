import { usePathname } from 'next/navigation';
import { splitPath } from '@/lib/i18n/choose';

/** The address without its language: /hi/about is /about. */
export const usePagePath = () => splitPath(usePathname()).path;
