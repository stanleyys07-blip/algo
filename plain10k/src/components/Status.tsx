import { CircleAlert, LoaderCircle } from "lucide-react";

export function ProgressNote({ message }: { message: string }) {
  return (
    <div role="status" className="flex items-start gap-3 rounded-xl bg-blush p-5">
      <LoaderCircle size={20} aria-hidden className="mt-0.5 shrink-0 text-claret motion-safe:animate-spin" />
      <div>
        <p className="font-medium">{message}</p>
        <p className="mt-1 text-sm text-muted">A new company can take a few minutes. After that it opens right away.</p>
      </div>
    </div>
  );
}

export function ErrorNote({ message }: { message: string }) {
  return (
    <p role="alert" className="flex items-start gap-3 rounded-xl border border-hairline bg-panel p-5">
      <CircleAlert size={20} aria-hidden className="mt-0.5 shrink-0 text-crimson" />
      {message}
    </p>
  );
}
