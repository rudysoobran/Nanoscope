import React from 'react';
import { Bluetooth, Usb, Unplug } from 'lucide-react';
import { WorkspaceTab } from '../types/instrument';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  serialConnected: boolean;
  bleConnected: boolean;
  hardwareConnecting: boolean;
  onOpenConnect: () => void;
  onDisconnectAll: () => void;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'bench', label: 'Bench' },
  { id: 'oscilloscope', label: 'Oscilloscope' },
  { id: 'multimeter', label: 'Multimeter' },
  { id: 'setup', label: 'Wiring & Code' },
  { id: 'guide', label: 'User Guide' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  serialConnected,
  bleConnected,
  hardwareConnecting,
  onOpenConnect,
  onDisconnectAll,
}) => {
  const isConnected = serialConnected || bleConnected;

  return (
    <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center justify-between gap-4 md:gap-8 border-b border-slate-800 bg-[#0B0E17]/95 backdrop-blur-md px-4 md:px-6">
      {/* Zone 1: Brand wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('bench')}
        className="whitespace-nowrap shrink-0 text-base font-semibold tracking-tight text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 rounded-sm"
      >
        NanoScope
      </button>

      {/* Zone 2: Clean single-line navigation links */}
      <nav
        className="hidden md:flex items-center gap-6 overflow-x-auto"
        aria-label="Primary workspaces"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative whitespace-nowrap shrink-0 py-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
                isActive ? 'text-cyan-400' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-cyan-400"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action button */}
      <div className="shrink-0">
        {isConnected ? (
          <button
            type="button"
            onClick={onDisconnectAll}
            className="inline-flex min-h-[36px] md:min-h-0 items-center gap-2 whitespace-nowrap shrink-0 rounded-md border border-amber-500/40 bg-amber-500/10 px-3.5 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
          >
            <Unplug className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{bleConnected ? 'Disconnect BLE' : 'Disconnect USB'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenConnect}
            disabled={hardwareConnecting}
            className="inline-flex min-h-[36px] md:min-h-0 items-center gap-2 whitespace-nowrap shrink-0 rounded-md bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
          >
            <Usb className="h-3.5 w-3.5" aria-hidden="true" />
            <Bluetooth className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{hardwareConnecting ? 'Connecting...' : 'Connect'}</span>
          </button>
        )}
      </div>
    </header>
  );
};
