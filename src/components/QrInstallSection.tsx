import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, QrCode, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

const SHARED_APP_URL =
  'https://ais-pre-crjeq7h2ratz4av5qwlnlj-610505957912.us-east1.run.app';

interface QrInstallSectionProps {
  compact?: boolean;
}

export const QrInstallSection: React.FC<QrInstallSectionProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [targetUrl, setTargetUrl] = useState<string>(() => {
    if (typeof window !== 'undefined' && window.location.origin) {
      return window.location.origin;
    }
    return SHARED_APP_URL;
  });
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const urlToEncode = targetUrl.trim() || SHARED_APP_URL;
    QRCode.toDataURL(urlToEncode, {
      width: 240,
      margin: 2,
      color: {
        dark: '#07090E',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [targetUrl]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = 'nanoscope-app-qr.png';
    a.click();
  };

  return (
    <section className="border border-slate-800 bg-[#0B0E17] rounded-xl md:rounded-md p-4 sm:p-5">
      <div
        className={`flex flex-col ${
          compact ? 'sm:flex-row' : 'md:flex-row'
        } items-center gap-5`}
      >
        {/* Scannable QR Code Frame */}
        <div className="shrink-0 rounded-lg border border-slate-700 bg-white p-2.5 shadow-sm">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR code to open and install NanoScope on ${targetUrl}`}
              referrerPolicy="no-referrer"
              className={`${compact ? 'h-36 w-36' : 'h-44 w-44'} block`}
            />
          ) : (
            <div
              className={`${
                compact ? 'h-36 w-36' : 'h-44 w-44'
              } flex items-center justify-center bg-slate-100 text-slate-500`}
            >
              <QrCode className="h-10 w-10" />
            </div>
          )}
        </div>

        {/* Instructions, URL Switcher & Install Actions */}
        <div className="flex-1 min-w-0 space-y-3 w-full">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Smartphone className="h-4 w-4 text-cyan-400 shrink-0" />
              <h2>Download &amp; Install NanoScope via QR Code</h2>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Scan this QR code with your <span className="text-slate-200">Samsung S20 FE</span>{' '}
              camera to open NanoScope in Chrome, then tap{' '}
              <span className="text-slate-200">Install App</span> (or Chrome Menu &rarr;{' '}
              <span className="text-slate-200">Add to Home screen</span>) for offline field use.
            </p>
          </div>

          {/* URL Presets & Editable Field */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() =>
                  setTargetUrl(
                    typeof window !== 'undefined' ? window.location.origin : SHARED_APP_URL
                  )
                }
                className={`rounded border px-2 py-1 font-mono transition-colors ${
                  typeof window !== 'undefined' && targetUrl === window.location.origin
                    ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                Current URL
              </button>
              <button
                type="button"
                onClick={() => setTargetUrl(SHARED_APP_URL)}
                className={`rounded border px-2 py-1 font-mono transition-colors ${
                  targetUrl === SHARED_APP_URL
                    ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                Shared App URL
              </button>
            </div>

            <input
              type="url"
              aria-label="App URL encoded in QR code"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              className="w-full rounded border border-slate-700 bg-[#07090E] px-3 py-1.5 font-mono text-xs text-slate-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-500"
            />
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => void install()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Install App</span>
              </button>
            )}

            {isInstalled && (
              <span className="font-mono text-xs text-emerald-400">
                ● Installed as Standalone App
              </span>
            )}

            {!isInstalled && !isInstallable && isIOS && (
              <span className="text-xs text-amber-300">
                iOS Safari: Tap Share &rarr; Add to Home Screen
              </span>
            )}

            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copied ? 'Link Copied' : 'Copy App Link'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadQr}
              disabled={!qrDataUrl}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 transition-colors"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>Save QR PNG</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
