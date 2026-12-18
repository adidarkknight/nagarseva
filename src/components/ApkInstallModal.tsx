import React from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { CivicWheelMark, GameButton } from './ui/GameUI';

interface ApkInstallModalProps {
  open: boolean;
  onClose: () => void;
  isInstallable: boolean;
  onInstallPwa: () => void;
}

export const ApkInstallModal: React.FC<ApkInstallModalProps> = ({
  open,
  onClose,
  isInstallable,
  onInstallPwa,
}) => {
  if (!open) return null;
  const apkUrl = (import.meta.env.VITE_APK_DOWNLOAD_URL as string | undefined)?.trim();

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
        className="w-full max-w-md rounded-xl border p-5 space-y-4 shadow-2xl animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--accent)' }}
              className="w-9 h-9 rounded-lg border flex items-center justify-center"
            >
              <CivicWheelMark size={20} />
            </span>
            <div>
              <h2 className="text-base font-bold leading-tight">Install NagarSeva App (APK / PWA)</h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Run NagarSeva full-screen on Android, iOS &amp; Desktop
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-lg border border-[var(--border)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {isInstallable && (
            <GameButton
              variant="role"
              fullWidth
              icon={<Download className="w-4 h-4" />}
              onClick={() => {
                onInstallPwa();
                onClose();
              }}
            >
              Install Android WebAPK / App Now
            </GameButton>
          )}

          {apkUrl && (
            <a
              href={apkUrl}
              download="NagarSeva.apk"
              style={{ backgroundColor: 'var(--success)', color: '#ffffff' }}
              className="btn-game w-full px-4 text-sm"
            >
              <Download className="w-4 h-4" />
              <span>Download NagarSeva.apk</span>
            </a>
          )}

          <div
            style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
            className="rounded-lg border p-3.5 space-y-2 text-xs"
          >
            <div className="font-bold flex items-center gap-1.5">
              <Smartphone className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <span>Direct Phone Installation (1 Tap)</span>
            </div>
            <ul className="space-y-1.5 list-disc pl-4" style={{ color: 'var(--text-muted)' }}>
              <li>
                <strong style={{ color: 'var(--text)' }}>Android (Chrome):</strong> Tap <strong>⋮ Menu → Install app</strong> (installs as a native WebAPK with offline support).
              </li>
              <li>
                <strong style={{ color: 'var(--text)' }}>iPhone (Safari):</strong> Tap <strong>Share → Add to Home Screen</strong>.
              </li>
              <li>
                <strong style={{ color: 'var(--text)' }}>Desktop (Chrome/Edge):</strong> Click the <strong>Install</strong> icon in the address bar.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
