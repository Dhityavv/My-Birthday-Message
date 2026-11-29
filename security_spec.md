# Security Specification — Dhitya Chapter 18 Firestore Rules

## 1. Data Invariants
1. **Zero Fictitious Data & Strict Schema**: Every document in `/wishes/{wishId}` MUST contain only the 7 allowed fields (`senderName`, `relation`, `message`, `emoji`, `giftModelIndex`, `likes`, `createdAt`) with exact types and length bounds (`senderName`: 1..40, `relation`: 0..30, `message`: 1..300, `emoji`: 1..8, `giftModelIndex`: integer 0..9, `likes`: integer 0 on create).
2. **Temporal Integrity**: On `create`, `createdAt` MUST strictly equal `request.time` (server timestamp). On `update`, `createdAt`, `senderName`, `relation`, `message`, `emoji`, and `giftModelIndex` are immutable for public users.
3. **Controlled Reactions**: Public visitors may only increment `likes` by `+1` (no decrementing to negative, no arbitrary jumps, no modifying message or senderName).
4. **Owner Moderation**: Only the verified owner admin (`dhityanurhadi3011@gmail.com` with `email_verified == true`, or listed in `/admins/{uid}`) may delete wishes or edit moderation state.
5. **Default Deny**: All unspecified paths under `/databases/{database}/documents` are strictly denied.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Shadow Field Injection**: Creating a wish with extra field `isAdmin: true` or `verified: true`.
2. **Oversized Message (Denial of Wallet)**: Creating a wish with `message` > 300 chars (e.g. 5000 chars).
3. **Empty Sender Name**: Creating a wish with `senderName: ""`.
4. **Invalid Gift Model Index**: Creating a wish with `giftModelIndex: 99` or `-1` or `"0"`.
5. **Spoofed Likes on Create**: Creating a wish with `likes: 1000` instead of `0`.
6. **Spoofed Client Timestamp**: Creating a wish with a backdated `createdAt` instead of `request.time`.
7. **ID Poisoning**: Creating `/wishes/../../bad$id!` with invalid characters or > 128 chars.
8. **Public Message Tampering**: Updating an existing wish's `message` or `senderName` as an unauthenticated visitor.
9. **Likes Inflation Attack**: Updating `likes` from `1` to `500` in one write (delta != 1).
10. **Unauthorized Delete**: Deleting a wish without verified admin identity.
11. **Email Spoofing Attack**: Attempting admin delete with `email: "dhityanurhadi3011@gmail.com"` when `email_verified == false`.
12. **Self-Assigned Admin Escalation**: Attempting to create `/admins/{uid}` as a regular user.
