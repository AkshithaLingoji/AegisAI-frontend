import type { Tone } from '@/components/ui/tones'
import {
  Bot,
  FlaskConical,
  Route,
  LayoutDashboard,
  Palette,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  id: string
  label: string
  icon: LucideIcon
  /** The module's pastel, reused for its icon tile and (later) its page accents. */
  tone: Tone
  /** Route. Only modules that actually exist are listed. */
  to: string
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'command-center', label: 'Command Center', icon: LayoutDashboard, tone: 'lavender', to: '/' },
  { id: 'guided-tasks', label: 'Guided Tasks', icon: Route, tone: 'mint', to: '/tasks' },
  { id: 'agent-operations', label: 'Agent Operations', icon: Bot, tone: 'sky', to: '/agents' },
  { id: 'red-team-lab', label: 'Red-Team Lab', icon: FlaskConical, tone: 'rose', to: '/red-team' },
  { id: 'design-system', label: 'Design system', icon: Palette, tone: 'lavender', to: '/design-system' },
]
