import { Check, Copy, Link2, Send, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { appUrl } from "@/lib/app-url";
import "@/styles/share-event-fixes.css";

export type SharePreview = {
  /** Rubrik i förhandsvisningen, t.ex. "Vi borde göra något! 👀" */
  tagline: string;
  title: string;
  emoji: string;
  gradient?: string | undefined;
  /** Rad under titeln, t.ex. "Fredag 20:00 · Kungsan" */
  meta?: string | undefined;
  /** Uppmaning i förhandsvisningen */
  cta: string;
  /** Absolut URL som kopieras/delas */
  url: string;
  /** Kort URL som visas, t.ex. HANDER.APP/PLAN/AB72KQ */
  displayUrl: string;
  /** Text som följer med vid systemdelning */
  shareText: string;
  /** Valfri bild (t.ex. eventets omslag) i förhandsvisningen */
  image?: string | undefined;
};

/**
 * Delningsark: förhandsvisning av länken som den ser ut i gruppchatten,
 * plus Kopiera länk och telefonens vanliga delningsfunktion.
 */
export function ShareSheet({
  open,
  onClose,
  preview,
}: {
  open: boolean;
  onClose: () => void;
  preview: SharePreview;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) setCopied(false);
  }, [open]);

  // Esc stänger delningen, samma regel som för övriga lager.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const prettyUrl = preview.displayUrl
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");

  const copy = () => {
    navigator.clipboard?.writeText(preview.url);
    setCopied(true);
    toast.success("Länken är kopierad – klistra in i gruppchatten!");
  };

  const shareNative = () => {
    if (typeof navigator !== "undefined" && navigator.share) {
      void navigator
        .share({ title: preview.title, text: preview.shareText, url: preview.url })
        .catch(() => undefined);
      return;
    }
    copy();
  };

  return (
    <div
      className="share-sheet-root"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-sheet-title"
    >
      <button
        type="button"
        aria-label="Stäng delning"
        className="share-sheet-backdrop"
        onClick={onClose}
      />
      <div className="share-sheet-panel">
        <header className="share-sheet-head">
          <div className="share-sheet-brand">
            <img src="/tagalong-mark.png" alt="" />
            <div className="min-w-0">
              <p className="share-sheet-brand-name">Tagalong</p>
              <p className="share-sheet-brand-sub">Dela eventet</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Stäng delning"
            onClick={onClose}
            className="share-sheet-close"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Förhandsvisning – så här ser länken ut i gruppchatten. */}
        <div className="share-sheet-card">
          {preview.image ? (
            <img src={preview.image} alt="" className="share-sheet-image" loading="lazy" />
          ) : (
            <div
              className="share-sheet-banner"
              style={{ background: preview.gradient ?? "var(--accent)" }}
            >
              <span aria-hidden>{preview.emoji}</span>
            </div>
          )}
          <div className="share-sheet-card-body">
            <p className="share-sheet-tagline">{preview.tagline}</p>
            <h2 id="share-sheet-title" className="share-sheet-title">
              {preview.title}
            </h2>
            {preview.meta ? <p className="share-sheet-meta">{preview.meta}</p> : null}
            <div className="share-sheet-link">
              <Link2 className="h-4 w-4" aria-hidden />
              <span title={preview.displayUrl}>{prettyUrl}</span>
            </div>
            <p className="share-sheet-cta">{preview.cta}</p>
          </div>
        </div>

        <div className="share-sheet-actions">
          <button type="button" onClick={copy} className="share-sheet-btn share-sheet-btn--ghost">
            {copied ? <Check className="h-4 w-4 text-primary" /> : <Copy className="h-4 w-4" />}
            {copied ? "Kopierad!" : "Kopiera länk"}
          </button>
          <button
            type="button"
            onClick={shareNative}
            className="share-sheet-btn share-sheet-btn--primary"
          >
            <Send className="h-4 w-4" /> Dela via…
          </button>
        </div>
        <p className="share-sheet-foot">
          Mottagaren öppnar länken direkt – ingen app eller inloggning behövs.
        </p>
      </div>
    </div>
  );
}

/** Absolut URL till appen (miljövariabel i produktion, aktuell origin i dev). */
export function absoluteUrl(path: string): string {
  return appUrl(path);
}
