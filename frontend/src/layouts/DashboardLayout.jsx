import { Footer } from '../components/layout/Footer';
import { Navbar } from '../components/layout/Navbar';
import { Sidebar } from '../components/layout/Sidebar';

export function DashboardLayout({ sidebarTitle, sidebarItems, children }) {
  return (
    <div className="flex min-h-screen flex-col bg-navy-950 text-slate-100">
      <Navbar />
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 lg:flex-row lg:px-8">
        <Sidebar title={sidebarTitle} items={sidebarItems} />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
      <Footer />
    </div>
  );
}
