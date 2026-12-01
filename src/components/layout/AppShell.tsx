import { Outlet } from 'react-router-dom';
import { NavRail } from './NavRail';
import { UpdatePrompt } from '../../pwa/UpdatePrompt';

export function AppShell() {
  return (
    <div className="flex h-full">
      <NavRail />
      <main className="min-w-0 flex-1 overflow-y-auto" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <Outlet />
      </main>
      <UpdatePrompt />
    </div>
  );
}
