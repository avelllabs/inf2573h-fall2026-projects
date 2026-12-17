"use client";

import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";

// The iPhone camera for attachments. iOS's own camera screen handles the preview, Retake and Use Photo,
// and asks for camera access the first time someone taps Take photo (never at startup).
//
// The photo comes back as base64 rather than a file path: while the app loads Bloom from its live
// site (server.url), Capacitor's local file paths resolve against that site and can't be fetched.
// getPhoto is deprecated in favour of takePhoto, which only returns paths; switch once Bloom's pages
// are bundled inside the app.

export const PHOTO_ACCEPT = "image/*,video/*";
export const FILE_ACCEPT = "application/pdf,audio/*";

export class MediaAccessError extends Error {}

const CAMERA_OFF = "Camera access is off for Bloom. To take photos, open the iPhone's Settings → Apps → Bloom and turn on Camera.";

// "User cancelled photos app" and similar mean the person closed the camera: not an error
export function isCancel(message: string): boolean {
  return /cancel/i.test(message);
}

export function isDenied(message: string): boolean {
  return /denied|not authori[sz]ed|permission/i.test(message);
}

export function photoName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `Photo ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}.${pad(now.getMinutes())}.jpg`;
}

export function base64ToFile(base64: string, name: string, type: string): File {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], name, { type });
}

// Resolves with the photo, or null if the person cancelled. Throws MediaAccessError when access is off.
export async function takeNativePhoto(): Promise<File | null> {
  try {
    const photo = await Camera.getPhoto({
      source: CameraSource.Camera,
      resultType: CameraResultType.Base64,
      quality: 85,
      // Plenty for a mood board, and keeps uploads well under the 25 MB photo limit
      width: 2400,
      height: 2400,
      correctOrientation: true,
      saveToGallery: false,
    });
    if (!photo.base64String) throw new Error("No photo came back from the camera.");
    const type = photo.format === "png" ? "image/png" : "image/jpeg";
    const name = photoName().replace(/\.jpg$/, photo.format === "png" ? ".png" : ".jpg");
    return base64ToFile(photo.base64String, name, type);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (isCancel(message)) return null;
    if (isDenied(message)) throw new MediaAccessError(CAMERA_OFF);
    throw new Error("The camera couldn't take that photo. Please try again.");
  }
}
