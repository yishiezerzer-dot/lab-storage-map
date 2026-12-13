import {
  Activity,
  FlaskRound,
  Hexagon,
  House,
  LifeBuoy,
  Map,
  Megaphone,
  ScanSearch,
  Settings,
  ShoppingCart,
  Tags,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

export const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Inventory',
    items: [
      { to: '/', label: 'Home', icon: House },
      { to: '/reagents', label: 'Reagents', icon: FlaskRound },
      { to: '/products', label: 'Products', icon: Hexagon },
      { to: '/map', label: 'Map', icon: Map },
    ],
  },
  {
    title: 'Find & organize',
    items: [
      { to: '/search', label: 'Structure search', icon: ScanSearch },
      { to: '/reorder', label: 'Reorder list', icon: ShoppingCart },
      { to: '/reports', label: 'Reports', icon: Megaphone },
      { to: '/activity', label: 'Activity', icon: Activity },
      { to: '/projects', label: 'Projects & tags', icon: Tags },
    ],
  },
]

export const NAV_BOTTOM: NavItem[] = [
  { to: '/help', label: 'Help & guides', icon: LifeBuoy },
  { to: '/settings', label: 'Settings', icon: Settings },
]
