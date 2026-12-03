import { useEffect, useMemo, useState } from 'react';
import { QrCode, Download, Copy, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import QRCode from 'qrcode';

const QRShare = () => {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  // The app's own address; falls back to the current page if hosted elsewhere
  const appUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return window.location.origin;
  }, []);

  useEffect(() => {
    if (!appUrl) return;
    QRCode.toDataURL(appUrl, {
      width: 512,
      margin: 2,
      color: { dark: '#14532d', light: '#ffffff' },
    })
      .then(setDataUrl)
      .catch(() => toast.error('No se pudo generar el código QR'));
  }, [appUrl]);

  const download = () => {
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = 'agro-inteligente-qr.png';
    link.click();
    toast.success('Código QR descargado');
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      toast.success('Enlace copiado');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('No se pudo copiar el enlace');
    }
  };

  if (!dataUrl) return null;

  return (
    <div className="space-y-3">
      <div className="flex flex-col items-center gap-3">
        <div className="bg-white p-3 rounded-2xl border border-border shadow-soft">
          <img src={dataUrl} alt="Código QR de la app" className="w-40 h-40" />
        </div>
        <p className="text-xs text-muted-foreground text-center max-w-[220px]">
          Escanea con la cámara del teléfono para abrir la app al instante.
        </p>
      </div>
      <div className="flex gap-2 justify-center">
        <Button size="sm" variant="outline" className="gap-1.5" onClick={download}>
          <Download className="w-3.5 h-3.5" /> Descargar
        </Button>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={copyLink}>
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          Copiar enlace
        </Button>
      </div>
    </div>
  );
};

export default QRShare;
