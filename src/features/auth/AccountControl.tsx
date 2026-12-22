import { signOut, useAuthStore, useSignedIn } from '../../app/auth';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useDeviceSettingsStore } from '../../app/stores/device-settings-store';
import { ButtonLink, Menu, PersonIcon } from '../../ui';

/** First letters of the first and last word of a name ("Lan Nguyễn" → "LN"). */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return picked.map((w) => [...w][0]?.toLocaleUpperCase() ?? '').join('');
}

const go = (href: string) => {
  window.location.hash = href;
};

/**
 * The top bar's last slot (key-auth mock): "Đăng nhập" for a guest, else the
 * initials avatar with the account menu. A device last used signed in keeps its
 * avatar while the session check has no answer; the name is not known then.
 */
export function AccountControl({ online }: { online: boolean }) {
  const t = useT();
  // Until this device's settings are read, neither control is right.
  const ready = useDeviceSettingsStore((s) => s.loaded);
  const signedIn = useSignedIn();
  const user = useAuthStore((s) => s.user);
  if (!ready) return null;
  if (!signedIn) {
    return (
      <ButtonLink variant="ghost" className="account-signin" href={hrefs.signin()} data-testid="account-signin">
        {t('auth.signIn')}
      </ButtonLink>
    );
  }
  const initials = user ? initialsOf(user.name) : '';
  return (
    <Menu
      testId="account-menu"
      label={user ? t('account.menuFor', { name: user.name }) : t('account.menu')}
      tooltip={online ? undefined : t('account.offline')}
      buttonClassName={online && user ? 'avatar' : 'avatar avatar--offline'}
      icon={initials === '' ? <PersonIcon /> : <span aria-hidden="true">{initials}</span>}
      header={
        user && (
          <>
            <span className="menu__header-name">{user.name}</span>
            <span className="menu__header-detail">{user.email}</span>
          </>
        )
      }
      items={[
        { id: 'songs', label: t('account.songs'), onSelect: () => go(hrefs.library()) },
        { id: 'settings', label: t('nav.settings'), onSelect: () => go(hrefs.settings()) },
        { id: 'signout', label: t('auth.signOut'), separated: true, onSelect: () => void signOut() },
      ]}
    />
  );
}
