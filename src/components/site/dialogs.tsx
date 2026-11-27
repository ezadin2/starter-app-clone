import { useEffect, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export interface ConfirmOptions { title?: string; confirmLabel?: string; cancelLabel?: string; destructive?: boolean }
export interface PromptOptions extends ConfirmOptions { multiline?: boolean; placeholder?: string; maxLength?: number; required?: boolean }

type Req =
  | { kind: "confirm"; message: string; opts: ConfirmOptions; resolve: (v: boolean) => void }
  | { kind: "prompt"; message: string; initial: string; opts: PromptOptions; resolve: (v: string | null) => void };

let push: ((r: Req) => void) | null = null;

/** In-app replacement for window.confirm. */
export function confirmDialog(message: string, opts: ConfirmOptions = {}): Promise<boolean> {
  return new Promise((resolve) => (push ? push({ kind: "confirm", message, opts, resolve }) : resolve(false)));
}

/** In-app replacement for window.prompt. Resolves null when cancelled. */
export function promptDialog(message: string, initial = "", opts: PromptOptions = {}): Promise<string | null> {
  return new Promise((resolve) => (push ? push({ kind: "prompt", message, initial, opts, resolve }) : resolve(null)));
}

export function DialogHost() {
  const [req, setReq] = useState<Req | null>(null);
  const [text, setText] = useState("");
  useEffect(() => {
    push = (r) => { setText(r.kind === "prompt" ? r.initial : ""); setReq(r); };
    return () => { push = null; };
  }, []);
  const close = (ok: boolean) => {
    if (!req) return;
    if (req.kind === "confirm") req.resolve(ok);
    else req.resolve(ok ? text : null);
    setReq(null);
  };
  const opts = req?.opts ?? {};
  const prompt = req?.kind === "prompt" ? req : null;
  const max = prompt?.opts.maxLength;
  const invalid = !!prompt && ((prompt.opts.required && !text) || (max !== undefined && text.length > max));
  if (prompt) return (
    <Dialog open onOpenChange={(open) => { if (!open) close(false); }}>
      <DialogContent className={cn(prompt.opts.multiline && "sm:max-w-3xl")}>
        <form className="grid min-w-0 gap-4" onSubmit={(event) => { event.preventDefault(); if (!invalid) close(true); }}>
          <DialogHeader className="pr-5">
            <DialogTitle>{opts.title ?? "Add details"}</DialogTitle>
            <DialogDescription>{prompt.message}</DialogDescription>
          </DialogHeader>
          <div className="min-w-0 space-y-1.5">
            <Textarea autoFocus value={text} onChange={(event) => setText(event.target.value)}
              rows={prompt.opts.multiline ? 14 : 3} placeholder={prompt.opts.placeholder}
              aria-label={opts.title ?? prompt.message}
              className={cn("max-h-[50dvh] resize-y", prompt.opts.multiline && "font-mono text-xs leading-relaxed")} />
            {max !== undefined && <p className={cn("text-right text-xs", text.length > max ? "text-destructive" : "text-muted-foreground")}>{text.length.toLocaleString()} / {max.toLocaleString()}</p>}
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => close(false)}>{opts.cancelLabel ?? "Cancel"}</Button>
            <Button type="submit" variant={opts.destructive ? "destructive" : "default"} disabled={invalid}>{opts.confirmLabel ?? "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
  return (
    <AlertDialog open={req !== null} onOpenChange={(o) => { if (!o) close(false); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{opts.title ?? (req?.kind === "confirm" ? "Please confirm" : "Add details")}</AlertDialogTitle>
          <AlertDialogDescription>{req?.message}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => close(false)}>{opts.cancelLabel ?? "Cancel"}</AlertDialogCancel>
          <AlertDialogAction disabled={invalid} onClick={() => close(true)} className={cn(opts.destructive && buttonVariants({ variant: "destructive" }))}>
            {opts.confirmLabel ?? (req?.kind === "confirm" ? "Confirm" : "Save")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
