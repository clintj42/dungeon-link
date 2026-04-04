"use client";

import { useState, useCallback, useRef } from "react";
import Cropper from "react-easy-crop";
import type { Area, Point } from "react-easy-crop";
import { Button } from "@/components/ui/button";
import { saveAvatarKey } from "@/lib/services/gameService";

interface PhotoUploadStepProps {
  gameId: string;
  userId: string;
  onNext: () => void;
  onBack: () => void;
}

async function getCroppedBlob(
  imageSrc: string,
  pixelCrop: Area,
): Promise<Blob> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.addEventListener("load", () => resolve(img));
    img.addEventListener("error", reject);
    img.src = imageSrc;
  });

  const canvas = document.createElement("canvas");
  canvas.width = pixelCrop.width;
  canvas.height = pixelCrop.height;
  const ctx = canvas.getContext("2d")!;

  ctx.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    pixelCrop.width,
    pixelCrop.height,
  );

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Canvas toBlob failed"));
    }, "image/jpeg");
  });
}

export default function PhotoUploadStep({
  gameId,
  userId,
  onNext,
  onBack,
}: PhotoUploadStepProps) {
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [croppedBlob, setCroppedBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImageSrc(reader.result as string);
      setPreview(null);
      setCrop({ x: 0, y: 0 });
      setZoom(1);
    };
    reader.readAsDataURL(file);
  }

  const onCropComplete = useCallback((_: Area, pixels: Area) => {
    setCroppedAreaPixels(pixels);
  }, []);

  async function handleCrop() {
    if (!imageSrc || !croppedAreaPixels) return;
    const blob = await getCroppedBlob(imageSrc, croppedAreaPixels);
    const url = URL.createObjectURL(blob);
    setPreview(url);
    setCroppedBlob(blob);
  }

  async function handleContinue() {
    if (!croppedBlob) return;
    setUploading(true);
    setUploadError("");
    try {
      const res = await fetch("/api/avatar/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId, userId }),
      });
      const { url, key } = await res.json();
      await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "image/jpeg" },
        body: croppedBlob,
      });
      await saveAvatarKey(gameId, userId, key);
      onNext();
    } catch {
      setUploadError("Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  function handleRetake() {
    setPreview(null);
    setImageSrc(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="font-heading text-2xl text-primary">Character Photo</h2>
        <p className="text-sm text-muted-foreground">
          Upload a photo for your character. Crop it to your liking before
          continuing.
        </p>
      </div>

      {!imageSrc && !preview && (
        <div
          className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed border-border p-12 transition-colors hover:border-primary"
          onClick={() => fileInputRef.current?.click()}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="h-12 w-12 text-muted-foreground"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M3 16.5V19a1.5 1.5 0 001.5 1.5h15A1.5 1.5 0 0021 19v-2.5M16.5 8.25L12 3.75m0 0L7.5 8.25M12 3.75v12"
            />
          </svg>
          <p className="text-sm text-muted-foreground">
            Click to upload an image
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
      )}

      {imageSrc && !preview && (
        <div className="flex flex-col gap-4">
          <div className="relative h-80 w-full overflow-hidden rounded-lg bg-black">
            <Cropper
              image={imageSrc}
              crop={crop}
              zoom={zoom}
              aspect={1}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={onCropComplete}
            />
          </div>

          <div className="flex items-center gap-3">
            <label className="text-sm text-muted-foreground">Zoom</label>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="flex-1 accent-primary"
            />
          </div>

          <div className="flex gap-3">
            <Button variant="outline" onClick={handleRetake}>
              Choose Different Photo
            </Button>
            <Button onClick={handleCrop}>Apply Crop</Button>
          </div>
        </div>
      )}

      {preview && (
        <div className="flex flex-col items-center gap-4">
          <img
            src={preview}
            alt="Character photo preview"
            className="h-48 w-48 rounded-full object-cover shadow-md"
          />
          <p className="text-sm text-muted-foreground">Looking good!</p>
          <Button variant="outline" size="sm" onClick={handleRetake}>
            Retake
          </Button>
        </div>
      )}

      {uploadError && (
        <p className="text-sm text-destructive">{uploadError}</p>
      )}

      <div className="flex justify-between pt-2">
        <Button variant="ghost" onClick={onBack} disabled={uploading}>
          Back
        </Button>
        <Button onClick={handleContinue} disabled={!preview || uploading}>
          {uploading ? "Uploading..." : "Continue to Lobby"}
        </Button>
      </div>
    </div>
  );
}
