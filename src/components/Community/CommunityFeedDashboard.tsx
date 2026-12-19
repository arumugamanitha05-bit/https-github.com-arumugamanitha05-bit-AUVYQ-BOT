import React, { useState, useEffect, useRef } from 'react';
import {
  MessageSquare,
  ThumbsUp,
  MessageCircle,
  Share2,
  Send,
  Sparkles,
  Image as ImageIcon,
  Film,
  FileText,
  X,
  Download,
  ExternalLink,
  Trash2,
  Loader2,
} from 'lucide-react';
import { Language } from '../../services/languageService';
import { UserProfile } from '../../types/trading';
import {
  addCommunityCommentInFirestore,
  CommunityAttachmentMeta,
  CommunityCommentRecord,
  CommunityPostRecord,
  CommunityPostTag,
  createCommunityPostInFirestore,
  deleteCommunityCommentInFirestore,
  deleteCommunityPostInFirestore,
  fetchLikedPostIdsForUser,
  formatCommunityTimestamp,
  MAX_COMMUNITY_ATTACHMENTS_PER_POST,
  MAX_COMMUNITY_MEDIA_BYTES,
  subscribeToCommunityPosts,
  subscribeToPostComments,
  toggleCommunityPostLikeInFirestore,
  uploadCommunityMediaFile,
} from '../../services/communityFirestoreService';
import { sanitizeSafeNavigationUrl } from '../../utils/safeUrl';

interface CommunityFeedProps {
  language?: Language;
  profile: UserProfile;
  currentUserUid?: string;
  currentUserName?: string;
  isAccountApproved?: boolean;
  isAdmin?: boolean;
  onNotify: (msg: string) => void;
}

export const CommunityFeedDashboard: React.FC<CommunityFeedProps> = ({
  language = 'en',
  profile,
  currentUserUid,
  currentUserName,
  isAccountApproved = false,
  isAdmin = false,
  onNotify,
}) => {
  const [posts, setPosts] = useState<CommunityPostRecord[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [likedByMeMap, setLikedByMeMap] = useState<Record<string, boolean>>({});
  const checkedLikePostIdsRef = useRef<Set<string>>(new Set());

  const [newContent, setNewContent] = useState('');
  const [selectedPair, setSelectedPair] = useState('BTC/USDT');
  const [pnlInput, setPnlInput] = useState('');
  const [postTag, setPostTag] = useState<CommunityPostTag>('PROFIT');
  const [activeTab, setActiveTab] = useState<'ALL' | 'PROFIT' | 'STRATEGY' | 'ANALYSIS'>('ALL');

  const [pendingAttachments, setPendingAttachments] = useState<CommunityAttachmentMeta[]>([]);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, CommunityCommentRecord[]>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [submittingCommentPostId, setSubmittingCommentPostId] = useState<string | null>(null);
  const [likingPostId, setLikingPostId] = useState<string | null>(null);

  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveAuthorName = (currentUserName || profile.name || 'Trader Pro').trim();

  // Real-time Firestore listener for all public community posts across every member
  useEffect(() => {
    if (!currentUserUid || !isAccountApproved) {
      setPosts([]);
      setLoadingPosts(false);
      return;
    }

    setLoadingPosts(true);
    const unsubscribe = subscribeToCommunityPosts(
      (cloudPosts) => {
        setPosts(cloudPosts);
        setLoadingPosts(false);
      },
      (err) => {
        setLoadingPosts(false);
        onNotify(
          language === 'ta'
            ? `சமூக பதிவுகளைப் பெறுவதில் பிழை: ${err.message}`
            : `Unable to load community feed: ${err.message}`
        );
      }
    );

    return () => {
      unsubscribe();
    };
  }, [currentUserUid, isAccountApproved, language, onNotify]);

  // Reset per-user liked post cache if active user changes
  useEffect(() => {
    checkedLikePostIdsRef.current.clear();
    setLikedByMeMap({});
  }, [currentUserUid]);

  // Fetch initial likedByMe state for newly loaded posts
  useEffect(() => {
    if (!currentUserUid || !isAccountApproved || posts.length === 0) return;
    const uncheckedIds = posts
      .map((p) => p.postId)
      .filter((id) => !checkedLikePostIdsRef.current.has(id));
    if (uncheckedIds.length === 0) return;

    uncheckedIds.forEach((id) => checkedLikePostIdsRef.current.add(id));
    let cancelled = false;
    void fetchLikedPostIdsForUser(uncheckedIds, currentUserUid).then((patch) => {
      if (cancelled || Object.keys(patch).length === 0) return;
      setLikedByMeMap((prev) => ({ ...prev, ...patch }));
    });
    return () => {
      cancelled = true;
    };
  }, [posts, currentUserUid, isAccountApproved]);

  // Real-time Firestore listener for comments of whichever post thread is open
  useEffect(() => {
    if (!openCommentsPostId || !currentUserUid || !isAccountApproved) return;
    const unsub = subscribeToPostComments(
      openCommentsPostId,
      (items) => {
        setCommentsByPost((prev) => ({ ...prev, [openCommentsPostId]: items }));
      },
      () => {
        // Non-fatal: keep existing comments visible
      }
    );
    return () => {
      unsub();
    };
  }, [openCommentsPostId, currentUserUid, isAccountApproved]);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    e.target.value = '';

    const remainingSlots = MAX_COMMUNITY_ATTACHMENTS_PER_POST - pendingAttachments.length;
    if (remainingSlots <= 0) {
      onNotify(
        language === 'ta'
          ? `ஒரு பதிவில் அதிகபட்சம் ${MAX_COMMUNITY_ATTACHMENTS_PER_POST} கோப்புகள் மட்டுமே சேர்க்கலாம்.`
          : `Maximum ${MAX_COMMUNITY_ATTACHMENTS_PER_POST} attachments allowed per post.`
      );
      return;
    }

    const filesToUpload = files.slice(0, remainingSlots);
    setIsUploadingMedia(true);
    const uploaded: CommunityAttachmentMeta[] = [];

    try {
      for (const file of filesToUpload) {
        if (file.size > MAX_COMMUNITY_MEDIA_BYTES) {
          onNotify(
            language === 'ta'
              ? `${file.name} 25 MB-க்குள் இருக்க வேண்டும்.`
              : `${file.name} exceeds the 25 MB limit.`
          );
          continue;
        }

        const isVideo =
          file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
        const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
        const isImage =
          !isVideo &&
          !isPdf &&
          (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name));

        if (!isVideo && !isPdf && !isImage) {
          onNotify(
            language === 'ta'
              ? `${file.name}: PNG, JPG, WEBP, GIF, MP4, WEBM, MOV அல்லது PDF கோப்புகள் மட்டுமே ஏற்கப்படும்.`
              : `${file.name}: Only PNG, JPG, WEBP, GIF, MP4, WEBM, MOV, or PDF files are supported.`
          );
          continue;
        }

        try {
          const meta = await uploadCommunityMediaFile(file);
          uploaded.push(meta);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Upload failed';
          onNotify(
            language === 'ta'
              ? `${file.name} பதிவேற்ற முடியவில்லை: ${msg}`
              : `Could not upload ${file.name}: ${msg}`
          );
        }
      }

      if (uploaded.length > 0) {
        setPendingAttachments((prev) =>
          [...prev, ...uploaded].slice(0, MAX_COMMUNITY_ATTACHMENTS_PER_POST)
        );
        onNotify(
          language === 'ta'
            ? `✅ ${uploaded.length} கோப்பு(கள்) பதிவேற்றப்பட்டு இணைக்கப்பட்டன!`
            : `✅ Uploaded & attached ${uploaded.length} file${uploaded.length > 1 ? 's' : ''}!`
        );
      }
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const handleRemovePendingAttachment = (attId: string) => {
    setPendingAttachments((prev) => prev.filter((a) => a.id !== attId));
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserUid || !isAccountApproved) {
      onNotify(
        language === 'ta'
          ? 'பதிவிட அங்கீகரிக்கப்பட்ட கணக்கு அவசியம்.'
          : 'An approved verified account is required to post.'
      );
      return;
    }

    if (!newContent.trim() && pendingAttachments.length === 0) {
      onNotify(
        language === 'ta'
          ? 'பதிவு வாசகம் அல்லது PDF / Video / Image சேர்க்கவும்.'
          : 'Please enter post content or attach an image, video, or PDF.'
      );
      return;
    }

    const numericPnl = pnlInput.trim() ? parseFloat(pnlInput) : undefined;
    setIsPublishing(true);
    try {
      await createCommunityPostInFirestore({
        authorUid: currentUserUid,
        authorName: effectiveAuthorName,
        content: newContent.trim(),
        pair: selectedPair,
        pnlPercent: Number.isFinite(numericPnl) ? numericPnl : undefined,
        tag: postTag,
        attachments: pendingAttachments,
      });

      setNewContent('');
      setPnlInput('');
      setPendingAttachments([]);
      onNotify(
        language === 'ta'
          ? '✅ உங்கள் பதிவு அனைத்து உறுப்பினர்களுக்கும் உடனடியாகப் பகிரப்பட்டது!'
          : '✅ Post published live to all Community members!'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to publish post.';
      onNotify(
        language === 'ta'
          ? `பதிவிட முடியவில்லை: ${msg}`
          : `Failed to publish post: ${msg}`
      );
    } finally {
      setIsPublishing(false);
    }
  };

  const handleToggleLike = async (postId: string) => {
    if (!currentUserUid || !isAccountApproved || likingPostId === postId) return;
    setLikingPostId(postId);
    const prevLiked = Boolean(likedByMeMap[postId]);
    setLikedByMeMap((prev) => ({ ...prev, [postId]: !prevLiked }));
    try {
      const res = await toggleCommunityPostLikeInFirestore(postId, currentUserUid);
      setLikedByMeMap((prev) => ({ ...prev, [postId]: res.liked }));
    } catch (err) {
      setLikedByMeMap((prev) => ({ ...prev, [postId]: prevLiked }));
      const msg = err instanceof Error ? err.message : 'Could not update like.';
      onNotify(msg);
    } finally {
      setLikingPostId(null);
    }
  };

  const handleAddComment = async (postId: string) => {
    if (!currentUserUid || !isAccountApproved) return;
    const text = (commentDrafts[postId] || '').trim();
    if (!text || submittingCommentPostId === postId) return;

    setSubmittingCommentPostId(postId);
    try {
      await addCommunityCommentInFirestore({
        postId,
        authorUid: currentUserUid,
        authorName: effectiveAuthorName,
        text,
      });
      setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit comment.';
      onNotify(msg);
    } finally {
      setSubmittingCommentPostId(null);
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await deleteCommunityPostInFirestore(postId);
      onNotify(language === 'ta' ? 'பதிவு நீக்கப்பட்டது.' : 'Post deleted.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to delete post.';
      onNotify(msg);
    }
  };

  const handleDeleteComment = async (postId: string, commentId: string) => {
    try {
      await deleteCommunityCommentInFirestore(postId, commentId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to delete comment.';
      onNotify(msg);
    }
  };

  const formatSize = (bytes: number) =>
    bytes < 1024 * 1024
      ? `${Math.max(1, Math.round(bytes / 1024))} KB`
      : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

  const filteredPosts = posts.filter((p) => {
    if (activeTab === 'ALL') return true;
    return p.tag === activeTab;
  });

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-16 animate-fade-in font-mono">
      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xl">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold uppercase">
            <Sparkles className="w-3.5 h-3.5" />
            <span>AUVYQ Social &amp; Trader Wall</span>
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <MessageSquare className="w-6 h-6 text-cyan-400" />
            <span>{language === 'ta' ? 'வர்த்தக சமூக அரட்டை (Community Feed)' : 'Global Trader Community Feed'}</span>
          </h1>
          <p className="text-xs text-slate-400">
            {language === 'ta'
              ? 'உங்கள் வர்த்தக வெற்றிகள், உத்திகள், Image, Video மற்றும் PDF பகுப்பாய்வுகளை சக வர்த்தகர்களுடன் உடனடியாகப் பகிரலாம்.'
              : 'Connect with approved traders, share live PnL wins, charts, videos, PDFs, and setups in real time.'}
          </p>
        </div>

        <div className="flex items-center gap-2 bg-slate-950 p-1 rounded-xl border border-slate-800">
          {(['ALL', 'PROFIT', 'STRATEGY', 'ANALYSIS'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === tab
                  ? 'bg-slate-800 text-white border border-slate-700'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Create Post Card (TikTok / IG Style Composer with PDF / Video / Image upload) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-cyan-500 to-emerald-500 flex items-center justify-center font-bold text-slate-950 text-base shadow">
            {(effectiveAuthorName || 'T')[0].toUpperCase()}
          </div>
          <div>
            <span className="font-bold text-white text-sm">{effectiveAuthorName}</span>
            <span className="block text-[11px] text-slate-400">
              {language === 'ta'
                ? 'உங்கள் கருத்து, Chart Image, Video அல்லது PDF-ஐப் பகிருங்கள்'
                : 'Share your setup, chart images, videos, or PDF guides'}
            </span>
          </div>
        </div>

        <form onSubmit={handleCreatePost} className="space-y-3">
          <textarea
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder={
              language === 'ta'
                ? 'உங்கள் வர்த்தக கருத்து அல்லது லாபத்தை இங்கு பகிரவும் (எ.கா: AVAX trade setup)...'
                : 'What is your trading setup or market view today? Share wins, strategies...'
            }
            rows={3}
            maxLength={3000}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 resize-none font-sans"
          />

          {/* Pending Uploaded Media Preview */}
          {pendingAttachments.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {pendingAttachments.map((att) => (
                <div
                  key={att.id}
                  className="relative bg-slate-950 border border-slate-800 rounded-xl p-2 flex items-center gap-2.5"
                >
                  {att.kind === 'IMAGE' ? (
                    <img src={att.url} alt={att.name} className="w-14 h-14 object-cover rounded-lg shrink-0" />
                  ) : att.kind === 'VIDEO' ? (
                    <div className="w-14 h-14 rounded-lg bg-purple-500/15 border border-purple-500/30 flex items-center justify-center shrink-0">
                      <Film className="w-6 h-6 text-purple-400" />
                    </div>
                  ) : (
                    <div className="w-14 h-14 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                      <FileText className="w-6 h-6 text-emerald-400" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-white font-semibold truncate">{att.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {att.kind} · {formatSize(att.sizeBytes)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemovePendingAttachment(att.id)}
                    className="p-1 text-slate-400 hover:text-rose-400 rounded cursor-pointer"
                    title="Remove attachment"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={mediaInputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime,video/x-m4v,application/pdf,.png,.jpg,.jpeg,.webp,.gif,.mp4,.webm,.mov,.m4v,.pdf"
                onChange={handleFilesSelected}
                className="hidden"
              />

              <button
                type="button"
                disabled={isUploadingMedia || isPublishing}
                onClick={() => mediaInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 bg-slate-950 hover:bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-cyan-300 font-semibold cursor-pointer disabled:opacity-60"
              >
                {isUploadingMedia ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5" />
                )}
                <span>
                  {isUploadingMedia
                    ? language === 'ta'
                      ? 'பதிவேற்றுகிறது...'
                      : 'Uploading...'
                    : language === 'ta'
                    ? '+ Image / Video / PDF'
                    : '+ Photo / Video / PDF'}
                </span>
              </button>

              <select
                value={selectedPair}
                onChange={(e) => setSelectedPair(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                {['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'AVAX/USDT', 'XRP/USDT', 'SUI/USDT', 'DOGE/USDT'].map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>

              <input
                type="number"
                step="0.1"
                value={pnlInput}
                onChange={(e) => setPnlInput(e.target.value)}
                placeholder="PnL % (e.g. +5.4)"
                className="w-28 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-emerald-400 font-bold placeholder-slate-500 focus:outline-none focus:border-cyan-500 tabular-nums"
              />

              <select
                value={postTag}
                onChange={(e) => setPostTag(e.target.value as CommunityPostTag)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-cyan-300 focus:outline-none focus:border-cyan-500"
              >
                <option value="PROFIT">🔥 Profit Win</option>
                <option value="STRATEGY">⚙️ Strategy</option>
                <option value="ANALYSIS">📊 Analysis</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={isUploadingMedia || isPublishing}
              className="px-4 py-2 bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 disabled:opacity-60 text-slate-950 font-extrabold text-xs rounded-xl transition-all shadow cursor-pointer flex items-center gap-1.5"
            >
              {isPublishing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>
                {isPublishing
                  ? language === 'ta'
                    ? 'பகிர்கிறது...'
                    : 'Publishing...'
                  : language === 'ta'
                  ? 'பதிவிடுக'
                  : 'Post to Wall'}
              </span>
            </button>
          </div>
        </form>
      </div>

      {/* Posts Stream */}
      {loadingPosts ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
          <span>{language === 'ta' ? 'சமூக பதிவுகள் ஏற்றப்படுகின்றன...' : 'Loading live community feed...'}</span>
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <MessageSquare className="w-8 h-8 text-cyan-400 mx-auto opacity-80" />
          <div className="text-sm font-bold text-white">
            {language === 'ta'
              ? 'இதுவரை பதிவுகள் எதுவும் இல்லை'
              : 'No community posts yet'}
          </div>
          <p className="text-xs text-slate-400">
            {language === 'ta'
              ? 'முதல் பதிவை மேலே எழுதி உங்கள் வர்த்தகக் குழுவுடன் உடனடியாகப் பகிருங்கள்!'
              : 'Be the first approved trader to share a chart, video, PDF, or trading insight above!'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredPosts.map((post) => {
            const isLiked = Boolean(likedByMeMap[post.postId]);
            const canDeletePost = Boolean(
              currentUserUid && (post.authorUid === currentUserUid || isAdmin)
            );
            const postComments = commentsByPost[post.postId] || [];

            return (
              <div
                key={post.postId}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xl space-y-3 transition-all hover:border-slate-700"
              >
                {/* Post Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-cyan-400 text-sm">
                      {(post.authorName || 'T')[0].toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white text-xs sm:text-sm">{post.authorName}</span>
                        <span className="text-[11px] text-slate-500">{post.authorHandle}</span>
                      </div>
                      <span className="text-[10px] text-slate-400 tabular-nums">
                        {formatCommunityTimestamp(post.createdAt, post.createdAtIso, language)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {post.pair && (
                      <span className="px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800 text-cyan-300 text-xs font-bold">
                        {post.pair}
                      </span>
                    )}
                    {post.hasPnl && (
                      <span
                        className={`px-2 py-0.5 rounded-lg text-xs font-extrabold tabular-nums border ${
                          post.pnlPercent >= 0
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        }`}
                      >
                        {post.pnlPercent >= 0 ? '+' : ''}
                        {post.pnlPercent.toFixed(1)}%
                      </span>
                    )}
                    {canDeletePost && (
                      <button
                        type="button"
                        onClick={() => handleDeletePost(post.postId)}
                        className="p-1.5 text-slate-500 hover:text-rose-400 rounded-lg transition-colors cursor-pointer"
                        title={language === 'ta' ? 'பதிவை நீக்கு' : 'Delete post'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Post Content */}
                {post.content && (
                  <p className="text-xs sm:text-sm text-slate-200 font-sans leading-relaxed pt-1 whitespace-pre-wrap">
                    {post.content}
                  </p>
                )}

                {/* Post Media Attachments (Images, Videos, PDFs hosted via shared server URLs) */}
                {post.attachments && post.attachments.length > 0 && (
                  <div className="space-y-2.5 pt-1">
                    {post.attachments.map((att) => {
                      if (!att.url) return null;

                      if (att.kind === 'IMAGE') {
                        return (
                          <div key={att.id} className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
                            <img
                              src={att.url}
                              alt={att.name}
                              loading="lazy"
                              className="w-full max-h-[420px] object-contain"
                            />
                          </div>
                        );
                      }

                      if (att.kind === 'VIDEO') {
                        return (
                          <div key={att.id} className="bg-black border border-slate-800 rounded-xl overflow-hidden">
                            <video
                              key={att.url}
                              src={att.url}
                              controls
                              playsInline
                              preload="metadata"
                              className="w-full max-h-[420px]"
                            />
                          </div>
                        );
                      }

                      return (
                        <div
                          key={att.id}
                          className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <FileText className="w-5 h-5 text-emerald-400 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">{att.name}</div>
                              <div className="text-[11px] text-slate-400">PDF · {formatSize(att.sizeBytes)}</div>
                            </div>
                          </div>
                          {(() => {
                            const safeUrl = sanitizeSafeNavigationUrl(att.url);
                            if (!safeUrl) return null;
                            return (
                              <div className="flex items-center gap-2 shrink-0">
                                <a
                                  href={safeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 text-xs hover:bg-cyan-500/25"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  <span>{language === 'ta' ? 'திற' : 'View'}</span>
                                </a>
                                <a
                                  href={`${safeUrl}?download=1`}
                                  download={att.name}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-xs hover:text-white"
                                >
                                  <Download className="w-3 h-3" />
                                  <span>Save</span>
                                </a>
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Post Actions Footer */}
                <div className="flex items-center justify-between pt-3 border-t border-slate-800 text-xs text-slate-400">
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      disabled={likingPostId === post.postId}
                      onClick={() => handleToggleLike(post.postId)}
                      className={`flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                        isLiked ? 'text-rose-400 font-bold' : 'hover:text-white'
                      }`}
                    >
                      <ThumbsUp className={`w-4 h-4 ${isLiked ? 'fill-rose-400' : ''}`} />
                      <span>{post.likesCount}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setOpenCommentsPostId((prev) => (prev === post.postId ? null : post.postId))
                      }
                      className="flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>{post.commentsCount}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const shareText = post.content || post.pair || 'AUVYQ Community Post';
                      navigator.clipboard?.writeText?.(shareText);
                      onNotify(language === 'ta' ? 'பதிவு தகவல் காப்பி செய்யப்பட்டது!' : 'Post copied to clipboard!');
                    }}
                    className="flex items-center gap-1 hover:text-white transition-colors cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Share</span>
                  </button>
                </div>

                {/* Real-Time Inline Comments Thread */}
                {openCommentsPostId === post.postId && (
                  <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
                    {postComments.map((c) => {
                      const canDeleteComment = Boolean(
                        currentUserUid &&
                          (c.authorUid === currentUserUid || post.authorUid === currentUserUid || isAdmin)
                      );
                      return (
                        <div key={c.commentId} className="bg-slate-950 border border-slate-800/80 rounded-xl px-3 py-2 text-xs">
                          <div className="flex items-center justify-between text-[11px] text-slate-400 mb-0.5">
                            <span className="font-bold text-cyan-300">{c.authorName}</span>
                            <div className="flex items-center gap-2">
                              <span>{formatCommunityTimestamp(c.createdAt, c.createdAtIso, language)}</span>
                              {canDeleteComment && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteComment(post.postId, c.commentId)}
                                  className="text-slate-500 hover:text-rose-400 cursor-pointer"
                                  title="Delete comment"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="text-slate-200 font-sans whitespace-pre-wrap">{c.text}</p>
                        </div>
                      );
                    })}

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={commentDrafts[post.postId] || ''}
                        onChange={(e) =>
                          setCommentDrafts((prev) => ({ ...prev, [post.postId]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddComment(post.postId);
                          }
                        }}
                        maxLength={1000}
                        placeholder={language === 'ta' ? 'கருத்து எழுதவும்...' : 'Write a comment...'}
                        className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 font-sans"
                      />
                      <button
                        type="button"
                        disabled={submittingCommentPostId === post.postId}
                        onClick={() => handleAddComment(post.postId)}
                        className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 text-xs font-bold cursor-pointer"
                      >
                        {language === 'ta' ? 'அனுப்பு' : 'Reply'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
