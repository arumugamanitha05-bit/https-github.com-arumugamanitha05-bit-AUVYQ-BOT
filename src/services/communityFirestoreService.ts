import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { isBrowserOffline, isOfflineOrUnavailableError } from './tradingFirestoreService';

export type CommunityPostTag = 'PROFIT' | 'STRATEGY' | 'ANALYSIS' | 'GENERAL';
export type CommunityAttachmentKind = 'IMAGE' | 'VIDEO' | 'PDF';

export interface CommunityAttachmentMeta {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: CommunityAttachmentKind;
  url: string;
}

export interface CommunityPostRecord {
  postId: string;
  authorUid: string;
  authorName: string;
  authorHandle: string;
  content: string;
  pair: string;
  hasPnl: boolean;
  pnlPercent: number;
  tag: CommunityPostTag;
  attachments: CommunityAttachmentMeta[];
  likesCount: number;
  commentsCount: number;
  isPublic: boolean;
  createdAtIso: string;
  updatedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CommunityCommentRecord {
  commentId: string;
  postId: string;
  authorUid: string;
  authorName: string;
  text: string;
  isPublic: boolean;
  createdAtIso: string;
  createdAt?: unknown;
}

export const MAX_COMMUNITY_MEDIA_BYTES = 25 * 1024 * 1024;
export const MAX_COMMUNITY_ATTACHMENTS_PER_POST = 6;

const SAFE_MEDIA_URL_RE = /^\/api\/community\/media\/[a-zA-Z0-9_.-]+$/;

export function sanitizeCommunityId(raw: string, prefix = 'id'): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
  if (cleaned) return cleaned;
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function buildAuthorHandle(displayName: string, uid?: string): string {
  const base = String(displayName || 'trader')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  if (base.length >= 2) return `@${base}`.slice(0, 48);
  const suffix = (uid || 'pro').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toLowerCase() || 'pro';
  return `@trader_${suffix}`.slice(0, 48);
}

export function extractEpochMs(createdAt: unknown, fallbackIso?: string): number {
  if (createdAt && typeof (createdAt as { toMillis?: unknown }).toMillis === 'function') {
    return (createdAt as { toMillis: () => number }).toMillis();
  }
  if (fallbackIso) {
    const parsed = Date.parse(fallbackIso);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
}

export function formatCommunityTimestamp(
  createdAt: unknown,
  createdAtIso?: string,
  language: string = 'en'
): string {
  const ts = extractEpochMs(createdAt, createdAtIso);
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return language === 'ta' ? 'இப்போது' : 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return language === 'ta' ? `${diffMin} நிமி. முன்` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return language === 'ta' ? `${diffHr} மணி முன்` : `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return language === 'ta' ? `${diffDays} நாள் முன்` : `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function sanitizeAttachmentMeta(att: CommunityAttachmentMeta): CommunityAttachmentMeta | null {
  if (!att || typeof att.url !== 'string' || !SAFE_MEDIA_URL_RE.test(att.url)) {
    return null;
  }
  const kind: CommunityAttachmentKind =
    att.kind === 'VIDEO' ? 'VIDEO' : att.kind === 'PDF' ? 'PDF' : 'IMAGE';
  return {
    id: sanitizeCommunityId(att.id, 'att').slice(0, 64),
    name: String(att.name || 'attachment').slice(0, 160) || 'attachment',
    mimeType: String(att.mimeType || 'application/octet-stream').slice(0, 80),
    sizeBytes: Math.max(0, Math.min(26214400, Math.round(Number(att.sizeBytes || 0)))),
    kind,
    url: att.url.slice(0, 300),
  };
}

export function subscribeToCommunityPosts(
  onData: (posts: CommunityPostRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'communityPosts';
  const q = query(
    collection(db, path),
    where('isPublic', '==', true),
    limit(80)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: CommunityPostRecord[] = [];
      snapshot.forEach((docSnap) => {
        const raw = docSnap.data() as CommunityPostRecord;
        items.push({
          ...raw,
          postId: raw.postId || docSnap.id,
          attachments: Array.isArray(raw.attachments) ? raw.attachments : [],
          likesCount: Math.max(0, Number(raw.likesCount || 0)),
          commentsCount: Math.max(0, Number(raw.commentsCount || 0)),
        });
      });
      items.sort(
        (a, b) =>
          extractEpochMs(b.createdAt, b.createdAtIso) -
          extractEpochMs(a.createdAt, a.createdAtIso)
      );
      onData(items);
    },
    (error) => {
      if (isOfflineOrUnavailableError(error)) return;
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        if (onError) onError(err as Error);
      }
    }
  );
}

export function subscribeToPostComments(
  postId: string,
  onData: (comments: CommunityCommentRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanPostId = sanitizeCommunityId(postId, 'post');
  const path = `communityPosts/${cleanPostId}/comments`;
  const q = query(
    collection(db, 'communityPosts', cleanPostId, 'comments'),
    where('isPublic', '==', true),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: CommunityCommentRecord[] = [];
      snapshot.forEach((docSnap) => {
        const raw = docSnap.data() as CommunityCommentRecord;
        items.push({
          ...raw,
          commentId: raw.commentId || docSnap.id,
        });
      });
      items.sort(
        (a, b) =>
          extractEpochMs(a.createdAt, a.createdAtIso) -
          extractEpochMs(b.createdAt, b.createdAtIso)
      );
      onData(items);
    },
    (error) => {
      if (isOfflineOrUnavailableError(error)) return;
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        if (onError) onError(err as Error);
      }
    }
  );
}

export async function fetchLikedPostIdsForUser(
  postIds: string[],
  uid: string
): Promise<Record<string, boolean>> {
  if (!uid || postIds.length === 0 || isBrowserOffline()) return {};
  const cleanUid = sanitizeCommunityId(uid, 'user');
  const results = await Promise.all(
    postIds.map(async (postId) => {
      const cleanPostId = sanitizeCommunityId(postId, 'post');
      try {
        const snap = await getDoc(doc(db, 'communityPosts', cleanPostId, 'likes', cleanUid));
        return [cleanPostId, snap.exists()] as const;
      } catch {
        return [cleanPostId, false] as const;
      }
    })
  );
  const map: Record<string, boolean> = {};
  for (const [id, liked] of results) {
    map[id] = liked;
  }
  return map;
}

export async function uploadCommunityMediaFile(file: File): Promise<CommunityAttachmentMeta> {
  if (file.size <= 0) {
    throw new Error('Cannot upload an empty file.');
  }
  if (file.size > MAX_COMMUNITY_MEDIA_BYTES) {
    throw new Error(`${file.name} exceeds the 25 MB upload limit.`);
  }
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in to upload media.');
  }
  const idToken = await currentUser.getIdToken();

  const res = await fetch('/api/community/media', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'X-File-Name': encodeURIComponent(file.name),
      'Content-Type': file.type || 'application/octet-stream',
    },
    body: file,
  });

  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.success || !payload?.url) {
    throw new Error(payload?.error || 'Failed to upload media file.');
  }

  return {
    id: sanitizeCommunityId(`att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, 'att').slice(0, 64),
    name: String(payload.name || file.name).slice(0, 160),
    mimeType: String(payload.mimeType || file.type || 'application/octet-stream').slice(0, 80),
    sizeBytes: Math.max(0, Number(payload.sizeBytes || file.size)),
    kind: payload.kind === 'VIDEO' ? 'VIDEO' : payload.kind === 'PDF' ? 'PDF' : 'IMAGE',
    url: String(payload.url),
  };
}

export async function createCommunityPostInFirestore(input: {
  authorUid: string;
  authorName: string;
  content: string;
  pair: string;
  pnlPercent?: number;
  tag: CommunityPostTag;
  attachments: CommunityAttachmentMeta[];
}): Promise<string> {
  if (isBrowserOffline()) {
    throw new Error('Offline: please connect to publish your post.');
  }

  const cleanUid = sanitizeCommunityId(input.authorUid, 'user');
  const postId = sanitizeCommunityId(
    `post_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    'post'
  );
  const safeName = String(input.authorName || 'AUVYQ Trader').trim().slice(0, 60) || 'AUVYQ Trader';
  const safeHandle = buildAuthorHandle(safeName, cleanUid);
  const safeContent = String(input.content || '').trim().slice(0, 3000);
  const cleanAttachments = input.attachments
    .map(sanitizeAttachmentMeta)
    .filter((a): a is CommunityAttachmentMeta => a !== null)
    .slice(0, MAX_COMMUNITY_ATTACHMENTS_PER_POST);

  if (!safeContent && cleanAttachments.length === 0) {
    throw new Error('Post must include text or at least one uploaded attachment.');
  }

  const hasPnl = typeof input.pnlPercent === 'number' && Number.isFinite(input.pnlPercent);
  const safePnl = hasPnl
    ? Math.max(-100000, Math.min(1000000, Number(input.pnlPercent)))
    : 0;
  const nowIso = new Date().toISOString();
  const path = `communityPosts/${postId}`;

  try {
    await setDoc(doc(db, 'communityPosts', postId), {
      postId,
      authorUid: cleanUid,
      authorName: safeName,
      authorHandle: safeHandle,
      content: safeContent,
      pair: String(input.pair || '').slice(0, 32),
      hasPnl,
      pnlPercent: safePnl,
      tag: ['PROFIT', 'STRATEGY', 'ANALYSIS', 'GENERAL'].includes(input.tag)
        ? input.tag
        : 'GENERAL',
      attachments: cleanAttachments,
      likesCount: 0,
      commentsCount: 0,
      isPublic: true,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return postId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCommunityPostLikeInFirestore(
  postId: string,
  uid: string
): Promise<{ liked: boolean; likesCount: number }> {
  if (isBrowserOffline()) {
    throw new Error('Offline: cannot update like.');
  }
  const cleanPostId = sanitizeCommunityId(postId, 'post');
  const cleanUid = sanitizeCommunityId(uid, 'user');
  const postRef = doc(db, 'communityPosts', cleanPostId);
  const likeRef = doc(db, 'communityPosts', cleanPostId, 'likes', cleanUid);
  const path = `communityPosts/${cleanPostId}/likes/${cleanUid}`;

  try {
    return await runTransaction(db, async (tx) => {
      const [postSnap, likeSnap] = await Promise.all([tx.get(postRef), tx.get(likeRef)]);
      if (!postSnap.exists()) {
        throw new Error('Post no longer exists.');
      }
      const currentLikes = Math.max(0, Number(postSnap.data()?.likesCount || 0));
      const nowIso = new Date().toISOString();

      if (likeSnap.exists()) {
        const nextLikes = Math.max(0, currentLikes - 1);
        tx.delete(likeRef);
        tx.update(postRef, {
          likesCount: nextLikes,
          updatedAtIso: nowIso,
          updatedAt: serverTimestamp(),
        });
        return { liked: false, likesCount: nextLikes };
      } else {
        const nextLikes = currentLikes + 1;
        tx.set(likeRef, {
          likeUid: cleanUid,
          postId: cleanPostId,
          uid: cleanUid,
          createdAt: serverTimestamp(),
        });
        tx.update(postRef, {
          likesCount: nextLikes,
          updatedAtIso: nowIso,
          updatedAt: serverTimestamp(),
        });
        return { liked: true, likesCount: nextLikes };
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function addCommunityCommentInFirestore(input: {
  postId: string;
  authorUid: string;
  authorName: string;
  text: string;
}): Promise<string> {
  if (isBrowserOffline()) {
    throw new Error('Offline: cannot post comment.');
  }
  const cleanPostId = sanitizeCommunityId(input.postId, 'post');
  const cleanUid = sanitizeCommunityId(input.authorUid, 'user');
  const cleanText = String(input.text || '').trim().slice(0, 1000);
  if (!cleanText) {
    throw new Error('Comment text cannot be empty.');
  }
  const commentId = sanitizeCommunityId(
    `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    'cmt'
  );
  const safeAuthorName = String(input.authorName || 'AUVYQ Trader').trim().slice(0, 60) || 'AUVYQ Trader';
  const nowIso = new Date().toISOString();

  const postRef = doc(db, 'communityPosts', cleanPostId);
  const commentRef = doc(db, 'communityPosts', cleanPostId, 'comments', commentId);
  const path = `communityPosts/${cleanPostId}/comments/${commentId}`;

  try {
    await runTransaction(db, async (tx) => {
      const postSnap = await tx.get(postRef);
      if (!postSnap.exists()) {
        throw new Error('Post no longer exists.');
      }
      const currentComments = Math.max(0, Number(postSnap.data()?.commentsCount || 0));
      tx.set(commentRef, {
        commentId,
        postId: cleanPostId,
        authorUid: cleanUid,
        authorName: safeAuthorName,
        text: cleanText,
        isPublic: true,
        createdAtIso: nowIso,
        createdAt: serverTimestamp(),
      });
      tx.update(postRef, {
        commentsCount: currentComments + 1,
        updatedAtIso: nowIso,
        updatedAt: serverTimestamp(),
      });
    });
    return commentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCommunityPostInFirestore(postId: string): Promise<void> {
  if (isBrowserOffline()) {
    throw new Error('Offline: cannot delete post.');
  }
  const cleanPostId = sanitizeCommunityId(postId, 'post');
  const path = `communityPosts/${cleanPostId}`;
  try {
    await deleteDoc(doc(db, 'communityPosts', cleanPostId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteCommunityCommentInFirestore(
  postId: string,
  commentId: string
): Promise<void> {
  if (isBrowserOffline()) {
    throw new Error('Offline: cannot delete comment.');
  }
  const cleanPostId = sanitizeCommunityId(postId, 'post');
  const cleanCommentId = sanitizeCommunityId(commentId, 'cmt');
  const postRef = doc(db, 'communityPosts', cleanPostId);
  const commentRef = doc(db, 'communityPosts', cleanPostId, 'comments', cleanCommentId);
  const path = `communityPosts/${cleanPostId}/comments/${cleanCommentId}`;

  try {
    await runTransaction(db, async (tx) => {
      const postSnap = await tx.get(postRef);
      tx.delete(commentRef);
      if (postSnap.exists()) {
        const currentComments = Math.max(0, Number(postSnap.data()?.commentsCount || 0));
        tx.update(postRef, {
          commentsCount: Math.max(0, currentComments - 1),
          updatedAtIso: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
