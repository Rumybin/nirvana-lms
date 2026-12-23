import { useMutation } from "@tanstack/react-query"
import { QRCodeSVG } from "qrcode.react"
import { useEffect } from "react"

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api"

export function QRCode({ value }: { value: string }) {
  return (
    <div className="mx-auto w-fit rounded-2xl border bg-white p-4">
      <QRCodeSVG value={value} size={208} fgColor="#2a1015" title="QR code" />
    </div>
  )
}

/** Moves the same person to a phone with a link that works once. */
export function PhoneLink({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { mutate, data, error } = useMutation({ mutationFn: () => api<{ path: string }>("/me/link", "POST", {}) })
  useEffect(() => {
    if (open) mutate()
  }, [open, mutate])
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Continue on your phone</DialogTitle>
          <DialogDescription>Scan this with your camera. The link works once and stops after 10 minutes.</DialogDescription>
        </DialogHeader>
        {data ? (
          <QRCode value={location.origin + data.path} />
        ) : (
          <div className="grid h-60 place-items-center text-sm text-muted-foreground">{error ? error.message : <Spinner className="size-6" />}</div>
        )}
      </DialogContent>
    </Dialog>
  )
}
