'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as tf from '@tensorflow/tfjs';
import * as mi from '@magenta/image';
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

type FilterKey = 'mosaic' | 'candy' | 'rain_princess' | 'the_scream' | 'udnie' | 'la_muse';

const STYLE_MAP: Record<Exclude<FilterKey, 'mosaic'>, string> = {
  candy: '/styles/candy.jpg',
  rain_princess: '/styles/rain_princess.jpg',
  the_scream: '/styles/the_scream.jpg',
  udnie: '/styles/udnie.jpg',
  la_muse: '/styles/la_muse.jpg',
};

export default function Page() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const captureRef = useRef<HTMLCanvasElement>(null);   // captured frame
  const canvasRef = useRef<HTMLCanvasElement>(null);    // processed output
  const workRef = useRef<HTMLCanvasElement>(null);      // offscreen for mosaic

  const [filter, setFilter] = useState<FilterKey>('mosaic');
  const [onlyFace, setOnlyFace] = useState(true);
  const [strength, setStrength] = useState(0.8);
  const [msg, setMsg] = useState<string>('Allow camera, frame will appear below.');
  const [hasCapture, setHasCapture] = useState(false);
  const [running, setRunning] = useState(false);

  const faceLandmarkerRef = useRef<FaceLandmarker | null>(null);
  const astnRef = useRef<mi.ArbitraryStyleTransferNetwork | null>(null);
  const styleImgsRef = useRef<Record<string, HTMLImageElement>>({});

  useEffect(() => {
    let stream: MediaStream | null = null;
    let disposed = false;

    (async () => {
      try {
        setMsg('Loading TF.js...');
        try { await tf.setBackend('webgl'); } catch {}
        await tf.ready();

        setMsg('Starting camera...');
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false
        });
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        // ensure dimensions
        const w = videoRef.current.videoWidth || 1280;
        const h = videoRef.current.videoHeight || 720;
        if (captureRef.current) { captureRef.current.width = w; captureRef.current.height = h; }
        if (canvasRef.current)  { canvasRef.current.width = w; canvasRef.current.height = h; }
        if (workRef.current)    { workRef.current.width = w; workRef.current.height = h; }

        setMsg('Loading MediaPipe Face Landmarker...');
        const filesetResolver = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm');
        faceLandmarkerRef.current = await FaceLandmarker.createFromOptions(filesetResolver, {
          baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task' },
          runningMode: 'IMAGE',
          numFaces: 1
        });

        setMsg('Loading style-transfer network...');
        const astn = new mi.ArbitraryStyleTransferNetwork();
        await astn.initialize();
        astnRef.current = astn;

        setMsg('Preloading style images...');
        await Promise.all(Object.entries(STYLE_MAP).map(async ([k, src]) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.src = src;
          await img.decode().catch(() => null);
          styleImgsRef.current[k] = img;
        }));

        if (!disposed) {
          setRunning(true);
          setMsg('Ready. Click "Capture photo", then "Process".');
        }
      } catch (e: any) {
        console.error(e);
        setMsg('Error: ' + (e?.message || String(e)));
      }
    })();

    return () => {
      disposed = true;
      setRunning(false);
      faceLandmarkerRef.current?.close();
      astnRef.current?.dispose();
      if (stream) stream.getTracks().forEach(t => t.stop());
    };
  }, []);

  function faceBoxFromLandmarks(landmarks: {x:number;y:number}[], w: number, h: number) {
    let minX = 1, minY = 1, maxX = 0, maxY = 0;
    for (const p of landmarks) { if (p.x < minX) minX = p.x; if (p.y < minY) minY = p.y; if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y; }
    const pad = 0.08;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(1, maxX + pad);
    maxY = Math.min(1, maxY + pad);
    const sx = Math.floor(minX * w), sy = Math.floor(minY * h);
    const sw = Math.min(w - sx, Math.ceil((maxX - minX) * w));
    const sh = Math.min(h - sy, Math.ceil((maxY - minY) * h));
    return { sx, sy, sw, sh };
  }

  function captureFrame() {
    if (!videoRef.current || !captureRef.current || !canvasRef.current) return;
    const v = videoRef.current;
    const cap = captureRef.current;
    const ctx = cap.getContext('2d')!;
    // ensure sizes match current video
    if (cap.width !== v.videoWidth || cap.height !== v.videoHeight) {
      cap.width = v.videoWidth; cap.height = v.videoHeight;
      canvasRef.current.width = v.videoWidth; canvasRef.current.height = v.videoHeight;
      if (workRef.current) { workRef.current.width = v.videoWidth; workRef.current.height = v.videoHeight; }
    }
    ctx.drawImage(v, 0, 0, cap.width, cap.height);
    setHasCapture(true);
    setMsg('Captured. Click "Process". You can tweak filter/strength before processing.');
  }

  async function processCapture() {
    if (!hasCapture || !captureRef.current || !canvasRef.current) return;
    const src = captureRef.current;  // canvas with captured frame
    const out = canvasRef.current;
    const octx = out.getContext('2d')!;
    const wctx = workRef.current!.getContext('2d')!;

    // base draw
    octx.clearRect(0,0,out.width,out.height);
    octx.drawImage(src, 0, 0);

    let rect: {sx:number;sy:number;sw:number;sh:number} | null = null;
    if (onlyFace && faceLandmarkerRef.current) {
      const res = faceLandmarkerRef.current.detect(src);
      if (res && res.faceLandmarks && res.faceLandmarks.length > 0) {
        rect = faceBoxFromLandmarks(res.faceLandmarks[0] as any, out.width, out.height);
      }
    }

    if (filter === 'mosaic') {
      if (onlyFace && rect) {
        const { sx, sy, sw, sh } = rect;
        const level = 0.07;
        const dw = Math.max(1, Math.floor(sw * level));
        const dh = Math.max(1, Math.floor(sh * level));
        wctx.imageSmoothingEnabled = false;
        wctx.clearRect(0,0,out.width,out.height);
        wctx.drawImage(src, sx, sy, sw, sh, sx, sy, dw, dh);
        octx.imageSmoothingEnabled = false;
        octx.drawImage(workRef.current!, sx, sy, dw, dh, sx, sy, sw, sh);
        octx.imageSmoothingEnabled = true;
      } else {
        const level = 0.06;
        const dw = Math.max(1, Math.floor(out.width * level));
        const dh = Math.max(1, Math.floor(out.height * level));
        wctx.imageSmoothingEnabled = false;
        wctx.clearRect(0,0,out.width,out.height);
        wctx.drawImage(src, 0, 0, out.width, out.height, 0, 0, dw, dh);
        octx.imageSmoothingEnabled = false;
        octx.drawImage(workRef.current!, 0, 0, dw, dh, 0, 0, out.width, out.height);
        octx.imageSmoothingEnabled = true;
      }
    } else {
      const styleImg = styleImgsRef.current[filter];
      if (!styleImg || !astnRef.current) {
        setMsg('Style model or style image not ready.');
        return;
      }
      if (onlyFace && rect) {
        const { sx, sy, sw, sh } = rect;
        const faceCanvas = document.createElement('canvas');
        faceCanvas.width = sw; faceCanvas.height = sh;
        const fctx = faceCanvas.getContext('2d')!;
        fctx.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
        const outData = await astnRef.current.stylize(faceCanvas, styleImg, strength).catch(() => null);
        if (outData) {
          const bmp = await createImageBitmap(outData);
          octx.drawImage(bmp, sx, sy);
        } else {
          setMsg('Stylization failed.');
        }
      } else {
        const outData = await astnRef.current.stylize(src, styleImg, strength).catch(() => null);
        if (outData) {
          const bmp = await createImageBitmap(outData);
          octx.drawImage(bmp, 0, 0);
        } else {
          setMsg('Stylization failed.');
        }
      }
    }

    setMsg('Processed. You can adjust settings and click Process again, or Retake photo.');
  }

  function retake() {
    setHasCapture(false);
    setMsg('Retake: preview is live. Capture again when ready.');
    // Clear processed canvas
    if (canvasRef.current) {
      const octx = canvasRef.current.getContext('2d')!;
      octx.clearRect(0,0,canvasRef.current.width, canvasRef.current.height);
    }
  }

  function downloadPNG() {
    if (!canvasRef.current) return;
    const a = document.createElement('a');
    a.download = 'stylized.png';
    a.href = canvasRef.current.toDataURL('image/png');
    a.click();
  }

  return (
    <main style={{ padding: 16, maxWidth: 1200, margin: '0 auto' }}>
      <h1 style={{ marginBottom: 8 }}>Camera Capture Face Stylizer (Next.js)</h1>
      <p style={{ marginTop: 0, opacity: 0.85 }}>{msg}</p>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 16 }}>
        <div>
          {/* Live preview */}
          {!hasCapture && (
            <div style={{ borderRadius: 12, overflow: 'hidden', background: '#111827' }}>
              <video ref={videoRef} playsInline muted style={{ width: '100%', height: 'auto', display: running ? 'block' : 'none' }} />
              {!running && <div style={{ padding: 24, textAlign: 'center', opacity: 0.7 }}>Waiting for camera…</div>}
            </div>
          )}

          {/* Captured frame canvas (hidden), processed output canvas (shown) */}
          <canvas ref={captureRef} style={{ display: 'none' }} />
          <div style={{ marginTop: 12, borderRadius: 12, overflow: 'hidden', background: '#111827' }}>
            <canvas ref={canvasRef} style={{ width: '100%', height: 'auto' }} />
          </div>
        </div>

        <div style={{ background: '#111827', borderRadius: 16, padding: 16 }}>
          <label style={{ display: 'block', marginBottom: 8 }}>Filter</label>
          <select value={filter} onChange={e => setFilter(e.target.value as FilterKey)} style={{ width: '100%', padding: 8, borderRadius: 8, background: '#0b0f19', color: '#e6e9f0', border: '1px solid #374151' }}>
            <option value="mosaic">mosaic (pixelate)</option>
            <option value="candy">candy (style)</option>
            <option value="rain_princess">rain_princess (style)</option>
            <option value="the_scream">the_scream (style)</option>
            <option value="udnie">udnie (style)</option>
            <option value="la_muse">la_muse (style)</option>
          </select>

          <div style={{ marginTop: 12 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={onlyFace} onChange={e => setOnlyFace(e.target.checked)} />
              Apply only on face
            </label>
          </div>

          {filter !== 'mosaic' && (
            <div style={{ marginTop: 12 }}>
              <label>Stylization strength: {strength.toFixed(2)}</label>
              <input type="range" min={0.1} max={1} step={0.05} value={strength} onChange={e => setStrength(parseFloat(e.target.value))} style={{ width: '100%' }} />
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 12 }}>
            <button onClick={captureFrame} style={{ padding: '10px 12px', borderRadius: 8, background: '#2563eb', border: 'none', color: 'white' }}>Capture photo</button>
            <button onClick={processCapture} disabled={!hasCapture} style={{ padding: '10px 12px', borderRadius: 8, background: hasCapture ? '#10b981' : '#374151', border: 'none', color: 'white' }}>Process</button>
            <button onClick={retake} style={{ padding: '10px 12px', borderRadius: 8, background: '#6b7280', border: 'none', color: 'white' }}>Retake</button>
            <button onClick={downloadPNG} style={{ padding: '10px 12px', borderRadius: 8, background: '#9333ea', border: 'none', color: 'white' }}>Download PNG</button>
          </div>

          <div style={{ marginTop: 12, fontSize: 12, opacity: 0.8 }}>
            <p><strong>Notes:</strong> Style filters require reference images in <code>/public/styles/</code> named: <code>candy.jpg</code>, <code>rain_princess.jpg</code>, <code>the_scream.jpg</code>, <code>udnie.jpg</code>, <code>la_muse.jpg</code>.</p>
            <p>All processing runs locally in your browser.</p>
          </div>
        </div>
      </div>
      <canvas ref={workRef} style={{ display: 'none' }} />
    </main>
  );
}
