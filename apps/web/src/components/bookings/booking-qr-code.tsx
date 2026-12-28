'use client';

import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { Skeleton } from '@/components/ui';

export interface BookingQrCodeProps {
  payload: string;
  bookingCode: string;
  size?: number;
}

export function BookingQrCode({ payload, bookingCode, size = 220 }: BookingQrCodeProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);

    QRCode.toDataURL(payload, {
      width: size,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#071A14',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
    };
  }, [payload, size]);

  if (failed) {
    return (
      <div className="flex h-[220px] w-[220px] items-center justify-center rounded-xl border border-border-default bg-white p-4 text-center text-xs font-medium text-slate-700">
        No se pudo generar el QR. Mostrá el código {bookingCode}.
      </div>
    );
  }

  if (!dataUrl) {
    return <Skeleton className="h-[244px] w-[244px] rounded-xl" />;
  }

  // Always render inside a white card so the QR remains crisp & scannable in both Light and Dark modes.
  return (
    <div className="inline-flex flex-col items-center rounded-2xl border border-border-default bg-white p-3.5 shadow-sm">
      <img
        src={dataUrl}
        alt={`Código QR de la reserva ${bookingCode}`}
        width={size}
        height={size}
        className="block rounded-md"
      />
      <span className="tabular-nums mt-2 text-xs font-bold tracking-wider text-[#071A14]">
        {bookingCode}
      </span>
    </div>
  );
}
