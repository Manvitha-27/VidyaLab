import React, {useEffect, useRef, useState} from 'react';
import {Camera, Upload, X} from 'lucide-react';
import type {AttachmentPayload} from '../types/app';

interface CameraModalProps {
  onCapture: (attachment: AttachmentPayload) => void;
  onFallbackUpload: () => void;
  onClose: () => void;
}

export const CameraModal: React.FC<CameraModalProps> = ({
  onCapture,
  onFallbackUpload,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('Live camera is unavailable in this browser. Choose a photo from your device instead.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {facingMode: 'environment'},
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setReady(true);
        }
      } catch {
        if (active) {
          setError('Camera permission was denied or no webcam was found.');
        }
      }
    }

    void startCamera();

    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    };
  }, []);

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    onCapture({
      kind: 'image',
      name: `camera_photo_${Date.now()}.jpg`,
      mimeType: 'image/jpeg',
      base64Data: dataUrl,
      previewUrl: dataUrl,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Capture photo"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] shadow-xl animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border)]">
          <h2 className="font-display text-base font-bold text-[var(--ink)]">Camera</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera"
            className="p-1.5 rounded-[var(--radius-btn)] text-[var(--ink-soft)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="bg-slate-950 aspect-[4/3] w-full flex items-center justify-center relative overflow-hidden">
          {error ? (
            <div className="p-6 text-center space-y-4">
              <p className="text-sm text-slate-300 leading-relaxed">{error}</p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onFallbackUpload();
                }}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-semibold rounded-[var(--radius-btn)] cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                <span>Choose Photo</span>
              </button>
            </div>
          ) : (
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          )}
        </div>

        {!error && (
          <div className="px-5 py-4 flex items-center justify-center gap-3">
            <button
              type="button"
              disabled={!ready}
              onClick={handleSnap}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold rounded-[var(--radius-btn)] cursor-pointer disabled:opacity-40 transition-colors"
            >
              <Camera className="h-4 w-4" />
              <span>Capture Photo</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
