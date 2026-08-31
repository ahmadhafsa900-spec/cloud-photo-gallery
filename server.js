// server.js
// Express API for the cloud photo gallery.
//
// Flow for an upload:
//   1. Browser asks POST /api/photos/presign for a one-time S3 upload URL.
//   2. Browser PUTs the file bytes straight to S3 using that URL.
//   3. Browser calls POST /api/photos to record the metadata (album, tags).
// This keeps large image bytes off our server entirely.

import "dotenv/config";
import express from "express";
import cors from "cors";
import { nanoid } from "nanoid";
import * as db from "./db.js";
import * as storage from "./storage.js";

const app = express();
app.use(express.json());
app.use(
  cors({
    origin: (process.env.CORS_ORIGIN || "*").split(","),
  })
);

const REQUIRED_ENV = ["AWS_REGION", "S3_BUCKET_NAME"];
for (const key of REQUIRED_ENV) {
  if (!process.env[key]) {
    console.warn(
      `[warn] ${key} is not set — uploads will fail until your .env is configured.`
    );
  }
}

function sanitizeFilename(name) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

async function withViewUrl(photo) {
  const viewUrl = await storage.createViewUrl(photo.key);
  return { ...photo, viewUrl };
}

// --- Presign an upload -----------------------------------------------
app.post("/api/photos/presign", async (req, res) => {
  try {
    const { filename, contentType } = req.body;
    if (!filename || !contentType) {
      return res.status(400).json({ error: "filename and contentType are required" });
    }
    if (!contentType.startsWith("image/")) {
      return res.status(400).json({ error: "Only image uploads are allowed" });
    }
    const key = `photos/${nanoid()}-${sanitizeFilename(filename)}`;
    const uploadUrl = await storage.createUploadUrl(key, contentType);
    res.json({ uploadUrl, key });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not create upload URL" });
  }
});

// --- Record metadata after a successful upload ------------------------
app.post("/api/photos", async (req, res) => {
  try {
    const { key, filename, size, contentType, album, tags } = req.body;
    if (!key || !filename) {
      return res.status(400).json({ error: "key and filename are required" });
    }
    const photo = {
      id: nanoid(),
      key,
      filename,
      size: size || null,
      contentType: contentType || null,
      album: album || "Unsorted",
      tags: Array.isArray(tags) ? tags : [],
      uploadedAt: new Date().toISOString(),
    };
    await db.addPhoto(photo);
    if (photo.album) await db.addAlbum({ id: photo.album, name: photo.album, createdAt: new Date().toISOString() });
    res.status(201).json(await withViewUrl(photo));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not save photo metadata" });
  }
});

// --- List / filter photos ---------------------------------------------
app.get("/api/photos", async (req, res) => {
  try {
    const { album, tag } = req.query;
    const photos = await db.listPhotos({ album, tag });
    const withUrls = await Promise.all(photos.map(withViewUrl));
    res.json(withUrls);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not list photos" });
  }
});

// --- Organize: rename album / edit tags --------------------------------
app.patch("/api/photos/:id", async (req, res) => {
  try {
    const { album, tags } = req.body;
    const patch = {};
    if (album !== undefined) patch.album = album;
    if (tags !== undefined) patch.tags = tags;
    const updated = await db.updatePhoto(req.params.id, patch);
    if (!updated) return res.status(404).json({ error: "Photo not found" });
    if (patch.album) await db.addAlbum({ id: patch.album, name: patch.album, createdAt: new Date().toISOString() });
    res.json(await withViewUrl(updated));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not update photo" });
  }
});

// --- Delete a photo (S3 object + metadata) ------------------------------
app.delete("/api/photos/:id", async (req, res) => {
  try {
    const photo = await db.getPhoto(req.params.id);
    if (!photo) return res.status(404).json({ error: "Photo not found" });
    await storage.deleteObject(photo.key);
    await db.removePhoto(req.params.id);
    res.status(204).end();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not delete photo" });
  }
});

// --- Albums -------------------------------------------------------------
app.get("/api/albums", async (_req, res) => {
  try {
    res.json(await db.listAlbums());
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not list albums" });
  }
});

app.post("/api/albums", async (req, res) => {
  try {
    const { name } = req.body;
    if (!name) return res.status(400).json({ error: "name is required" });
    const album = await db.addAlbum({ id: name, name, createdAt: new Date().toISOString() });
    res.status(201).json(album);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not create album" });
  }
});

app.get("/api/health", (_req, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Photo gallery API listening on http://localhost:${PORT}`);
});
