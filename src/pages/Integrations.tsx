import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, Cloud, MessageCircle, Package, Puzzle, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useExtension } from '@/bridge/useExtension';
import { useIntegrationsStore } from '@/state/integrations';
import { useAddonsStore } from '@/state/addons';
import { usePartyStore } from '@/party/session';

interface Service {
  to: string;
  title: string;
  description: string;
  icon: LucideIcon;
  /** True when connected or in use; null when there is nothing to connect. */
  on: boolean | null;
  /** The state in words; null when it is not known yet. */
  state: string | null;
  /** The one thing to do here. */
  action: string;
}

export default function IntegrationsPage() {
  const extension = useExtension();
  const spotify = useIntegrationsStore((s) => s.spotifyConnected);
  const spotifyAnonymous = useIntegrationsStore((s) => s.spotifyAnonymous);
  const discord = useIntegrationsStore((s) => s.discordConnected);
  const discordName = useIntegrationsStore((s) => s.discordStatus?.username ?? null);
  const partyStatus = usePartyStore((s) => s.status);
  const addonsLoaded = useAddonsStore((s) => s.loaded);
  const addonCount = useAddonsStore((s) => s.addons.length);

  const inParty = partyStatus === 'connected' || partyStatus === 'reconnecting';
  const extensionOn = extension.status === 'present';
  const extensionState = extensionOn
    ? 'Installed'
    : extension.status === 'missing'
      ? 'Not installed'
      : 'Checking…';

  const services: Service[] = [
    {
      to: '/spotify',
      title: 'Spotify',
      description: 'Import playlists and match them to YouTube Music.',
      icon: Cloud,
      on: spotify,
      state: spotify ? (spotifyAnonymous ? 'Connected without an account' : 'Connected') : 'Not connected',
      action: spotify ? 'Manage' : 'Connect',
    },
    {
      to: '/discord',
      title: 'Discord',
      description: 'Show what you are listening to on your profile.',
      icon: MessageCircle,
      on: discord,
      state: discord ? (discordName ? `Connected as ${discordName}` : 'Connected') : 'Not connected',
      action: discord ? 'Manage' : 'Connect',
    },
    {
      to: '/listen-together',
      title: 'Listen together',
      description: 'Play the same songs in sync with friends.',
      icon: Users,
      on: inParty,
      state: inParty ? 'In a party' : 'Not in a party',
      action: inParty ? 'Open' : 'Start',
    },
    {
      to: '/extension',
      title: 'Companion extension',
      description: 'Play audio straight from YouTube in this browser.',
      icon: Puzzle,
      on: extensionOn,
      state: extensionState,
      action: extensionOn ? 'Manage' : 'Set up',
    },
    {
      to: '/addons',
      title: 'Add-ons',
      description: 'Extra music sources installed from a web address.',
      icon: Package,
      on: null,
      state: addonsLoaded ? (addonCount ? `${addonCount} installed` : 'None installed') : null,
      action: 'Manage',
    },
  ];

  return (
    <div className="page narrow-page connections-page">
      <header>
        <h1 className="page-title">Connections</h1>
        <p className="page-lede">Connect Rem to other services and devices.</p>
      </header>

      <section className="group" aria-label="Services">
        <ul className="surface service-list" role="list">
          {services.map((service) => (
            <li key={service.to}>
              <Link to={service.to} className="service-row">
                <span className="service-icon" aria-hidden="true">
                  <service.icon size={20} />
                </span>
                <span className="service-text">
                  <span className="service-name">{service.title}</span>
                  <span className="service-purpose">{service.description}</span>
                  {service.state && (
                    <span className="service-status" data-tone={service.on ? 'on' : 'off'}>
                      {service.on ? (
                        <CheckCircle2 size={14} aria-hidden="true" />
                      ) : service.on === false ? (
                        <Circle size={14} aria-hidden="true" />
                      ) : null}
                      {service.state}
                    </span>
                  )}
                </span>
                <span className="secondary-btn service-go">{service.action}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
