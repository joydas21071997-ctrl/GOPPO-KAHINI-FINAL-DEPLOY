import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  LogIn,
  MessageSquare,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { auth, isFirebaseConfigured } from '../firebase';
import {
  createStoryComment,
  deleteStoryComment,
  subscribeToStoryComments,
  updateStoryComment,
} from '../services/firestoreService';
import type { Language, StoryComment, UserProfile } from '../types/content';

interface StoryCommentsSectionProps {
  storyId: string;
  episodeId?: string;
  episodeTitle?: string;
  language?: Language;
  user: UserProfile | null;
  onRequireLogin?: () => void;
}

function formatCommentTime(ms: number, lang: Language): string {
  try {
    return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'bn-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}

export const StoryCommentsSection: React.FC<StoryCommentsSectionProps> = ({
  storyId,
  episodeId,
  episodeTitle,
  language = 'bn',
  user,
  onRequireLogin,
}) => {
  const [comments, setComments] = useState<StoryComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filterEpisodeOnly, setFilterEpisodeOnly] = useState(false);

  const [newText, setNewText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fbUser = auth?.currentUser || null;
  const isVerifiedFirebaseUser = Boolean(fbUser && fbUser.emailVerified);
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    setLoading(true);
    setLoadError(null);
    if (!isFirebaseConfigured) {
      setComments([]);
      setLoading(false);
      return;
    }

    const unsubscribe = subscribeToStoryComments(
      storyId,
      (items) => {
        setComments(items);
        setLoading(false);
        setLoadError(null);
      },
      () => {
        setLoading(false);
        setLoadError(
          language === 'en' ? 'There was a problem loading the comments.' : language === 'hi'
            ? 'टिप्पणियाँ लोड करने में समस्या हुई।'
            : 'কমেন্ট লোড করতে সমস্যা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
        );
      },
    );

    return () => unsubscribe();
  }, [storyId, language]);

  const displayedComments = useMemo(() => {
    if (!episodeId || !filterEpisodeOnly) return comments;
    return comments.filter((c) => c.episodeId === episodeId);
  }, [comments, episodeId, filterEpisodeOnly]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim() || submitting) return;
    setActionError(null);
    setSubmitting(true);
    try {
      await createStoryComment({
        storyId,
        episodeId,
        episodeTitle,
        authorName: user?.name || fbUser?.displayName || 'Listener',
        isAdminUser: isAdmin,
        text: newText,
      });
      setNewText('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setActionError(
        msg && !msg.startsWith('{')
          ? msg
          : language === 'en' ? 'The comment could not be posted. Please try again.' : language === 'hi'
            ? 'टिप्पणी पोस्ट नहीं हो सकी। कृपया पुनः प्रयास करें।'
            : 'কমেন্ট পোস্ট করা যায়নি। অনুগ্রহ করে আপনার লগইন যাচাই করে আবার চেষ্টা করুন।',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (commentId: string) => {
    if (!editingText.trim() || savingEdit) return;
    setActionError(null);
    setSavingEdit(true);
    try {
      await updateStoryComment({
        commentId,
        text: editingText,
        authorName: user?.name || fbUser?.displayName || undefined,
      });
      setEditingId(null);
      setEditingText('');
    } catch {
      setActionError(
        language === 'en' ? 'The comment could not be updated.' : language === 'hi'
          ? 'टिप्पणी अपडेट नहीं हो सकी।'
          : 'কমেন্ট এডিট সেভ করা যায়নি।',
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    if (deletingId) return;
    setActionError(null);
    setDeletingId(commentId);
    try {
      await deleteStoryComment(commentId);
    } catch {
      setActionError(
        language === 'en' ? 'The comment could not be deleted.' : language === 'hi'
          ? 'टिप्पणी हटाई नहीं जा सकी।'
          : 'কমেন্ট মুছে ফেলা যায়নি।',
      );
    } finally {
      setDeletingId(null);
    }
  };

  const isHi = language === 'hi';

  return (
    <section
      aria-labelledby="audience-comments-heading"
      className="rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[#131018] to-[#0A080D] p-5 sm:p-6 space-y-5 shadow-xl shadow-black/50"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-[#EF4444]">
            <MessageSquare className="h-4 w-4" />
          </div>
          <div>
            <h2
              id="audience-comments-heading"
              className="font-editorial text-lg sm:text-xl font-bold text-[#F5F2EB] flex items-center gap-2"
            >
              <span>{language === 'en' ? 'Audience Comments' : isHi ? 'दर्शकों की टिप्पणियाँ' : 'দর্শকদের মতামত ও কমেন্ট'}</span>
              <span className="font-mono-num text-xs font-semibold px-2 py-0.5 rounded-full bg-white/[0.06] text-[#EF4444]">
                {displayedComments.length}
              </span>
            </h2>
            <p className="text-xs text-[#9E968F]">
              {language === 'en'
                ? 'Share your experience after listening to the story'
                : isHi
                  ? 'कहानी सुनने के बाद अपना अनुभव साझा करें'
                  : 'গল্পটি শুনে আপনার কেমন লাগলো তা নিচে লিখে জানান'}
            </p>
          </div>
        </div>

        {episodeId && comments.length > 0 && (
          <div className="flex items-center gap-1.5 bg-[#09080B] p-1 rounded-xl border border-white/[0.07]">
            <button
              type="button"
              onClick={() => setFilterEpisodeOnly(false)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                !filterEpisodeOnly
                  ? 'bg-[#EF4444] text-white'
                  : 'text-[#A69E95] hover:text-[#F5F2EB]'
              }`}
            >
              {language === 'en' ? 'Whole Story' : isHi ? 'पूरी कहानी' : 'পুরো গল্প'}
            </button>
            <button
              type="button"
              onClick={() => setFilterEpisodeOnly(true)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                filterEpisodeOnly
                  ? 'bg-[#EF4444] text-white'
                  : 'text-[#A69E95] hover:text-[#F5F2EB]'
              }`}
            >
              {language === 'en' ? 'This Episode' : isHi ? 'यह अध्याय' : 'শুধু এই পর্ব'}
            </button>
          </div>
        )}
      </div>

      {/* Composer */}
      {isVerifiedFirebaseUser ? (
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="relative">
            <textarea
              rows={3}
              maxLength={1000}
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder={
                language === 'en'
                  ? 'Write your comment here...'
                  : isHi
                    ? 'अपनी टिप्पणी यहाँ लिखें...'
                    : `${episodeTitle ? `"${episodeTitle}" সম্পর্কে ` : ''}আপনার মন্তব্য বা অনুভূতি লিখুন...`
              }
              className="w-full rounded-xl bg-[#09080B] border border-white/[0.1] focus:border-[#EF4444] px-4 py-3 text-sm text-[#F5F2EB] placeholder:text-[#7D7670] focus:outline-none resize-y min-h-[84px]"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-[#9E968F]">
              {language === 'en' ? 'Posted as:' : isHi ? 'नाम:' : 'পোস্ট হবে:'}{' '}
              <strong className="text-[#F5F2EB]">
                {user?.name || fbUser?.displayName || 'Listener'}
              </strong>
              {isAdmin && (
                <span className="ml-2 px-1.5 py-0.5 rounded bg-red-500/20 border border-red-500/35 text-[10px] text-red-300 font-semibold">
                  Creator / Admin
                </span>
              )}
              <span className="ml-2 font-mono-num text-[#7D7670]">
                ({newText.trim().length}/1000)
              </span>
            </span>

            <button
              type="submit"
              disabled={submitting || !newText.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#DC2626] via-[#EF4444] to-[#B91C1C] hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold shadow-md shadow-red-950/30 transition-all cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span>
                {submitting
                  ? language === 'en'
                    ? 'Posting...'
                    : isHi
                      ? 'पोस्ट हो रहा है...'
                      : 'পোস্ট হচ্ছে...'
                  : language === 'en'
                    ? 'Post Comment'
                    : isHi
                      ? 'टिप्पणी पोस्ट करें'
                      : 'কমেন্ট পোস্ট করুন'}
              </span>
            </button>
          </div>
        </form>
      ) : fbUser && !fbUser.emailVerified ? (
        <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-amber-200">
            {language === 'en'
              ? 'Please verify your account email to post a comment.'
              : isHi
                ? 'टिप्पणी पोस्ट करने के लिए कृपया अपने खाते का ईमेल सत्यापित (Verify) करें।'
                : 'কমেন্ট করার জন্য অনুগ্রহ করে আপনার অ্যাকাউন্টের ইমেইল ভেরিফাই করুন।'}
          </p>
          {onRequireLogin && (
            <button
              type="button"
              onClick={onRequireLogin}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 text-xs font-semibold text-amber-200 shrink-0 cursor-pointer"
            >
              <span>{language === 'en' ? 'View Profile' : isHi ? 'प्रोफ़ाइल देखें' : 'অ্যাকাউন্টে যান'}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-[#B6ABA1]">
{language === 'en'
              ? 'Please log in with Google or email to comment.'
              : isHi
              ? 'टिप्पणी करने के लिए कृपया Google या ईमेल से लॉगिन करें।'
              : 'গল্প নিয়ে কমেন্ট করতে অনুগ্রহ করে আপনার অ্যাকাউন্ট দিয়ে লগইন করুন।'}
          </p>
          {onRequireLogin && (
            <button
              type="button"
              onClick={onRequireLogin}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] hover:brightness-110 text-white text-xs font-semibold shrink-0 cursor-pointer shadow-sm"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>{language === 'en' ? 'Log in to comment' : isHi ? 'लॉगिन करें' : 'কমেন্ট করতে লগইন করুন'}</span>
            </button>
          )}
        </div>
      )}

      {actionError && (
        <p className="text-xs text-[#F87171] bg-red-500/10 border border-red-500/25 rounded-xl px-3.5 py-2">
          {actionError}
        </p>
      )}

      {loadError && (
        <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3.5 py-2">
          {loadError}
        </p>
      )}

      {/* Comments List */}
      {loading ? (
        <div className="py-6 text-center text-xs text-[#9E968F]">
          {language === 'en' ? 'Loading comments...' : isHi ? 'टिप्पणियाँ लोड हो रही हैं...' : 'কমেন্ট লোড হচ্ছে...'}
        </div>
      ) : displayedComments.length === 0 ? (
        <div className="rounded-xl bg-white/[0.02] border border-white/[0.05] p-6 text-center space-y-1">
          <p className="text-sm font-medium text-[#C8BFB5]">
            {language === 'en' ? 'No comments yet' : isHi ? 'अभी तक कोई टिप्पणी नहीं है' : 'এখনো কোনো কমেন্ট নেই'}
          </p>
          <p className="text-xs text-[#7D7670]">
            {language === 'en'
              ? 'Be the first to share your thoughts!'
              : isHi
                ? 'पहली टिप्पणी लिखकर चर्चा शुरू करें!'
                : 'প্রথম দর্শক হিসেবে আপনার মতামত লিখুন!'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayedComments.map((c) => {
            const isOwnComment = Boolean(fbUser?.uid && fbUser.uid === c.userId);
            const canDelete = isAdmin || isOwnComment;
            const isEditing = editingId === c.id;
            const initial = (c.authorName || 'L').charAt(0).toUpperCase();
            const isEdited = c.updatedAtMs - c.createdAtMs > 5000;

            return (
              <div
                key={c.id}
                className="rounded-xl bg-white/[0.025] border border-white/[0.06] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        c.authorRole === 'admin'
                          ? 'bg-red-600 text-white'
                          : 'bg-white/[0.08] text-[#F5F2EB]'
                      }`}
                    >
                      {initial}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs sm:text-sm font-semibold text-[#F5F2EB] truncate">
                          {c.authorName}
                        </span>
                        {c.authorRole === 'admin' && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-500/20 border border-red-500/35 text-[10px] font-semibold text-red-300">
                            <ShieldCheck className="h-2.5 w-2.5" />
                            <span>Creator</span>
                          </span>
                        )}
                        {c.episodeTitle && !episodeId && (
                          <span className="px-2 py-0.5 rounded bg-white/[0.05] border border-white/[0.07] text-[10px] text-[#B6ABA1] truncate max-w-[180px]">
                            {c.episodeTitle}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#7D7670]">
                        {formatCommentTime(c.createdAtMs, language)}
                        {isEdited ? (language === 'en' ? ' · (edited)' : isHi ? ' · (संपादित)' : ' · (সম্পাদিত)') : ''}
                      </p>
                    </div>
                  </div>

                  {(isOwnComment || canDelete) && !isEditing && (
                    <div className="flex items-center gap-1 shrink-0">
                      {isOwnComment && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(c.id);
                            setEditingText(c.text);
                          }}
                          className="p-1.5 rounded-lg text-[#9E968F] hover:text-[#F5F2EB] hover:bg-white/[0.06] transition-colors cursor-pointer"
                          title={language === 'en' ? 'Edit' : isHi ? 'संपादित करें' : 'এডিট করুন'}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          disabled={deletingId === c.id}
                          onClick={() => void handleDelete(c.id)}
                          className="p-1.5 rounded-lg text-[#9E968F] hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer disabled:opacity-40"
                          title={language === 'en' ? 'Delete' : isHi ? 'हटाएँ' : 'ডিলিট করুন'}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <div className="space-y-2 pt-1">
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      className="w-full rounded-lg bg-[#09080B] border border-white/[0.12] focus:border-[#EF4444] px-3 py-2 text-xs sm:text-sm text-[#F5F2EB] focus:outline-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setEditingText('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] text-xs text-[#B6ABA1] hover:text-white cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                        <span>{language === 'en' ? 'Cancel' : isHi ? 'रद्द करें' : 'বাতিল'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit || !editingText.trim()}
                        onClick={() => void handleSaveEdit(c.id)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#EF4444] text-xs font-semibold text-white hover:brightness-110 disabled:opacity-40 cursor-pointer"
                      >
                        <Check className="h-3 w-3" />
                        <span>{language === 'en' ? 'Save' : isHi ? 'सहेजें' : 'সেভ করুন'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs sm:text-sm text-[#E5DFD5] leading-relaxed whitespace-pre-wrap break-words pl-10.5">
                    {c.text}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
