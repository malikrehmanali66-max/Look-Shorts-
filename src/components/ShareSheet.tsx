import { Check, Link2, X } from 'lucide-react';
import { useState } from 'react';
import { ShortItem } from '../types';

export type ShareTarget = 'whatsapp' | 'facebook' | 'copy';

function WhatsAppGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor" aria-hidden="true">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.15h-.01a8.23 8.23 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.23 8.25-8.23 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.41 5.82c0 4.54-3.7 8.23-8.23 8.23Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.01-.38.11-.51.11-.11.25-.29.37-.43.13-.15.17-.25.25-.42.08-.16.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.15-1.18-.06-.1-.23-.16-.48-.29Z" />
    </svg>
  );
}

function FacebookGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor" aria-hidden="true">
      <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.85c0-2.52 1.49-3.91 3.78-3.91 1.09 0 2.24.2 2.24.2v2.47h-1.26c-1.24 0-1.63.78-1.63 1.57v1.88h2.78l-.44 2.91h-2.34V22c4.78-.76 8.43-4.92 8.43-9.94Z" />
    </svg>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to legacy copy
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export function ShareSheet({
  short,
  shareUrl,
  onShared,
  onClose,
}: {
  short: ShortItem;
  shareUrl: string;
  onShared: (target: ShareTarget) => void;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const shareText = `${short.title} — watch @${short.authorHandle} on Look Shorts`;

  const openExternal = (target: 'whatsapp' | 'facebook') => {
    const url =
      target === 'whatsapp'
        ? `https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`
        : `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    onShared(target);
    onClose();
  };

  const handleCopy = async () => {
    const ok = await copyText(shareUrl);
    if (ok) {
      setCopied(true);
      onShared('copy');
      window.setTimeout(onClose, 700);
    }
  };

  const options = [
    {
      id: 'whatsapp' as const,
      label: 'WhatsApp',
      icon: <WhatsAppGlyph />,
      tone: 'bg-[#25D366] text-white',
      onClick: () => openExternal('whatsapp'),
    },
    {
      id: 'facebook' as const,
      label: 'Facebook',
      icon: <FacebookGlyph />,
      tone: 'bg-[#1877F2] text-white',
      onClick: () => openExternal('facebook'),
    },
    {
      id: 'copy' as const,
      label: copied ? 'Copied' : 'Copy Link',
      icon: copied ? <Check className="w-6 h-6" /> : <Link2 className="w-6 h-6" />,
      tone: 'bg-zinc-800 text-white',
      onClick: () => void handleCopy(),
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/70 backdrop-blur-sm p-0 md:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share short"
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-sm rounded-t-3xl md:rounded-2xl bg-[#111216] border border-white/10 p-6 pb-8 space-y-5"
      >
        <div className="md:hidden -mt-3 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-zinc-700" />
        </div>

        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h3 className="text-base font-bold text-white">Share to</h3>
            <p className="text-xs text-zinc-400 truncate">{short.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share options"
            className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3">
          {options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={opt.onClick}
              className="min-h-[88px] rounded-xl flex flex-col items-center justify-center gap-2 hover:bg-white/5 transition-colors"
            >
              <span className={`w-12 h-12 rounded-full flex items-center justify-center ${opt.tone}`}>
                {opt.icon}
              </span>
              <span className="text-xs font-medium text-zinc-200">{opt.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
