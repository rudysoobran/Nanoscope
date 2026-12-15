import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, QrCode, Smartphone } from 'lucide-react';

const APK_DIRECT_DOWNLOAD_URL =
  'https://github.com/rudysoobran/Nanoscope/releases/latest/download/nanoscope-android.apk';

interface QrInstallSectionProps {
  compact?: boolean;
}

export const QrInstallSection: React.FC<QrInstallSectionProps> = ({ compact = false }) => {
  const [apkUrl, setApkUrl] = useState<string>(APK_DIRECT_DOWNLOAD_URL);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const urlToEncode = apkUrl.trim() || APK_DIRECT_DOWNLOAD_URL;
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
  }, [apkUrl]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(apkUrl);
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
    a.download = 'nanoscope-apk-qr.png';
    a.click();
  };

  const resolvedUrl = apkUrl.trim() || APK_DIRECT_DOWNLOAD_URL;

  return (
    <section className="border border-slate-800 bg-[#0B0E17] rounded-xl md:rounded-md p-4 sm:p-5">
      <div
        className={`flex flex-col ${
          compact ? 'sm:flex-row' : 'md:flex-row'
        } items-center gap-5`}
      >
        {/* Scannable APK Download QR Code */}
        <div className="shrink-0 rounded-lg border border-slate-700 bg-white p-2.5 shadow-sm">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR code to download NanoScope Android APK from ${resolvedUrl}`}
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

        {/* Direct APK Download Details & Actions */}
        <div className="flex-1 min-w-0 space-y-3 w-full">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Smartphone className="h-4 w-4 text-emerald-400 shrink-0" />
              <h2>Download NanoScope Android APK</h2>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Scan this QR code with your <span className="text-slate-200">Samsung S20 FE</span>{' '}
              camera to download <span className="text-emerald-300">nanoscope-android.apk</span>{' '}
              directly from the{' '}
              <span className="font-mono text-slate-200">rudysoobran/Nanoscope</span> GitHub
              Release.
            </p>
          </div>

          <input
            type="url"
            aria-label="Direct Android APK download URL encoded in QR code"
            value={apkUrl}
            onChange={(e) => setApkUrl(e.target.value)}
            className="w-full rounded border border-slate-700 bg-[#07090E] px-3 py-1.5 font-mono text-xs text-slate-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-emerald-500"
          />

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={resolvedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download APK</span>
            </a>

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
              <span>{copied ? 'Link Copied' : 'Copy APK Link'}</span>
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
