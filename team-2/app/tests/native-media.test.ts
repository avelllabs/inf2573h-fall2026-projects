import { test } from "node:test";
import assert from "node:assert/strict";
import { base64ToFile, isCancel, isDenied, photoName } from "../src/lib/native-media";

test("closing the camera is a cancel, not an error", () => {
  assert.equal(isCancel("User cancelled photos app"), true);
  assert.equal(isDenied("User cancelled photos app"), false);
});

test("camera or photo access turned off is recognised so Bloom can explain Settings", () => {
  assert.equal(isDenied("User denied access to camera"), true);
  assert.equal(isDenied("User denied access to photos"), true);
  assert.equal(isCancel("User denied access to camera"), false);
});

test("a camera photo becomes a named JPEG file with its bytes intact", () => {
  const file = base64ToFile(Buffer.from("hello").toString("base64"), "x.jpg", "image/jpeg");
  assert.equal(file.type, "image/jpeg");
  assert.equal(file.size, 5);
  assert.equal(photoName(new Date(2026, 10, 9, 8, 5)), "Photo 2026-11-09 08.05.jpg");
});
