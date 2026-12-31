import React, { useCallback, useRef, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/**
 * Asks before anything that can open or close a real trade.
 * const [confirmTrade, confirmDialog] = useTradeConfirm();
 * if (!(await confirmTrade({ title, description, confirmLabel }))) return;
 * Render {confirmDialog} once in the component. Escape or Go back means no.
 */
export default function useTradeConfirm() {
  const [ask, setAsk] = useState(null);
  const resolveRef = useRef(null);

  const settle = useCallback((answer) => {
    resolveRef.current?.(answer);
    resolveRef.current = null;
    setAsk(null);
  }, []);

  const confirmTrade = useCallback((question) => new Promise((resolve) => {
    resolveRef.current?.(false);
    resolveRef.current = resolve;
    setAsk(question);
  }), []);

  const dialog = (
    <AlertDialog open={!!ask} onOpenChange={(open) => { if (!open) settle(false); }}>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-sm rounded-2xl border-[#F5C542]/50">
        <AlertDialogHeader>
          <AlertDialogTitle>{ask?.title}</AlertDialogTitle>
          <AlertDialogDescription className="text-sm leading-relaxed text-white/85">{ask?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-3 sm:gap-0">
          <AlertDialogCancel className="min-h-12 mt-0">Go back</AlertDialogCancel>
          <AlertDialogAction className="min-h-12 bg-red-600 text-white hover:bg-red-500" onClick={() => settle(true)}>
            {ask?.confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return [confirmTrade, dialog];
}
