import { useRef, useState, useCallback, useEffect } from 'react';
import Webcam from 'react-webcam';
import { Camera, Loader2, Scan, Wifi, WifiOff, Play, Pause, Zap, ZapOff, ImagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { setTorch } from '@/lib/torch';
import { useIsMobile } from '@/hooks/use-mobile';

interface WebcamCaptureProps {
  onCapture: (imageSrc: string) => void;
  isAnalyzing: boolean;
}

const WebcamCapture = ({ onCapture, isAnalyzing }: WebcamCaptureProps) => {
  const webcamRef = useRef<Webcam>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const isMobile = useIsMobile();
  const [scanCount, setScanCount] = useState(0);
  const [isPaused, setIsPaused] = useState(true);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(isMobile ? 'environment' : 'user');
  const [camKey, setCamKey] = useState(0);
  const [torchOn, setTorchOn] = useState(false);
  const [torchAvailable, setTorchAvailable] = useState(false);

  const toggleTorch = async () => {
    const stream = (webcamRef.current?.stream as MediaStream | null) ?? null;
    const ok = await setTorch(stream, !torchOn);
    if (ok) {
      setTorchOn(v => !v);
    } else {
      toast.message('Tu dispositivo no soporta flash desde el navegador. En la app nativa funcionará.');
      setTorchAvailable(false);
    }
  };


  const handleUserMedia = useCallback(() => {
    setHasPermission(true);
    toast.success('Cámara conectada');
    // Detect torch capability on the active track
    setTimeout(() => {
      const stream = webcamRef.current?.stream as MediaStream | undefined;
      const track = stream?.getVideoTracks?.()[0];
      const caps = (track?.getCapabilities?.() as MediaTrackCapabilities & { torch?: boolean }) ?? {};
      setTorchAvailable(Boolean(caps.torch));
    }, 500);
  }, []);

  const handleUserMediaError = useCallback((err: string | DOMException) => {
    console.error('Camera error:', err);
    const msg = typeof err === 'string' ? err : err?.name ?? '';
    // If environment camera fails, try user camera as fallback
    if (facingMode === 'environment' && msg !== 'NotFoundError' && msg !== 'DevicesNotFoundError') {
      toast.message('Cámara trasera no disponible, usando frontal');
      setFacingMode('user');
      setCamKey(k => k + 1);
      return;
    }
    setHasPermission(false);
    if (msg === 'NotFoundError' || msg === 'DevicesNotFoundError') {
      toast.message('Este dispositivo no tiene cámara. Puedes subir una foto desde la galería.');
    } else {
      toast.error('No se pudo acceder a la cámara. Verifica los permisos del navegador.');
    }
  }, [facingMode]);

  const switchCamera = () => {
    setFacingMode(f => (f === 'environment' ? 'user' : 'environment'));
    setHasPermission(null);
    setCamKey(k => k + 1);
  };

  const capture = useCallback(() => {
    const imageSrc = webcamRef.current?.getScreenshot();
    if (imageSrc) {
      setScanCount(prev => prev + 1);
      onCapture(imageSrc);
    }
  }, [onCapture]);

  const handleFileUpload = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error('Selecciona un archivo de imagen válido');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      // Resize to max 1280px to keep payload small
      const img = new Image();
      img.onload = () => {
        const maxDim = 1280;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) { onCapture(dataUrl); return; }
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', 0.85);
        setScanCount(prev => prev + 1);
        setIsPaused(true);
        onCapture(compressed);
        toast.success('Imagen cargada, analizando...');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }, [onCapture]);

  // Auto-scan only when not paused
  useEffect(() => {
    if (hasPermission && !isAnalyzing && !isPaused) {
      const timeout = setTimeout(() => {
        capture();
      }, 2500);
      return () => clearTimeout(timeout);
    }
  }, [hasPermission, isAnalyzing, capture, scanCount, isPaused]);

  return (
    <div className="relative rounded-2xl overflow-hidden bg-black shadow-card group">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileUpload(f);
          e.target.value = '';
        }}
      />
      {/* Live indicator */}
      {hasPermission && (
        <div className="absolute top-3 left-3 z-20 flex items-center gap-2">
          <div className="flex items-center gap-1.5 bg-black/60 backdrop-blur-md text-white px-3 py-1.5 rounded-full text-xs font-medium">
            <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
            EN VIVO
          </div>
          {isAnalyzing ? (
            <div className="flex items-center gap-1.5 bg-accent/90 backdrop-blur-md text-accent-foreground px-3 py-1.5 rounded-full text-xs font-bold">
              <Loader2 className="w-3 h-3 animate-spin" />
              ANALIZANDO...
            </div>
          ) : isPaused ? (
            <div className="flex items-center gap-1.5 bg-muted/80 backdrop-blur-md text-muted-foreground px-3 py-1.5 rounded-full text-xs font-medium">
              <Pause className="w-3 h-3" />
              PAUSADO
            </div>
          ) : (
            <div className="flex items-center gap-1.5 bg-primary/80 backdrop-blur-md text-primary-foreground px-3 py-1.5 rounded-full text-xs font-medium">
              <Scan className="w-3 h-3" />
              AUTO-SCAN
            </div>
          )}
        </div>
      )}

      {/* Scan count */}
      {hasPermission && scanCount > 0 && (
        <div className="absolute top-3 right-3 z-20 bg-black/60 backdrop-blur-md text-white px-3 py-1.5 rounded-full text-xs font-medium">
          {scanCount} escaneos
        </div>
      )}

      {/* Scanning overlay animation */}
      {hasPermission && !isAnalyzing && !isPaused && (
        <div className="absolute inset-0 z-10 pointer-events-none">
          <div className="absolute inset-6 border-2 border-accent/40 rounded-xl" />
          {/* Scanning line */}
          <div className="absolute left-6 right-6 h-0.5 bg-gradient-to-r from-transparent via-accent to-transparent animate-scan-line" />
          {/* Corner markers */}
          <div className="absolute top-6 left-6 w-6 h-6 border-t-3 border-l-3 border-accent rounded-tl-lg" />
          <div className="absolute top-6 right-6 w-6 h-6 border-t-3 border-r-3 border-accent rounded-tr-lg" />
          <div className="absolute bottom-6 left-6 w-6 h-6 border-b-3 border-l-3 border-accent rounded-bl-lg" />
          <div className="absolute bottom-6 right-6 w-6 h-6 border-b-3 border-r-3 border-accent rounded-br-lg" />
        </div>
      )}

      {/* Analyzing overlay */}
      {isAnalyzing && (
        <div className="absolute inset-0 z-20 bg-black/30 backdrop-blur-[2px] flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <div className="relative">
              <div className="w-16 h-16 rounded-full border-4 border-accent/30 border-t-accent animate-spin" />
              <Scan className="w-6 h-6 text-white absolute inset-0 m-auto" />
            </div>
            <span className="text-white text-sm font-semibold bg-black/40 backdrop-blur-sm px-4 py-1.5 rounded-full">
              Procesando con IA...
            </span>
          </div>
        </div>
      )}

      <div className="relative aspect-video">
        {hasPermission === false ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-muted">
            <WifiOff className="w-16 h-16 mb-4 text-muted-foreground" />
            <p className="text-lg font-semibold mb-2">Cámara no disponible</p>
            <p className="text-sm text-muted-foreground">
              Este dispositivo no tiene cámara o no se dio permiso. Sube una foto desde la galería para analizarla.
            </p>
          </div>
        ) : hasPermission === null ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-muted">
            <Camera className="w-16 h-16 mb-4 text-muted-foreground animate-pulse" />
            <p className="text-lg font-semibold mb-2">Conectando cámara...</p>
            <p className="text-sm text-muted-foreground">
              Acepta los permisos de la cámara para comenzar
            </p>
          </div>
        ) : null}
        <Webcam
          key={camKey}
          ref={webcamRef}
          audio={false}
          muted
          playsInline
          mirrored={facingMode === 'user'}
          screenshotFormat="image/jpeg"
          screenshotQuality={0.85}
          forceScreenshotSourceSize
          className={`absolute inset-0 w-full h-full object-cover ${hasPermission ? '' : 'invisible'}`}
          onUserMedia={handleUserMedia}
          onUserMediaError={handleUserMediaError}
          videoConstraints={{
            width: { ideal: 1280 },
            height: { ideal: 720 },
            facingMode: { ideal: facingMode },
          }}
        />
      </div>

      {/* Bottom status bar */}
      {hasPermission && (
        <div className="absolute bottom-0 left-0 right-0 z-20 bg-gradient-to-t from-black/70 to-transparent p-4">
          <div className="flex items-center justify-center gap-3">
            <Button
              size="sm"
              variant={isPaused ? "default" : "secondary"}
              className="rounded-full px-4 gap-2"
              onClick={() => setIsPaused(prev => !prev)}
              disabled={isAnalyzing}
            >
              {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              {isPaused ? 'Iniciar escaneo' : 'Pausar'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="rounded-full px-3 gap-1.5"
              onClick={switchCamera}
              disabled={isAnalyzing}
              title="Cambiar cámara"
            >
              <Camera className="w-4 h-4" />
              {facingMode === 'environment' ? 'Trasera' : 'Frontal'}
            </Button>
            {torchAvailable && (
              <Button
                size="sm"
                variant={torchOn ? 'default' : 'secondary'}
                className="rounded-full px-3 gap-1.5"
                onClick={toggleTorch}
                disabled={isAnalyzing}
                title="Flash"
              >
                {torchOn ? <Zap className="w-4 h-4" /> : <ZapOff className="w-4 h-4" />}
                Flash
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              className="rounded-full px-3 gap-1.5"
              onClick={() => fileInputRef.current?.click()}
              disabled={isAnalyzing}
              title="Subir desde galería"
            >
              <ImagePlus className="w-4 h-4" />
              Galería
            </Button>
          </div>
        </div>
      )}

      {/* Fallback when camera not available: allow gallery upload */}
      {hasPermission === false && (
        <div className="absolute bottom-4 left-0 right-0 z-30 flex justify-center">
          <Button
            size="sm"
            variant="default"
            className="rounded-full px-4 gap-2"
            onClick={() => fileInputRef.current?.click()}
            disabled={isAnalyzing}
          >
            <ImagePlus className="w-4 h-4" />
            Subir foto desde galería
          </Button>
        </div>
      )}
    </div>
  );
};

export default WebcamCapture;
