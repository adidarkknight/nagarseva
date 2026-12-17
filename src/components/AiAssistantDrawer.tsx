import React, { useState } from 'react';
import { Mic, Send, Sparkles, Volume2, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useI18n } from '../i18n';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  citations?: Array<{ title: string; sourceName: string; lastVerifiedAt: string }>;
  proposedAction?: {
    type: 'complaint_draft' | 'tanker_draft';
    title?: string;
    description?: string;
    categoryCode?: string;
    quantityLitres?: number;
    urgency?: 'normal' | 'urgent' | 'emergency';
  };
}

interface AiAssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  onConfirmComplaintDraft: (draft: { title?: string; description?: string; categoryCode?: string }) => void;
  onConfirmTankerDraft: (draft: { quantityLitres?: number; urgency?: 'normal' | 'urgent' | 'emergency' }) => void;
}

const TEMPLATES = [
  'Pothole near Rajwada main road',
  'Book 5000L water tanker urgently',
  'Track NS-IND-2612-A4F91B',
  'AMRUT 2.0 water connection scheme',
];

export const AiAssistantDrawer: React.FC<AiAssistantDrawerProps> = ({
  open,
  onClose,
  onConfirmComplaintDraft,
  onConfirmTankerDraft,
}) => {
  const { t, speechLocale } = useI18n();
  const [input, setInput] = useState('');
  const [speakReplies, setSpeakReplies] = useState(false);
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text: t('ai.placeholder'),
    },
  ]);

  if (!open) return null;

  const speakText = async (text: string) => {
    try {
      const tts = await apiFetch<{ audioBase64?: string; mimeType?: string; provider: string }>('/ai/tts', {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
      if (tts.audioBase64) {
        const audio = new Audio(`data:${tts.mimeType || 'audio/wav'};base64,${tts.audioBase64}`);
        audio.play().catch(() => {});
        return;
      }
    } catch {
      // fall through
    }
    if ('speechSynthesis' in window) {
      const utter = new SpeechSynthesisUtterance(text.slice(0, 260));
      utter.lang = speechLocale;
      window.speechSynthesis.speak(utter);
    }
  };

  const sendMessage = async (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || loading) return;
    if (!raw) setInput('');
    setMessages((prev) => [...prev, { role: 'user', text }]);
    setLoading(true);
    try {
      const res = await apiFetch<{
        reply: string;
        citations?: ChatMessage['citations'];
        proposedAction?: ChatMessage['proposedAction'];
      }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: text }),
      });
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.reply,
          citations: res.citations,
          proposedAction: res.proposedAction,
        },
      ]);
      if (speakReplies) speakText(res.reply);
    } catch (e) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: e instanceof Error ? e.message : t('common.error_generic') },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const startDictation = () => {
    const SR =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR() as {
      lang: string;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      start: () => void;
    };
    rec.lang = speechLocale;
    rec.onresult = (ev) => {
      const txt = ev.results[0][0].transcript;
      setInput(txt);
    };
    rec.start();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex justify-end">
      <div className="w-full max-w-md h-full bg-white dark:bg-[#0f1624] border-l border-slate-200 dark:border-white/[0.08] flex flex-col shadow-2xl">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2 bg-[#0F3D5E] text-white">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-teal-300" />
            <span className="font-bold text-sm">{t('ai.title')}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSpeakReplies((v) => !v)}
              title={t('ai.voice_reply')}
              className={`min-h-9 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                speakReplies ? 'bg-teal-500 text-slate-950' : 'bg-white/15 text-white'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-w-9 min-h-9 rounded-lg bg-white/15 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5">
          {TEMPLATES.map((tpl) => (
            <button
              key={tpl}
              type="button"
              onClick={() => sendMessage(tpl)}
              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/40 text-xs font-medium cursor-pointer"
            >
              {tpl}
            </button>
          ))}
        </div>

        <div className="panel-scroll flex-1 p-4 space-y-3">
          {messages.map((m, i) => (
            <div key={i} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
              <div
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-[#0F3D5E] text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                }`}
              >
                {m.text}
              </div>

              {m.citations && m.citations.length > 0 && (
                <div className="mt-1.5 space-y-1 max-w-[88%]">
                  {m.citations.map((c, idx) => (
                    <div key={idx} className="text-[11px] text-slate-500 dark:text-slate-400">
                      {c.sourceName} · {t('civic.verified_at')} {c.lastVerifiedAt}
                    </div>
                  ))}
                </div>
              )}

              {m.proposedAction?.type === 'complaint_draft' && (
                <button
                  type="button"
                  onClick={() => {
                    onConfirmComplaintDraft({
                      title: m.proposedAction?.title,
                      description: m.proposedAction?.description,
                      categoryCode: m.proposedAction?.categoryCode,
                    });
                    onClose();
                  }}
                  className="mt-2 min-h-9 px-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer"
                >
                  {t('ai.confirm_file')}
                </button>
              )}

              {m.proposedAction?.type === 'tanker_draft' && (
                <button
                  type="button"
                  onClick={() => {
                    onConfirmTankerDraft({
                      quantityLitres: m.proposedAction?.quantityLitres,
                      urgency: m.proposedAction?.urgency,
                    });
                    onClose();
                  }}
                  className="mt-2 min-h-9 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
                >
                  {t('ai.confirm_tanker')}
                </button>
              )}
            </div>
          ))}
          {loading && <div className="text-xs text-slate-500">{t('common.loading')}</div>}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
        >
          <button
            type="button"
            onClick={startDictation}
            className="min-w-10 min-h-10 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
          >
            <Mic className="w-4 h-4" />
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t('ai.placeholder')}
            className="flex-1 min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          />
          <button
            type="submit"
            disabled={loading}
            className="min-h-10 px-3.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {t('ai.send')}
          </button>
        </form>
      </div>
    </div>
  );
};
