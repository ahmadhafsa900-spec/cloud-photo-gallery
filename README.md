# Contact Sheet — Cloud Photo Gallery

A photo gallery where uploads go straight to cloud object storage (AWS S3
by default; Google Cloud Storage is a drop-in swap). The backend never
touches your image bytes — it only hands out short-lived, signed URLs.

```
photo-gallery/
├── backend/           Express API (Node.js)
│   ├── server.js       Routes: presign, save metadata, list, edit, delete
│   ├── storage.js       All S3-specific code lives here (GCS variant included, commented)
│   ├── db.js             JSON-file metadata store (album, tags, upload date)
│   ├── bucket-cors.json  CORS policy your S3 bucket needs
│   └── .env.example
└── frontend/
    └── index.html      Single-file gallery UI (no build step)
```

## How uploads work

1. Browser asks the API for a **presigned PUT URL** (`POST /api/photos/presign`).
2. Browser uploads the file **directly to S3** using that URL — the file
   never passes through your server.
3. Browser tells the API the upload succeeded (`POST /api/photos`), and the
   API stores the metadata (filename, album, tags).
4. When viewing, the API hands out **presigned GET URLs** so the bucket
   itself never needs to be public.

This is the standard pattern for cloud-storage-backed apps: it keeps large
files off your API server and keeps access time-boxed and revocable.

## 1. Set up AWS S3

1. **Create a bucket** — S3 console → Create bucket. Keep "Block all public
   access" turned **on** (we don't need a public bucket; signed URLs handle
   access).
2. **Set the bucket's CORS policy** so the browser is allowed to PUT
   directly to it — S3 console → your bucket → Permissions → CORS →
   paste in `backend/bucket-cors.json` (update `AllowedOrigins` to match
   where your frontend is actually hosted).
3. **Create an IAM user** with programmatic access and this minimal policy
   (swap in your bucket name):

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
         "Resource": "arn:aws:s3:::YOUR_BUCKET_NAME/*"
       }
     ]
   }
   ```
4. Copy the access key / secret into `backend/.env` (see step 2).

## 2. Run the backend

```bash
cd backend
cp .env.example .env
# edit .env: AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, S3_BUCKET_NAME
npm install
npm start
```

The API listens on `http://localhost:4000` by default.

## 3. Run the frontend

`frontend/index.html` has no build step — open it directly, or serve it:

```bash
cd frontend
npx serve .
```

If your API isn't on `http://localhost:4000`, set `window.API_BASE` before
the script runs, e.g. add `<script>window.API_BASE = "https://your-api.com";</script>`
above the main `<script>` tag.

## Using Google Cloud Storage instead

Everything cloud-specific is isolated in `backend/storage.js`. Swap it for
the commented GCS implementation at the bottom of that file:

```bash
npm install @google-cloud/storage
```

Set `GOOGLE_APPLICATION_CREDENTIALS` to your service account key path and
`GCS_BUCKET_NAME` in `.env`, uncomment the GCS block, and delete (or leave
unused) the S3 block. No other file needs to change — `server.js` only
calls `createUploadUrl`, `createViewUrl`, and `deleteObject`.

## What's deliberately simple here

- **Metadata store**: a JSON file (`backend/data.json`), for readability.
  Swap `db.js` for Postgres/DynamoDB before this goes to real users —
  concurrent writes to a JSON file aren't safe at scale.
- **No auth**: every request is treated as one user's gallery. Add an auth
  layer (e.g. sessions or JWT) and scope S3 keys per-user
  (`photos/{userId}/...`) before exposing this publicly.
- **No thumbnails**: full images load in the grid. For a production app,
  add an S3 event → Lambda (or a background job) that generates thumbnails
  on upload, and serve those in the grid instead.

## Features

- Drag-and-drop or click-to-choose multi-file upload, straight to S3
- Grid gallery with lazy-loaded images
- Organize photos into albums (create new albums on the fly)
- Tag photos and filter by tag
- Lightbox view with inline album/tag editing
- Delete (removes both the S3 object and its metadata)
