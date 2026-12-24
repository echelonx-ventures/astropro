'use client';

import {
  BookOpen, Brush, Briefcase, Car, Coins, Dumbbell, HeartPulse, House, Laptop, Leaf, Moon, Music, PawPrint, Plane, Scale, Sparkles, Star, Users, Utensils, Wrench, type LucideIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useFields } from '@/lib/hooks/use-fields';

/** The names that the server allows; see starter-data.ts there. */
const ICONS: Record<string, LucideIcon> = {
  star: Star, scale: Scale, heart: HeartPulse, book: BookOpen, sparkles: Sparkles, moon: Moon, briefcase: Briefcase, money: Coins, house: House, people: Users,
  leaf: Leaf, paw: PawPrint, computer: Laptop, car: Car, plane: Plane, music: Music, food: Utensils, sport: Dumbbell, brush: Brush, tools: Wrench,
};

export function FieldIcon({ icon = 'star', className }: { icon?: string; className?: string }) {
  const Icon = ICONS[icon] ?? Star;
  return <Icon className={className} aria-hidden="true" />;
}

/** The colour is only a dot, so the name can be read whatever was chosen. */
export function FieldBadge({ id }: { id: string }) {
  const { find, nameOf } = useFields();
  const color = find(id)?.color;
  return (
    <Badge variant="outline" className="gap-1.5">
      {color && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />}
      {nameOf(id)}
    </Badge>
  );
}
