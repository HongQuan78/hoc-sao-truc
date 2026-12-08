import type { NavProps } from './AppTopBar';

/** Phone bottom bar (<1024px) with the same items as the top bar tabs; every target ≥ 44px. */
export function BottomBar({ label, items }: NavProps) {
  return (
    <nav className="bottom-bar" aria-label={label}>
      <ul className="bottom-bar__list">
        {items.map((item) => (
          <li key={item.id}>
            <a className="nav-item" href={item.href} aria-current={item.active ? 'page' : undefined}>
              <span className="nav-item__indicator">{item.icon}</span>
              <span className="nav-item__label">{item.label}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
