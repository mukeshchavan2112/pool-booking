import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { CircleDot, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { Button } from '../common/Button';
import { StatusBadge } from '../common/StatusBadge';

export function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    setMobileOpen(false);
    navigate('/');
  };

  const navLinkClass = ({ isActive }) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-navy-800 text-felt-300'
        : 'text-slate-300 hover:bg-navy-800/60 hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-navy-800 bg-navy-950/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-white focus:outline-none focus:ring-2 focus:ring-felt-500/70 rounded-lg px-1"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-felt-600 text-white">
            <CircleDot className="h-5 w-5" aria-hidden="true" />
          </span>
          <span>CueSlot</span>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-2 md:flex" aria-label="Main navigation">
          <NavLink to="/venues" className={navLinkClass}>
            Venues
          </NavLink>

          {isAuthenticated && (
            <NavLink to="/dashboard" className={navLinkClass}>
              Dashboard
            </NavLink>
          )}

          {isAuthenticated && (user?.role === 'owner' || user?.role === 'admin') && (
            <NavLink to="/owner" className={navLinkClass}>
              Owner Portal
            </NavLink>
          )}

          {isAuthenticated && user?.role === 'admin' && (
            <NavLink to="/admin" className={navLinkClass}>
              Admin
            </NavLink>
          )}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          {isAuthenticated ? (
            <>
              <div className="flex items-center gap-2 rounded-xl border border-navy-800 bg-navy-900 px-3 py-1.5">
                <span className="max-w-[140px] truncate text-xs font-medium text-slate-200">
                  {user.name}
                </span>
                <StatusBadge status={user.role} />
              </div>
              <Button variant="ghost" size="sm" onClick={handleLogout}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Logout
              </Button>
            </>
          ) : (
            <Link to="/login">
              <Button size="sm">Sign in</Button>
            </Link>
          )}
        </div>

        {/* Mobile menu toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label="Toggle navigation menu"
          className="rounded-lg p-2 text-slate-300 hover:bg-navy-800 hover:text-white md:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="border-t border-navy-800 bg-navy-950 px-4 py-4 md:hidden">
          <div className="flex flex-col gap-2">
            <NavLink
              to="/venues"
              className={navLinkClass}
              onClick={() => setMobileOpen(false)}
            >
              Venues
            </NavLink>
            {isAuthenticated && (
              <NavLink
                to="/dashboard"
                className={navLinkClass}
                onClick={() => setMobileOpen(false)}
              >
                Dashboard
              </NavLink>
            )}
            {isAuthenticated && (user?.role === 'owner' || user?.role === 'admin') && (
              <NavLink
                to="/owner"
                className={navLinkClass}
                onClick={() => setMobileOpen(false)}
              >
                Owner Portal
              </NavLink>
            )}
            {isAuthenticated && user?.role === 'admin' && (
              <NavLink
                to="/admin"
                className={navLinkClass}
                onClick={() => setMobileOpen(false)}
              >
                Admin
              </NavLink>
            )}

            <div className="mt-2 border-t border-navy-800 pt-3">
              {isAuthenticated ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-200">{user.name}</span>
                    <StatusBadge status={user.role} />
                  </div>
                  <Button variant="ghost" size="sm" onClick={handleLogout}>
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Logout
                  </Button>
                </div>
              ) : (
                <Link to="/login" onClick={() => setMobileOpen(false)}>
                  <Button className="w-full">Sign in with Google</Button>
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
