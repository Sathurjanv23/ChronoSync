'use client';

import * as React from 'react';
import { Button } from './button';
import { Dialog } from './dialog';

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'default' | 'destructive' | 'warning';
  isPending?: boolean;
  onConfirm: () => void;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'default',
  isPending = false,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title} maxWidthClass="max-w-md">
      <p className="text-sm leading-relaxed text-slate-600">{description}</p>
      <div className="mt-5 flex justify-end gap-2.5">
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
          {cancelLabel}
        </Button>
        <Button variant={variant} onClick={onConfirm} disabled={isPending}>
          {isPending ? 'Processing...' : confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}
