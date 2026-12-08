"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

interface ReceiptUploadProps {
  file: File | null;
  onChange: (file: File | null) => void;
  disabled?: boolean;
}

/**
 * Picks the transfer receipt (JPG/PNG/WEBP/PDF, max 10 MB) with a preview.
 * Only a client-side convenience: the API re-checks size and reads the real
 * file type from the bytes.
 */
export function ReceiptUpload({ file, onChange, disabled }: ReceiptUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const previewUrl = useMemo(
    () => (file && file.type.startsWith("image/") ? URL.createObjectURL(file) : null),
    [file]
  );
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handle(next: File | undefined) {
    setError(null);
    if (!next) return;
    if (next.size > MAX_RECEIPT_BYTES) {
      setError("El archivo pesa más de 10 MB.");
      return;
    }
    if (!ACCEPT.split(",").includes(next.type)) {
      setError("Sube una imagen JPG, PNG, WEBP o un PDF.");
      return;
    }
    onChange(next);
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium uppercase tracking-[0.16em] text-ink-muted">
        Comprobante de transferencia
      </span>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        disabled={disabled}
        className="sr-only"
        id="receipt"
        onChange={(e) => handle(e.target.files?.[0])}
      />
      <label
        htmlFor="receipt"
        className="flex min-h-[54px] cursor-pointer items-center justify-between gap-3 border border-dashed border-sand bg-paper px-4 py-3 text-sm text-ink hover:border-ink"
      >
        <span className="truncate">
          {file ? file.name : "Elegir archivo (JPG, PNG, WEBP o PDF · máx. 10 MB)"}
        </span>
        {file && (
          <button
            type="button"
            className="text-xs uppercase tracking-[0.16em] text-velvet"
            onClick={(e) => {
              e.preventDefault();
              onChange(null);
              if (inputRef.current) inputRef.current.value = "";
            }}
          >
            Quitar
          </button>
        )}
      </label>
      {previewUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- local blob preview
        <img src={previewUrl} alt="Vista previa del comprobante" className="max-h-64 w-auto self-start border border-sand object-contain" />
      )}
      {error && <p className="text-xs text-velvet">{error}</p>}
    </div>
  );
}
