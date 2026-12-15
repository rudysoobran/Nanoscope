import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Circle, Download, Square, Trash2 } from 'lucide-react';
import { SerialLogEntry } from '../types/instrument';

interface SerialConsoleDrawerProps {
  logs: SerialLogEntry[];
  recording: boolean;
  recordedCount: number;
  onToggleRecording: () => void;
  onDownloadRecordedCsv: () => void;
  onClearLogs: () => void;
}

export const SerialConsoleDrawer: React.FC<SerialConsoleDrawerProps> = ({
  logs,
  recording,
  recordedCount,
  onToggleRecording,
  onDownloadRecordedCsv,
  onClearLogs,
}) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="border-t border-slate-800 bg-[#0B0E17]">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2">
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-slate-100"
        >
          {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          <span>ADC Stream & Data Logger</span>
          <span className="font-mono text-[11px] text-slate-500">
            · {logs.length} recent frames
          </span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleRecording}
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
              recording
                ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {recording ? (
              <>
                <Square className="h-3 w-3 fill-current" />
                <span>Stop Log ({recordedCount})</span>
              </>
            ) : (
              <>
                <Circle className="h-3 w-3 fill-rose-500 text-rose-500" />
                <span>Record CSV</span>
              </>
            )}
          </button>

          {recordedCount > 0 && (
            <button
              type="button"
              onClick={onDownloadRecordedCsv}
              className="inline-flex items-center gap-1.5 rounded border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export {recordedCount} rows</span>
            </button>
          )}

          {expanded && (
            <button
              type="button"
              onClick={onClearLogs}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-400 hover:text-slate-200"
              title="Clear console frames"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="max-h-44 overflow-y-auto border-t border-slate-800/80 bg-[#06080D] px-4 py-2 font-mono text-xs">
          {logs.length === 0 ? (
            <div className="py-4 text-center text-slate-500">No ADC frames captured yet.</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="py-1 pr-4">Time</th>
                  <th className="py-1 pr-4">A0 Raw</th>
                  <th className="py-1 pr-4">CH1 Volts</th>
                  <th className="py-1 pr-4">A1 Raw</th>
                  <th className="py-1">CH2 Volts</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((entry) => (
                  <tr key={entry.id} className="border-b border-slate-900/80 text-slate-300">
                    <td className="py-1 pr-4 text-slate-500">{entry.timestamp}</td>
                    <td className="py-1 pr-4">{entry.rawA0}</td>
                    <td className="py-1 pr-4 text-cyan-300">{entry.vA0.toFixed(3)} V</td>
                    <td className="py-1 pr-4">{entry.rawA1}</td>
                    <td className="py-1 text-amber-300">{entry.vA1.toFixed(3)} V</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};
