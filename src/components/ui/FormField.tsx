import type { InputHTMLAttributes, Ref } from "react";

interface FormFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  /** Short help under the field, e.g. a length limit. */
  hint?: string;
  /** Ref to the `<input>` itself (the wrapper div is what `ref` would reach). */
  inputRef?: Ref<HTMLInputElement>;
}

export function FormField({ label, error, hint, id, inputRef, ...props }: FormFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className="text-xs font-medium uppercase tracking-[0.16em] text-ink-muted"
      >
        {label}
      </label>
      <input
        id={id}
        ref={inputRef}
        className="h-[54px] w-full min-w-0 border border-sand bg-paper px-4 text-base text-ink outline-none transition-all duration-200 placeholder:text-ink-muted/60 focus:border-ink focus:shadow-[0_0_0_3px_rgba(75,21,48,0.08)] disabled:bg-cream-soft disabled:text-ink-muted"
        aria-invalid={!!error}
        {...props}
      />
      {hint && <p className="text-xs text-ink-muted">{hint}</p>}
      {error && <p className="text-xs text-velvet">{error}</p>}
    </div>
  );
}
