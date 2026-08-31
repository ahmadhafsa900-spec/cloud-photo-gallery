// db.js
// A deliberately simple JSON-file "database" for photo/album metadata.
// It stores S3 object keys + organizing info (album, tags), never the
// image bytes themselves — those live in the cloud bucket.
//
// Swap this module out for Postgres/DynamoDB/Mongo in production; every
// other file in this project only talks to the functions exported here,
// so that's the only file you'd need to change.

import { readFile, writeFile } from "fs/promises";
import { existsSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, "data.json");

const EMPTY_DB = { photos: [], albums: [] };

async function load() {
  if (!existsSync(DB_PATH)) {
    await writeFile(DB_PATH, JSON.stringify(EMPTY_DB, null, 2));
    return structuredClone(EMPTY_DB);
  }
  const raw = await readFile(DB_PATH, "utf-8");
  return JSON.parse(raw);
}

async function save(data) {
  await writeFile(DB_PATH, JSON.stringify(data, null, 2));
}

export async function listPhotos({ album, tag } = {}) {
  const db = await load();
  return db.photos
    .filter((p) => (album ? p.album === album : true))
    .filter((p) => (tag ? p.tags.includes(tag) : true))
    .sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
}

export async function addPhoto(photo) {
  const db = await load();
  db.photos.push(photo);
  await save(db);
  return photo;
}

export async function updatePhoto(id, patch) {
  const db = await load();
  const idx = db.photos.findIndex((p) => p.id === id);
  if (idx === -1) return null;
  db.photos[idx] = { ...db.photos[idx], ...patch };
  await save(db);
  return db.photos[idx];
}

export async function removePhoto(id) {
  const db = await load();
  const idx = db.photos.findIndex((p) => p.id === id);
  if (idx === -1) return null;
  const [removed] = db.photos.splice(idx, 1);
  await save(db);
  return removed;
}

export async function getPhoto(id) {
  const db = await load();
  return db.photos.find((p) => p.id === id) || null;
}

export async function listAlbums() {
  const db = await load();
  // Merge explicit albums with any album names that appear on photos
  // but were never formally created (keeps the UI forgiving).
  const fromPhotos = new Set(db.photos.map((p) => p.album).filter(Boolean));
  const explicit = new Map(db.albums.map((a) => [a.name, a]));
  for (const name of fromPhotos) {
    if (!explicit.has(name)) {
      explicit.set(name, { id: name, name, createdAt: null });
    }
  }
  return Array.from(explicit.values());
}

export async function addAlbum(album) {
  const db = await load();
  if (db.albums.some((a) => a.name === album.name)) {
    return db.albums.find((a) => a.name === album.name);
  }
  db.albums.push(album);
  await save(db);
  return album;
}
