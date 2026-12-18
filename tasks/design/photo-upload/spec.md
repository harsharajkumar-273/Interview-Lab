# Design Photo Upload and Delivery

**Round:** system design · **Level:** entry level (new grad / early career) · **Time budget:** 30 min
**Format:** discussion — two paths, two stores, one honest answer about links

---

## This is an entry-level round

There is one idea being tested: **bytes and metadata live in different places, and the two
paths through your system look nothing alike.** Get that right, keep it simple, and you pass.

## The prompt

Users upload photos from an app, see them in a gallery, and can share a link. Photos have a
title and a caption.

## What you must cover

1. **Two stores** — where the image bytes live, where the metadata lives, and why not the same
   place.
2. **Upload path** — what the client sends to your API, what the API returns, and how the bytes
   actually reach storage. Name the mechanism.
3. **Read path** — gallery load and shared-link load. Say what is cached and where.
4. **Limits and duplicates** — size limit enforced, and what happens on a re-upload of the same
   image.
5. **Delete** — what you remove and what must stop working immediately.

## How this is graded at entry level

| Dimension | What an entry-level hire does |
| --- | --- |
| Separation | Blobs in object storage, rows in a database, with a clear reason |
| Upload | Presigned upload or direct-to-storage explained correctly |
| Read | CDN in front of storage, metadata read from the database |
| Links | States who can view what, and how a shared link is authorised |
| Communication | Draws the two paths separately and keeps the scope tight |

You are **not** graded on: multi-region replication, video, a custom CDN, or machine-learning
moderation. One region is a complete answer if you say so.

## Traps that cost points at this level

- Pushing 2MB images through your application server "because it is simpler".
- Image bytes in a database column, with no explanation of why that is a problem.
- A shared link that requires a login, or one that is guessable with no expiry.
- Delete that removes the row but leaves the bytes served forever.
- Thumbnails generated synchronously on the upload request, with no mention of the cost.

## Non-goals

Video, albums, editing, moderation. State them and continue.
