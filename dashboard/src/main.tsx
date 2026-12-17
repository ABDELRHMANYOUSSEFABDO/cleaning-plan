import { QueryClientProvider } from '@tanstack/react-query';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router';
import { Toaster } from 'sonner';
import { Skeleton } from '@/components/ui';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { LoginPage } from '@/features/auth/LoginPage';
import { AppShell } from '@/features/layout/AppShell';
import { queryClient } from '@/lib/core';
import './index.css';

// Route-level code splitting: each page loads on first visit.
const OverviewPage = lazy(() => import('@/features/overview/OverviewPage'));
const RoomsPage = lazy(() => import('@/features/rooms/RoomsPage'));
const PrintPage = lazy(() => import('@/features/rooms/PrintPage'));
const ProofPage = lazy(() => import('@/features/proof/ProofPage'));

function PageFallback() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}

function Protected() {
  const { status } = useAuth();
  if (status === 'loading') return <div className="grid min-h-dvh place-items-center text-muted">Loading…</div>;
  if (status === 'signedOut') return <Navigate to="/login" replace />;
  return <Outlet />;
}

function PublicOnly() {
  const { status } = useAuth();
  if (status === 'signedIn') return <Navigate to="/" replace />;
  return <LoginPage />;
}

const page = (C: React.ComponentType) => (
  <Suspense fallback={<PageFallback />}>
    <C />
  </Suspense>
);

const router = createBrowserRouter([
  { path: '/login', element: <PublicOnly /> },
  {
    element: <Protected />,
    children: [
      { path: 'rooms/print', element: page(PrintPage) },
      {
        element: <AppShell />,
        children: [
          { index: true, element: page(OverviewPage) },
          { path: 'rooms', element: page(RoomsPage) },
          { path: 'proof', element: page(ProofPage) },
          { path: '*', element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
        <Toaster position="top-right" richColors closeButton theme="system" toastOptions={{ className: 'font-sans' }} />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
