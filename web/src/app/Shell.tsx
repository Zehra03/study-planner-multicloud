import { useMsal } from '@azure/msal-react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../components/brand/Icon';
import { Logo, LogoMark } from '../components/brand/Logo';
import { IconButton } from '../components/ui/Button';
import { useI18n, type MessageKey } from '../i18n';
import { Link, ROUTES, type NavGroup, type RouteDef } from './router';
import './shell.css';

const GROUPS: { id: NavGroup; label: MessageKey }[] = [
  { id: 'compass', label: 'nav.groups.compass' },
  { id: 'plan', label: 'nav.groups.plan' },
  { id: 'reflect', label: 'nav.groups.reflect' },
  { id: 'resources', label: 'nav.groups.resources' },
];

function useSignOut() {
  const { instance } = useMsal();
  const client = useQueryClient();
  return () => {
    client.clear();
    void instance.logoutRedirect();
  };
}

function NavLinks({ current, onNavigate }: { current: RouteDef | null; onNavigate?: () => void }) {
  const { t } = useI18n();
  const item = (route: RouteDef) => (
    <li key={route.id}>
      <Link
        to={route.path}
        className="nav__link"
        aria-current={current?.id === route.id ? 'page' : undefined}
        title={t(route.label)}
        onClick={onNavigate}
      >
        <Icon name={route.icon} />
        <span className="nav__text">{t(route.label)}</span>
      </Link>
    </li>
  );

  return (
    <>
      {GROUPS.map((group) => {
        const routes = ROUTES.filter((route) => route.group === group.id && route.enabled);
        if (routes.length === 0) return null;
        return (
          <div key={group.id} className="nav__group">
            <p className="nav__heading micro">{t(group.label)}</p>
            <ul>{routes.map(item)}</ul>
          </div>
        );
      })}
      <div className="nav__group nav__group--end">
        <ul>{ROUTES.filter((route) => route.group === null && route.enabled).map(item)}</ul>
      </div>
    </>
  );
}

function Account() {
  const { t } = useI18n();
  const { instance, accounts } = useMsal();
  const signOut = useSignOut();
  const account = instance.getActiveAccount() ?? accounts[0];
  const name = account?.name ?? account?.username ?? '';
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase())
    .join('');
  return (
    <div className="account">
      <span className="account__avatar" aria-hidden="true">
        {initials}
      </span>
      <span className="account__name" title={account?.username}>
        {name}
      </span>
      <IconButton icon="logout" size="sm" label={t('nav.signOut')} onClick={signOut} />
    </div>
  );
}

export function Shell({ current, children }: { current: RouteDef | null; children: ReactNode }) {
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    const dialog = drawer.current;
    if (!dialog) return;
    if (menuOpen && !dialog.open) dialog.showModal();
    if (!menuOpen && dialog.open) dialog.close();
  }, [menuOpen]);

  // Move focus to the new page's title, so screen readers announce it.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    document.getElementById('page-title')?.focus({ preventScroll: true });
  }, [current?.id]);

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        {t('nav.skip')}
      </a>

      <aside className="rail">
        <Link to="/" className="rail__brand" aria-label="Sevenly">
          <span className="rail__logo">
            <Logo />
          </span>
          <span className="rail__mark">
            <LogoMark size={30} />
          </span>
        </Link>
        <nav className="nav" aria-label={t('nav.label')}>
          <NavLinks current={current} />
        </nav>
        <Account />
      </aside>

      <header className="topbar">
        <IconButton icon="menu" label={t('nav.openMenu')} onClick={() => setMenuOpen(true)} aria-expanded={menuOpen} />
        <Link to="/" className="topbar__brand" aria-label="Sevenly">
          <Logo size={22} />
        </Link>
        <span className="topbar__spacer" />
      </header>

      <dialog
        ref={drawer}
        className="drawer"
        aria-label={t('nav.label')}
        onCancel={(event) => {
          event.preventDefault();
          setMenuOpen(false);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) setMenuOpen(false);
        }}
      >
        <div className="drawer__inner">
          <div className="drawer__head">
            <Logo size={22} />
            <IconButton icon="close" label={t('nav.closeMenu')} onClick={() => setMenuOpen(false)} />
          </div>
          <nav className="nav nav--drawer" aria-label={t('nav.label')}>
            <NavLinks current={current} onNavigate={() => setMenuOpen(false)} />
          </nav>
          <Account />
        </div>
      </dialog>

      <main id="main" className="main" tabIndex={-1}>
        <div className={`main__inner ${current?.id === 'planner' ? 'main__inner--wide' : ''}`}>{children}</div>
      </main>
    </div>
  );
}
