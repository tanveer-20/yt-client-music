import { Puzzle, RefreshCw } from 'lucide-react';
import { useExtension } from '@/bridge/useExtension';
import { PrivacyNote, ServiceState } from '@/components/common/ServicePage';

export default function ExtensionPage() {
  const { status, version, lastCheckedAt, recheck } = useExtension();
  const checking = status === 'checking';
  const present = status === 'present';
  const checkedAt = lastCheckedAt ? `Checked at ${new Date(lastCheckedAt).toLocaleTimeString()}.` : null;

  return (
    <div className="page narrow-page connections-page">
      <header>
        <h1 className="page-title">Companion extension</h1>
        <p className="page-lede">
          A small browser extension that lets Rem play audio straight from YouTube. It works in
          Chromium browsers and Firefox, and is faster than playing without it.
        </p>
      </header>

      <ServiceState
        title="Extension status"
        icon={<Puzzle size={20} />}
        tone={checking ? 'busy' : present ? 'on' : 'off'}
        label={checking ? 'Checking for Rem Companion' : present ? 'Installed and detected' : 'Not detected'}
        detail={
          checking ? undefined : (
            <>
              {version ? `Version ${version}.` : 'Install or reload the extension to connect it.'}
              {checkedAt && ` ${checkedAt}`}
            </>
          )
        }
        action={
          checking ? undefined : (
            <button type="button" className="secondary-btn" onClick={recheck}>
              <RefreshCw size={16} /> Recheck
            </button>
          )
        }
      />

      <section className="group">
        <h2 className="group-title">Install</h2>
        <ol className="surface steps" role="list">
          <li className="step">
            <span>
              Edge, Brave and other Chromium browsers: open <code>chrome://extensions</code>, turn on
              Developer mode, choose “Load unpacked” and select the <code>extension/</code> folder in
              this repository.
            </span>
          </li>
          <li className="step">
            <span>
              Firefox on a computer: run <code>node extension/build-firefox.mjs</code>, open{' '}
              <code>about:debugging#/runtime/this-firefox</code>, choose “Load Temporary Add-on” and
              select <code>extension/dist/firefox/manifest.json</code>.
            </span>
          </li>
          <li className="step">
            <span>
              Firefox on Android: install the signed Firefox extension file (.xpi) from{' '}
              <strong>Settings → About Firefox</strong> (tap the logo five times), then{' '}
              <strong>Settings → Install extension from file</strong>. The one-time signing steps
              are in <code>extension/README.md</code>.
            </span>
          </li>
          <li className="step">
            <span>
              After you update the extension files, press <strong>Reload</strong> on{' '}
              <code>chrome://extensions</code> so the new rules and permissions take effect.
            </span>
          </li>
          <li className="step">
            <span>Reload Rem, then press Recheck above.</span>
          </li>
        </ol>
        <p className="group-note">
          Firefox needs its own build: version 140 or later on a computer, 142 or later on Android.
          Both builds share the same bridge and header rules.
        </p>
      </section>

      <PrivacyNote title="What it changes">
        <p>
          It rewrites the Origin and Referer headers on YouTube requests, exposes CORS response
          headers, and lets Rem ask YouTube for audio from your own IP address. Audio goes straight
          from YouTube to this tab; nothing passes through your PC or the cloud server.
        </p>
        <p>
          The extension is optional. Without it, Rem tries the cloud resolver and then YouTube’s own
          embedded player, so audio still comes from your IP address. That player has no crossfade
          and may pause when the screen locks.
        </p>
      </PrivacyNote>
    </div>
  );
}
