import { BarChart3, Blocks, Radio, Settings, UserRound } from 'lucide-react';

export const LISTEN_LINKS = [
  { to: '/replay', label: 'Replay', icon: BarChart3 },
  { to: '/listen-together', label: 'Listen together', icon: Radio },
];

export const YOU_LINKS = [
  { to: '/integrations', label: 'Connections', icon: Blocks },
  { to: '/account', label: 'Account', icon: UserRound },
  { to: '/settings', label: 'Settings', icon: Settings },
];

/** Pages reached from Connections count as Connections in the navigation. */
export const CONNECTION_PATHS = ['/integrations', '/addons', '/extension', '/spotify', '/discord'];

export function isConnectionPath(pathname: string): boolean {
  return CONNECTION_PATHS.some((path) => pathname.startsWith(path));
}
