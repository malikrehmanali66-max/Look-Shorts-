# Security Specification — Look Shorts

## 1. Data Invariants
1. **Identity Integrity**: Every user-created document (`users/{uid}`, `shorts`, `comments`, `likes`, `follows`, `notifications`) must bind its owner/author/actor field strictly to `request.auth.uid`.
2. **PII Isolation**: User email addresses are stored exclusively in `users/{userId}/private/info` and readable only by `userId == request.auth.uid`. Public profiles (`users/{userId}`) never contain PII.
3. **Path Variable Hardening**: Every document ID (`userId`, `shortId`, `commentId`, `followId`, `notificationId`, `interactionId`) must pass `isValidId(id)` (`^[a-zA-Z0-9_-]+$`, `size <= 128`).
4. **Master Gate**: Subcollections (`shorts/{shortId}/likes`, `shorts/{shortId}/comments`, `users/{userId}/interactions`) verify parent existence via `exists(...)` or bind `userId == request.auth.uid`.
5. **Atomicity Guarantee**: Liking or unliking a `shorts/{shortId}` doc requires a `writeBatch` verified via `existsAfter(/databases/$(database)/documents/shorts/$(shortId)/likes/$(request.auth.uid))` (for +1) or `!existsAfter(...)` (for -1).
6. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`.
7. **Secure List Queries**: No blanket `allow list: if isSignedIn()`. Every `list` rule evaluates `resource.data` (`safetyPass == true`, `recipientId == request.auth.uid`, `followerId == request.auth.uid || followingId == request.auth.uid`, `isPublicProfile == true`, etc.).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on Short Create**: `{ "authorId": "victim_uid", ... }` by `attacker_uid` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection on Profile**: `{ "uid": "attacker", ..., "isAdmin": true }` -> `PERMISSION_DENIED` (`hasOnly` rejects unknown key).
3. **PII Leak Attempt**: `get /users/victim_uid/private/info` by `attacker_uid` -> `PERMISSION_DENIED`.
4. **Unscoped Notification Scrape**: `list /notifications` without `where('recipientId', '==', uid)` -> `PERMISSION_DENIED`.
5. **Path ID Poisoning**: Create `shorts/` with 500-char ID or `../bad` -> `PERMISSION_DENIED` (`isValidId` fails).
6. **Timestamp Forgery**: Create `shorts/{id}` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
7. **Desynced Like Counter Manipulation**: Update `shorts/{id}` `likesCount: 9999` without atomic `likes/{uid}` creation -> `PERMISSION_DENIED` (`existsAfter` & `+1` check fail).
8. **Orphaned Comment Write**: Create comment under non-existent `shorts/ghost_id/comments/c1` -> `PERMISSION_DENIED` (`exists` Master Gate fails).
9. **Comment Deletion Hijack**: `delete /shorts/{id}/comments/{c1}` where `existing().authorId != request.auth.uid` -> `PERMISSION_DENIED`.
10. **Self-Follow Spoofing**: Create `follows/attacker_attacker` -> `PERMISSION_DENIED` (`followerId != followingId` fails).
11. **Value Poisoning on Short Update**: Update `shorts/{id}` with `caption` exceeding 280 chars or invalid `category: "hacking"` -> `PERMISSION_DENIED`.
12. **Immutable Field Overwrite**: Update `shorts/{id}` changing `authorId` or `createdAt` -> `PERMISSION_DENIED`.
