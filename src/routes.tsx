import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from '@/shell/AppShell';
import { RouteError } from '@/components/common/ErrorBoundary';
import { lazyPage } from '@/components/common/LazyPage';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    errorElement: <RouteError />,
    children: [
      {
        // Errors in a page stop here, inside the shell.
        errorElement: <RouteError />,
        children: [
          {
            index: true,
            lazy: lazyPage(() => import('@/pages/Home')),
          },
          {
            path: 'search',
            lazy: lazyPage(() => import('@/pages/Search')),
          },
          {
            path: 'album/:id',
            lazy: lazyPage(() => import('@/pages/Album')),
          },
          {
            path: 'artist/:id',
            lazy: lazyPage(() => import('@/pages/Artist')),
          },
          {
            path: 'playlist/:id',
            lazy: lazyPage(() => import('@/pages/Playlist')),
          },
          {
            path: 'library',
            lazy: lazyPage(() => import('@/pages/Library')),
          },
          {
            path: 'library/playlist/:id',
            lazy: lazyPage(() => import('@/pages/LocalPlaylist')),
          },
          {
            path: 'account',
            lazy: lazyPage(() => import('@/pages/Account')),
          },
          {
            path: 'replay',
            lazy: lazyPage(() => import('@/pages/Replay')),
          },
          {
            path: 'listen-together',
            lazy: lazyPage(() => import('@/pages/ListenTogether')),
          },
          {
            path: 'integrations',
            lazy: lazyPage(() => import('@/pages/Integrations')),
          },
          {
            path: 'spotify',
            lazy: lazyPage(() => import('@/pages/Spotify')),
          },
          {
            path: 'discord',
            lazy: lazyPage(() => import('@/pages/Discord')),
          },
          {
            path: 'addons',
            lazy: lazyPage(() => import('@/pages/Addons')),
          },
          {
            path: 'extension',
            lazy: lazyPage(() => import('@/pages/Extension')),
          },
          {
            path: 'settings',
            lazy: lazyPage(() => import('@/pages/Settings')),
          },
          {
            path: '*',
            lazy: lazyPage(() => import('@/pages/NotFound')),
          },
        ],
      },
    ],
  },
]);
