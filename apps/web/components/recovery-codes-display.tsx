"use client";

import { useState } from "react";
import { X, Copy, Check, Download, AlertTriangle } from "lucide-react";

interface RecoveryCodesDisplayProps {
  codes: string[];
  onClose: () => void;
  onCopied?: () => void;
}

export default function RecoveryCodesDisplay({
  codes,
  onClose,
  onCopied,
}: RecoveryCodesDisplayProps) {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [allCopied, setAllCopied] = useState(false);

  const copyToClipboard = async (text: string, index: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIndex(index);
      setTimeout(() => setCopiedIndex(null), 2000);
      onCopied?.();
    } catch {
      // Fallback for older browsers
      const textarea = document.createElement("textarea");
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopiedIndex(index);
      setTimeout(() => setCopiedIndex(null), 2000);
      onCopied?.();
    }
  };

  const copyAll = async () => {
    const allCodes = codes.join("\n");
    try {
      await navigator.clipboard.writeText(allCodes);
      setAllCopied(true);
      setTimeout(() => setAllCopied(false), 2000);
      onCopied?.();
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = allCodes;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setAllCopied(true);
      setTimeout(() => setAllCopied(false), 2000);
      onCopied?.();
    }
  };

  const downloadCodes = () => {
    const content = codes.join("\n");
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "manga-shelf-recovery-codes.txt";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="recovery-title">
      <div className="w-full max-w-md bg-card rounded-2xl border border-border shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 id="recovery-title" className="text-lg font-semibold text-foreground">
            Códigos de recuperação
          </h2>
          <button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-colors" aria-label="Fechar">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1">
          <div className="mb-4 p-3 bg-amber-500/10 border border-amber-500 rounded-lg">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-amber-500">
                <p className="font-medium">Importante: Guarde estes códigos em local seguro!</p>
                <p className="mt-1">Estes códigos são exibidos <strong>apenas uma vez</strong>. Cada código pode ser usado uma única vez para acessar sua conta se você perder o acesso ao autenticador.</p>
              </div>
            </div>
          </div>

          <div className="flex gap-2 mb-4">
            <button onClick={copyAll} disabled={allCopied} className="flex-1 flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-foreground bg-secondary rounded-lg hover:bg-secondary/80 transition-colors disabled:opacity-70">
              {allCopied ? (
                <>
                  <Check className="w-4 h-4 text-green-500" />
                  Copiado!
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  Copiar todos
                </>
              )}
            </button>
            <button onClick={downloadCodes} className="flex-1 flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-foreground bg-secondary rounded-lg hover:bg-secondary/80 transition-colors">
              <Download className="w-4 h-4" />
              Baixar .txt
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 max-h-96 overflow-y-auto">
            {codes.map((code, index) => (
              <div key={index} className="relative group">
                <button
                  onClick={() => copyToClipboard(code, index)}
                  disabled={copiedIndex === index}
                  className="w-full p-3 bg-background border border-border rounded-lg hover:border-primary/50 transition-colors text-left disabled:opacity-70"
                >
                  <code className="font-mono text-sm tracking-wide text-foreground break-all">
                    {code}
                  </code>
                  {copiedIndex === index && (
                    <div className="absolute inset-0 bg-green-500/10 border border-green-500 rounded-lg flex items-center justify-center">
                      <Check className="w-5 h-5 text-green-500" />
                    </div>
                  )}
                </button>
                <span className="absolute -top-2 -right-2 text-xs text-muted-foreground bg-background px-1">#{index + 1}</span>
              </div>
            ))}
          </div>

          <p className="mt-4 text-xs text-center text-muted-foreground">
            {codes.length} códigos de recuperação gerados. Cada código é de uso único.
          </p>
        </div>

        <div className="p-4 border-t border-border">
          <button onClick={onClose} className="w-full py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-white bg-primary hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary transition-colors">
            Entendi, salvei os códigos
          </button>
        </div>
      </div>
    </div>
  );
}