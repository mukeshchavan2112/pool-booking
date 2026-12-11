import { Footer } from '../components/layout/Footer';
import { Navbar } from '../components/layout/Navbar';

export function PublicLayout({ children }) {
  return (
    <div className="flex min-h-screen flex-col bg-navy-950 text-slate-100">
      <Navbar />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
