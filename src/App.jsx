import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck,
  Search,
  Lock,
  CheckCircle2,
  MapPin,
  Star,
  Plus,
  Camera,
  AlertTriangle,
  Globe,
  UserCheck,
  ArrowRight,
  LogOut,
  FileCheck2,
  MessageSquareLock,
  Send,
  Image as ImageIcon,
  Handshake,
  ShieldAlert,
  Bell,
  Upload,
  SlidersHorizontal,
  Flag,
  Clock,
  X,
  Link2,
  MessageSquareWarning,
  Bookmark,
  Percent,
  Truck,
  Briefcase,
  RefreshCw,
  Store,
  BriefcaseBusiness,
  Download,
  Wallet,
  Calendar,
  LayoutDashboard,
  Smartphone,
  Menu,
  ChevronRight
} from 'lucide-react';
import { supabase } from './lib/supabase';
import { CURRENCIES, formatCurrency } from './utils/currencies';
import { verifyAndUploadSellerPhoto } from './utils/photoVerification';
import {
  ensureUserKeyPair,
  encryptChatMessage,
  decryptChatMessage
} from './utils/e2eeCrypto';
import { uploadGigImage16x9 } from './utils/gigImageUpload';
import { inspectMessagePolicy } from './utils/chatPolicyFilter';
import { LANGUAGES, t } from './utils/i18n';
import { usePwaInstall } from './hooks/usePwaInstall';

const MODERATOR_EMAIL = 'omoopeola1@gmail.com';
const PLATFORM_FEE_RATE = 0.10;
const SELLER_PAYOUT_RATE = 0.90;

const CATEGORIES = [
  'All Services',
  'Laundry & Dry Cleaning',
  'Barbing & Grooming',
  'Plating Works',
  'Plumbing & Pipefitting',
  'Bricklaying & Masonry',
  'Electrical & Solar',
  'Graphics & Brand Design',
  'Web & Software Dev',
  'Carpentry & Furniture',
  'Tailoring & Fashion',
  'Auto Mechanics',
  'Event Photography',
  'Other Local Work'
];

const CITIES = ['Lagos', 'Abuja', 'Port Harcourt', 'Ibadan', 'Kano', 'Enugu', 'Abeokuta', 'Remote'];

const FULFILLMENT_MODES = [
  'Pickup & Delivery',
  'On-Site Visit',
  'Client Drop-Off',
  'Remote / Digital'
];

function formatLastDelivery(isoDate) {
  if (!isoDate) return 'No deliveries recorded yet';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 'Recently delivered';
  return d.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatJoinedSince(isoDate) {
  if (!isoDate) return 'Recently joined';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 'Recently joined';
  return d.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

function calcFeeAndPayout(amountNgn) {
  const gross = Number(amountNgn || 0);
  const fee = Number((gross * PLATFORM_FEE_RATE).toFixed(2));
  const net = Number((gross * SELLER_PAYOUT_RATE).toFixed(2));
  return { gross, fee, net };
}

export default function App() {
  const {
    canPromptNative,
    isInstalled,
    swReady,
    installStatusMsg,
    showInstallGuide,
    setShowInstallGuide,
    triggerInstall,
  } = usePwaInstall();

  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [myPrivateJwk, setMyPrivateJwk] = useState(null);
  const [currency, setCurrency] = useState('NGN');
  const [lang, setLang] = useState('en');
  const [showHomeLangFlag, setShowHomeLangFlag] = useState(true);

  const [activeTab, setActiveTab] = useState('marketplace');
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);

  const isModerator = session?.user?.email?.toLowerCase() === MODERATOR_EMAIL;
  const isSeller = profile?.role === 'seller';
  const canSearchSellers = !isSeller || isModerator;
  const myProjectLabel =
    t(lang, 'myEscrow') && t(lang, 'myEscrow') !== 'myEscrow'
      ? t(lang, 'myEscrow')
      : 'My Project';

  // Marketplace & Buyer Seller-Search + Saved Sellers state
  const [services, setServices] = useState([]);
  const [reviewsByService, setReviewsByService] = useState({});
  const [allReviews, setAllReviews] = useState([]);
  const [reviewedOrderIds, setReviewedOrderIds] = useState(new Set());
  const [savedSellerIds, setSavedSellerIds] = useState(new Set());
  const [onlySavedSellers, setOnlySavedSellers] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('All Services');
  const [selectedCity, setSelectedCity] = useState('All Cities');
  const [onlyGoodRatings, setOnlyGoodRatings] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sellerNameOrLinkQuery, setSellerNameOrLinkQuery] = useState('');
  const [copiedProfileId, setCopiedProfileId] = useState(null);
  const [loadingServices, setLoadingServices] = useState(true);

  // Any-User Profile Modal state (works for sellers, buyers, and reviewers)
  const [inspectedUser, setInspectedUser] = useState(null);

  // Seller Bio editing state in Dashboard
  const [bioDraft, setBioDraft] = useState('');
  const [savingBio, setSavingBio] = useState(false);
  const [bioSavedMsg, setBioSavedMsg] = useState('');

  // Report / Dispute / Moderator Escalation Modal state
  const [reportTarget, setReportTarget] = useState(null);
  const [reportReason, setReportReason] = useState('');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  // Notifications state
  const [notifications, setNotifications] = useState([]);
  const [showNotifPanel, setShowNotifPanel] = useState(false);

  // My Project / Escrow state
  const [myOrders, setMyOrders] = useState([]);
  const [moderatorOrders, setModeratorOrders] = useState([]);
  const [moderationFlags, setModerationFlags] = useState([]);
  const [hireModalService, setHireModalService] = useState(null);
  const [hireCustomPriceNgn, setHireCustomPriceNgn] = useState(null);
  const [projectBrief, setProjectBrief] = useState('');
  const [processingOrder, setProcessingOrder] = useState(false);

  // Proof of Work state
  const [proofOrderId, setProofOrderId] = useState(null);
  const [proofNotes, setProofNotes] = useState('');
  const [proofFile, setProofFile] = useState(null);
  const [uploadingProof, setUploadingProof] = useState(false);

  // Buyer Review state
  const [reviewOrder, setReviewOrder] = useState(null);
  const [ratingScore, setRatingScore] = useState(4.5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Chat & Red Policy Violation state
  const [threads, setThreads] = useState([]);
  const [activeThread, setActiveThread] = useState(null);
  const [decryptedMessages, setDecryptedMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [offerInputNgn, setOfferInputNgn] = useState('');
  const [showOfferBox, setShowOfferBox] = useState(false);
  const [sendingMsg, setSendingMsg] = useState(false);
  const [syncingKey, setSyncingKey] = useState(false);
  const [policyViolation, setPolicyViolation] = useState(null);
  const [refusalNotified, setRefusalNotified] = useState(false);
  const chatBottomRef = useRef(null);

  // Auth & Verification state
  const [authMode, setAuthMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [city, setCity] = useState('Lagos');
  const [role, setRole] = useState('seller');
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Create Service state
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('Laundry & Dry Cleaning');
  const [newFulfillment, setNewFulfillment] = useState('Pickup & Delivery');
  const [newServiceArea, setNewServiceArea] = useState('Citywide');
  const [newDesc, setNewDesc] = useState('');
  const [newPriceNgn, setNewPriceNgn] = useState('');
  const [newDays, setNewDays] = useState(2);
  const [gigImageFile, setGigImageFile] = useState(null);
  const [gigImagePreview, setGigImagePreview] = useState(null);
  const [publishingGig, setPublishingGig] = useState(false);
  const [serviceMsg, setServiceMsg] = useState('');

  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
      setSession(initialSession);
      if (initialSession) {
        setShowHomeLangFlag(false);
        initializeUserSession(initialSession.user.id);
      } else {
        setShowHomeLangFlag(true);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession) {
        setShowHomeLangFlag(false);
        initializeUserSession(nextSession.user.id);
      } else {
        setProfile(null);
        setMyPrivateJwk(null);
        setMyOrders([]);
        setModeratorOrders([]);
        setModerationFlags([]);
        setThreads([]);
        setNotifications([]);
        setReviewedOrderIds(new Set());
        setSavedSellerIds(new Set());
        setOnlySavedSellers(false);
        setShowHomeLangFlag(true);
        setActiveTab('marketplace');
      }
    });

    fetchServices().then((loadedServices) => {
      const params = new URLSearchParams(window.location.search);
      const sellerParam = params.get('seller');
      if (sellerParam && Array.isArray(loadedServices)) {
        const match = loadedServices.find((s) => s.seller_id === sellerParam);
        if (match?.profiles) {
          openUserProfile(match.profiles, match);
        }
      }
    });
    fetchReviews();
    return () => listener.subscription.unsubscribe();
  }, []);

  function navigateTo(tabName) {
    setActiveTab(tabName);
    setNavDrawerOpen(false);
  }

  async function openUserProfile(userObj, serviceObj = null) {
    if (!userObj?.id) return;
    const { data: freshProfile } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userObj.id)
      .maybeSingle();

    setInspectedUser({
      user: freshProfile || userObj,
      service: serviceObj,
    });
  }

  async function initializeUserSession(userId) {
    const prof = await fetchUserProfile(userId);
    if (prof?.role === 'seller') {
      setActiveTab((prev) => (prev === 'marketplace' ? 'dashboard' : prev));
    }
    const privJwk = await ensureUserKeyPair(userId);
    setMyPrivateJwk(privJwk);
    fetchMyEscrowOrders(userId);
    fetchChatThreads(userId);
    fetchNotifications(userId);
    fetchSavedSellers(userId);
  }

  useEffect(() => {
    if (!session?.user?.id) return;
    fetchMyEscrowOrders(session.user.id);
    fetchChatThreads(session.user.id);
    fetchNotifications(session.user.id);
    fetchSavedSellers(session.user.id);
    if (isModerator && activeTab === 'moderator') {
      fetchAllEscrowForModerator();
      fetchModerationFlags();
    }
  }, [session, activeTab, isModerator]);

  useEffect(() => {
    if (!session?.user?.id) return;
    const channel = supabase
      .channel(`notifs-${session.user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${session.user.id}`,
        },
        (payload) => setNotifications((prev) => [payload.new, ...prev])
      )
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [session?.user?.id]);

  useEffect(() => {
    if (!activeThread?.id || !session?.user?.id) return;
    loadAndDecryptMessages(activeThread);

    const channel = supabase
      .channel(`thread-${activeThread.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'encrypted_messages',
          filter: `thread_id=eq.${activeThread.id}`,
        },
        async (payload) => {
          const incoming = payload.new;
          if (!incoming) return;
          const peer =
            activeThread.buyer_id === session.user.id ? activeThread.seller : activeThread.buyer;
          const plain = await decryptChatMessage(
            incoming.ciphertext,
            incoming.iv,
            myPrivateJwk,
            peer?.public_key,
            incoming.fallback_text || ''
          );
          setDecryptedMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, { ...incoming, plaintext: plain }];
          });
          setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'encrypted_messages',
          filter: `thread_id=eq.${activeThread.id}`,
        },
        (payload) => {
          const updated = payload.new;
          if (!updated) return;
          setDecryptedMessages((prev) =>
            prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m))
          );
        }
      )
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [activeThread, myPrivateJwk, session?.user?.id]);

  async function handleSaveSellerBio(e) {
    e.preventDefault();
    if (!session?.user?.id) return;
    setSavingBio(true);
    setBioSavedMsg('');
    const { error } = await supabase
      .from('profiles')
      .update({ bio: bioDraft.trim() })
      .eq('id', session.user.id);
    setSavingBio(false);
    if (!error) {
      await fetchUserProfile(session.user.id);
      setBioSavedMsg('Bio updated.');
    }
  }

  async function handleRotateEncryptionKey() {
    if (!session?.user?.id) return;
    setSyncingKey(true);
    try {
      const freshPriv = await ensureUserKeyPair(session.user.id, true);
      setMyPrivateJwk(freshPriv);
      await fetchChatThreads(session.user.id);
      if (activeThread) {
        await loadAndDecryptMessages(activeThread);
      }
      alert('Encryption key synced for this device.');
    } finally {
      setSyncingKey(false);
    }
  }

  async function fetchSavedSellers(userId) {
    const { data } = await supabase
      .from('saved_sellers')
      .select('seller_id')
      .eq('buyer_id', userId);
    if (data) {
      setSavedSellerIds(new Set(data.map((row) => row.seller_id)));
    }
  }

  async function handleToggleSaveSeller(sellerId) {
    if (!session?.user?.id) {
      navigateTo('auth');
      return;
    }
    const exists = savedSellerIds.has(sellerId);
    if (exists) {
      await supabase
        .from('saved_sellers')
        .delete()
        .eq('buyer_id', session.user.id)
        .eq('seller_id', sellerId);
    } else {
      await supabase.from('saved_sellers').insert({
        buyer_id: session.user.id,
        seller_id: sellerId,
      });
    }
    fetchSavedSellers(session.user.id);
  }

  function getSellerProfileUrl(sellerId) {
    const origin = window.location.origin + window.location.pathname;
    return `${origin}?seller=${sellerId}`;
  }

  function handleCopySellerProfileLink(sellerId) {
    const url = getSellerProfileUrl(sellerId);
    navigator.clipboard?.writeText(url);
    setCopiedProfileId(sellerId);
    setTimeout(() => setCopiedProfileId(null), 2500);
  }

  function handleChatInputChange(val) {
    setChatInput(val);
    setRefusalNotified(false);
    const check = inspectMessagePolicy(val);
    if (check.blocked) {
      setPolicyViolation({
        reason: check.reason,
        matchedSummary: check.matchedSummary,
        draftText: val,
      });
    } else {
      setPolicyViolation(null);
    }
  }

  async function pushNotification(targetUserId, title, body) {
    if (!targetUserId) return;
    await supabase.from('notifications').insert({
      user_id: targetUserId,
      title,
      body,
    });
  }

  async function notifyModeratorFlag({ offenderId, reporterId, reportedUserId, threadId, reason, preview, reportType }) {
    const { data: modProfile } = await supabase
      .from('profiles')
      .select('id')
      .ilike('email', MODERATOR_EMAIL)
      .maybeSingle();

    await supabase.from('moderation_flags').insert({
      offender_id: offenderId,
      reporter_id: reporterId || null,
      reported_user_id: reportedUserId || null,
      thread_id: threadId || null,
      reason,
      attempted_preview: (preview || '').slice(0, 180),
      report_type: reportType || 'POLICY_REFUSAL',
      status: 'OPEN',
    });

    if (modProfile?.id) {
      await pushNotification(
        modProfile.id,
        reportType === 'SELLER_ISSUE'
          ? 'Seller Escalated Issue to Moderator'
          : reportType === 'BUYER_REPORT_SELLER'
          ? 'Buyer Reported Seller'
          : reportType === 'ESCROW_DISPUTE'
          ? 'Project / Escrow Dispute Opened'
          : 'Policy Violation Refusal Alert',
        `${reason}: "${(preview || '').slice(0, 120)}"`
      );
    }
  }

  async function notifyModeratorAboutRefusal(violation, rawText) {
    if (!session?.user?.id) return;
    await notifyModeratorFlag({
      offenderId: session.user.id,
      reporterId: session.user.id,
      reportedUserId: session.user.id,
      threadId: activeThread?.id || null,
      reason: violation.matchedSummary,
      preview: rawText,
      reportType: 'POLICY_REFUSAL',
    });
    setRefusalNotified(true);
  }

  async function handleSubmitReportOrIssue(e) {
    e.preventDefault();
    if (!session?.user?.id || !reportTarget) return;
    setSubmittingReport(true);

    const isSellerIssue = reportTarget.mode === 'SELLER_ISSUE_TO_MOD';
    const isEscrowDispute = reportTarget.mode === 'ESCROW_DISPUTE';

    if (isEscrowDispute && reportTarget.orderId) {
      await supabase
        .from('escrow_orders')
        .update({
          status: 'DISPUTED',
          dispute_reason: `${reportReason}: ${reportDetails}`,
          disputed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', reportTarget.orderId);

      const peerId =
        session.user.id === reportTarget.buyerId ? reportTarget.sellerId : reportTarget.buyerId;
      if (peerId) {
        await pushNotification(
          peerId,
          'Project Dispute Opened',
          `A dispute was opened on "${reportTarget.orderTitle}". Release is paused pending moderator review.`
        );
      }
    }

    await notifyModeratorFlag({
      offenderId: isSellerIssue ? session.user.id : reportTarget.targetUserId,
      reporterId: session.user.id,
      reportedUserId: isSellerIssue ? null : reportTarget.targetUserId,
      threadId: activeThread?.id || null,
      reason: isEscrowDispute
        ? `Project Dispute (${reportTarget.orderTitle}): ${reportReason}`
        : isSellerIssue
        ? `Seller Issue: ${reportReason}`
        : `Buyer Report against ${reportTarget.targetName}: ${reportReason}`,
      preview: reportDetails,
      reportType: isEscrowDispute
        ? 'ESCROW_DISPUTE'
        : isSellerIssue
        ? 'SELLER_ISSUE'
        : 'BUYER_REPORT_SELLER',
    });

    setSubmittingReport(false);
    setReportTarget(null);
    setReportReason('');
    setReportDetails('');
    fetchMyEscrowOrders(session.user.id);
    alert(`Sent to Moderator (${MODERATOR_EMAIL}).`);
  }

  async function fetchNotifications(userId) {
    const { data } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(25);
    if (data) setNotifications(data);
  }

  async function markAllNotificationsRead() {
    if (!session?.user?.id) return;
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', session.user.id)
      .eq('is_read', false);
    fetchNotifications(session.user.id);
  }

  async function fetchUserProfile(userId) {
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).single();
    if (data) {
      setProfile(data);
      setBioDraft(data.bio || '');
      if (data.preferred_language) setLang(data.preferred_language);
      setShowHomeLangFlag(Boolean(data.show_home_lang_flag));
    }
    return data || null;
  }

  async function fetchServices() {
    setLoadingServices(true);
    const { data, error } = await supabase
      .from('services')
      .select(`
        *,
        profiles:seller_id (
          id,
          full_name,
          avatar_url,
          city,
          bio,
          role,
          created_at,
          is_identity_verified,
          public_key,
          last_delivery_at,
          completed_jobs,
          is_flagged,
          warning_count,
          moderation_note
        )
      `)
      .order('created_at', { ascending: false });

    const rows = !error && data ? data : [];
    setServices(rows);
    setLoadingServices(false);
    return rows;
  }

  async function fetchReviews() {
    const { data } = await supabase
      .from('service_reviews')
      .select(`
        *,
        buyer:buyer_id (id, full_name, avatar_url, city, bio, created_at)
      `)
      .order('created_at', { ascending: false });

    if (data) {
      setAllReviews(data);
      const grouped = {};
      const doneOrders = new Set();
      for (const r of data) {
        if (!grouped[r.service_id]) grouped[r.service_id] = [];
        grouped[r.service_id].push(r);
        if (r.order_id) doneOrders.add(r.order_id);
      }
      setReviewsByService(grouped);
      setReviewedOrderIds(doneOrders);
    }
  }

  async function fetchMyEscrowOrders(userId) {
    const { data } = await supabase
      .from('escrow_orders')
      .select(`
        *,
        services (id, title, category),
        buyer:buyer_id (id, full_name, avatar_url, city, bio, created_at),
        seller:seller_id (id, full_name, avatar_url, city, bio, created_at, last_delivery_at)
      `)
      .or(`buyer_id.eq.${userId},seller_id.eq.${userId}`)
      .order('created_at', { ascending: false });

    if (data) setMyOrders(data);
  }

  async function fetchAllEscrowForModerator() {
    if (!isModerator) return;
    const { data } = await supabase
      .from('escrow_orders')
      .select(`
        *,
        services (title, category),
        buyer:buyer_id (full_name, email),
        seller:seller_id (full_name, email)
      `)
      .order('created_at', { ascending: false });

    if (data) setModeratorOrders(data);
  }

  async function fetchModerationFlags() {
    if (!isModerator) return;
    const { data } = await supabase
      .from('moderation_flags')
      .select(`
        *,
        offender:offender_id (id, full_name, email, warning_count, is_flagged),
        reporter:reporter_id (id, full_name, email, role)
      `)
      .order('created_at', { ascending: false });

    if (data) setModerationFlags(data);
  }

  async function handleModeratorActionOnUser(flagRow, actionType) {
    if (!isModerator || !flagRow?.offender?.id) return;
    const targetId = flagRow.offender.id;
    const nextWarnings = (flagRow.offender.warning_count || 0) + 1;

    if (actionType === 'WARN') {
      await supabase
        .from('profiles')
        .update({
          warning_count: nextWarnings,
          moderation_note: `Warning #${nextWarnings}: ${flagRow.reason}.`,
        })
        .eq('id', targetId);

      await supabase
        .from('moderation_flags')
        .update({ status: 'WARNED' })
        .eq('id', flagRow.id);

      await pushNotification(
        targetId,
        'Official Moderator Warning (Crowglo)',
        `Moderator ${MODERATOR_EMAIL} issued Warning #${nextWarnings} regarding: ${flagRow.reason}.`
      );
    } else if (actionType === 'FLAG') {
      await supabase
        .from('profiles')
        .update({
          is_flagged: true,
          warning_count: nextWarnings,
          moderation_note: `Account Flagged by Moderator: ${flagRow.reason}.`,
        })
        .eq('id', targetId);

      await supabase
        .from('moderation_flags')
        .update({ status: 'FLAGGED' })
        .eq('id', flagRow.id);

      await pushNotification(
        targetId,
        'Account Flagged by Moderator',
        `Your Crowglo account has been flagged by ${MODERATOR_EMAIL} following review of: ${flagRow.reason}.`
      );
    }

    fetchModerationFlags();
    fetchServices();
  }

  async function fetchChatThreads(userId) {
    const { data } = await supabase
      .from('chat_threads')
      .select(`
        *,
        services (id, title, price_ngn, cover_image_url),
        buyer:buyer_id (id, full_name, avatar_url, city, bio, created_at, public_key),
        seller:seller_id (id, full_name, avatar_url, city, bio, created_at, last_delivery_at, public_key)
      `)
      .or(`buyer_id.eq.${userId},seller_id.eq.${userId}`)
      .order('created_at', { ascending: false });

    if (data) {
      setThreads(data);
      if (activeThread) {
        const refreshed = data.find((tItem) => tItem.id === activeThread.id);
        if (refreshed) setActiveThread(refreshed);
      }
    }
  }

  async function openNegotiationChat(service) {
    if (!session?.user?.id) {
      navigateTo('auth');
      return;
    }
    if (service.seller_id === session.user.id) {
      alert('You cannot start a buyer negotiation chat on your own service.');
      return;
    }

    const { data: existing } = await supabase
      .from('chat_threads')
      .select(`
        *,
        services (id, title, price_ngn, cover_image_url),
        buyer:buyer_id (id, full_name, avatar_url, city, bio, created_at, public_key),
        seller:seller_id (id, full_name, avatar_url, city, bio, created_at, last_delivery_at, public_key)
      `)
      .eq('service_id', service.id)
      .eq('buyer_id', session.user.id)
      .eq('seller_id', service.seller_id)
      .maybeSingle();

    if (existing) {
      setActiveThread(existing);
      navigateTo('chat');
      return;
    }

    const { data: created, error } = await supabase
      .from('chat_threads')
      .insert({
        service_id: service.id,
        buyer_id: session.user.id,
        seller_id: service.seller_id,
        agreed_price_ngn: service.price_ngn,
      })
      .select(`
        *,
        services (id, title, price_ngn, cover_image_url),
        buyer:buyer_id (id, full_name, avatar_url, city, bio, created_at, public_key),
        seller:seller_id (id, full_name, avatar_url, city, bio, created_at, last_delivery_at, public_key)
      `)
      .single();

    if (!error && created) {
      const senderBuyerName = profile?.full_name || session.user.email || 'A buyer';
      await pushNotification(
        service.seller_id,
        'New Negotiation Message',
        `${senderBuyerName} started a chat on "${service.title}".`
      );
      await fetchChatThreads(session.user.id);
      setActiveThread(created);
      navigateTo('chat');
    }
  }

  async function loadAndDecryptMessages(thread) {
    if (!session?.user?.id || !thread?.id) return;
    const peer = thread.buyer_id === session.user.id ? thread.seller : thread.buyer;

    const { data: rawMsgs } = await supabase
      .from('encrypted_messages')
      .select('*')
      .eq('thread_id', thread.id)
      .order('created_at', { ascending: true });

    if (!rawMsgs) return;

    const decoded = await Promise.all(
      rawMsgs.map(async (m) => ({
        ...m,
        plaintext: await decryptChatMessage(
          m.ciphertext,
          m.iv,
          myPrivateJwk,
          peer?.public_key,
          m.fallback_text || ''
        ),
      }))
    );

    setDecryptedMessages(decoded);
    setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
  }

  async function handleSendEncryptedMessage(e) {
    e.preventDefault();
    if (!session?.user?.id || !activeThread?.id) return;
    if (!chatInput.trim() && !offerInputNgn) return;

    const check = inspectMessagePolicy(chatInput);
    if (check.blocked) {
      setPolicyViolation({
        reason: check.reason,
        matchedSummary: check.matchedSummary,
        draftText: chatInput,
      });
      return;
    }

    const peer = activeThread.buyer_id === session.user.id ? activeThread.seller : activeThread.buyer;

    setSendingMsg(true);
    const senderLabel =
      session.user.id === activeThread.buyer_id
        ? `Buyer (${activeThread.buyer?.full_name || profile?.full_name || 'Buyer'})`
        : activeThread.seller?.full_name || 'Seller';

    const bodyText =
      chatInput.trim() ||
      `${senderLabel} proposed a custom service price of ${formatCurrency(Number(offerInputNgn), currency)}`;

    const { ciphertext, iv } = await encryptChatMessage(
      bodyText,
      myPrivateJwk,
      peer?.public_key
    );

    const { data: insertedMsg, error } = await supabase
      .from('encrypted_messages')
      .insert({
        thread_id: activeThread.id,
        sender_id: session.user.id,
        ciphertext,
        iv,
        fallback_text: bodyText,
        proposed_price_ngn: offerInputNgn ? Number(offerInputNgn) : null,
      })
      .select('*')
      .single();

    if (!error && insertedMsg) {
      setDecryptedMessages((prev) => {
        if (prev.some((item) => item.id === insertedMsg.id)) return prev;
        return [...prev, { ...insertedMsg, plaintext: bodyText }];
      });
      setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
    }

    if (peer?.id) {
      await pushNotification(
        peer.id,
        'New Message Received',
        offerInputNgn
          ? `${senderLabel} proposed ${formatCurrency(Number(offerInputNgn), currency)} in chat.`
          : `${senderLabel} sent a message on Crowglo.`
      );
    }

    setChatInput('');
    setOfferInputNgn('');
    setShowOfferBox(false);
    setPolicyViolation(null);
    setRefusalNotified(false);
    setSendingMsg(false);
  }

  async function handleAcceptPriceOffer(msg) {
    if (!session?.user?.id || !activeThread || !msg.proposed_price_ngn) return;

    await supabase
      .from('encrypted_messages')
      .update({ is_offer_accepted: true })
      .eq('id', msg.id);

    await supabase
      .from('chat_threads')
      .update({ agreed_price_ngn: msg.proposed_price_ngn })
      .eq('id', activeThread.id);

    setDecryptedMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, is_offer_accepted: true } : m))
    );

    const accepterName = activeThread.buyer?.full_name || profile?.full_name || 'Buyer';
    await pushNotification(
      activeThread.seller_id,
      'Price Offer Accepted',
      `Buyer ${accepterName} accepted the price offer of ${formatCurrency(msg.proposed_price_ngn, currency)} on "${activeThread.services?.title}".`
    );

    await fetchChatThreads(session.user.id);
  }

  function handlePhotoSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
    setAuthError('');
  }

  function handleGigImageSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setGigImageFile(file);
    setGigImagePreview(URL.createObjectURL(file));
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);

    try {
      if (authMode === 'signup') {
        if (role === 'seller' && !photoFile) {
          throw new Error('Sellers must upload a clear portrait photo of themselves to verify identity.');
        }

        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
        });
        if (signUpError) throw signUpError;
        const userId = signUpData.user?.id;
        if (!userId) throw new Error('Account creation pending confirmation.');

        let avatarUrl = null;
        let fingerprint = null;

        if (role === 'seller' && photoFile) {
          const verified = await verifyAndUploadSellerPhoto(userId, photoFile);
          avatarUrl = verified.avatarUrl;
          fingerprint = verified.fingerprint;
        }

        const { error: profileError } = await supabase.from('profiles').insert({
          id: userId,
          full_name: fullName,
          email,
          city,
          role,
          avatar_url: avatarUrl,
          photo_sha256: fingerprint,
          is_identity_verified: Boolean(avatarUrl),
          preferred_language: lang,
          show_home_lang_flag: false,
        });

        if (profileError) {
          if (profileError.code === '23505') {
            throw new Error('Duplicate Photo Detected: This image is already linked to another seller.');
          }
          throw profileError;
        }

        setShowHomeLangFlag(false);
        await initializeUserSession(userId);
        navigateTo(role === 'seller' ? 'dashboard' : 'marketplace');
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError) throw signInError;
        setShowHomeLangFlag(false);
      }
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  }

  async function handlePublishService(e) {
    e.preventDefault();
    setServiceMsg('');

    if (!profile?.is_identity_verified) {
      setServiceMsg('Error: Only sellers with a verified portrait photo can publish services.');
      return;
    }
    if (!gigImageFile) {
      setServiceMsg('Error: Please select a 16:9 widescreen cover image for your service.');
      return;
    }

    setPublishingGig(true);
    try {
      const coverImageUrl = await uploadGigImage16x9(profile.id, gigImageFile);

      const { error } = await supabase.from('services').insert({
        seller_id: profile.id,
        title: newTitle,
        category: newCategory,
        fulfillment_mode: newFulfillment,
        service_area: newServiceArea || 'Citywide',
        description: newDesc,
        price_ngn: Number(newPriceNgn),
        delivery_days: Number(newDays),
        city: profile.city,
        cover_image_url: coverImageUrl,
        rating: 5.0,
      });

      if (error) throw error;

      setServiceMsg('Service published live with 16:9 widescreen cover image.');
      setNewTitle('');
      setNewDesc('');
      setNewPriceNgn('');
      setNewServiceArea('Citywide');
      setGigImageFile(null);
      setGigImagePreview(null);
      fetchServices();
    } catch (err) {
      setServiceMsg(`Error: ${err.message}`);
    } finally {
      setPublishingGig(false);
    }
  }

  async function handleCreateEscrowOrder(e) {
    e.preventDefault();
    if (!session?.user?.id) {
      navigateTo('auth');
      return;
    }
    setProcessingOrder(true);

    const finalAmountNgn = hireCustomPriceNgn ?? hireModalService.price_ngn;
    const { gross, fee, net } = calcFeeAndPayout(finalAmountNgn);

    const { error } = await supabase.from('escrow_orders').insert({
      service_id: hireModalService.id,
      buyer_id: session.user.id,
      seller_id: hireModalService.seller_id,
      amount_ngn: gross,
      platform_fee_ngn: fee,
      seller_payout_ngn: net,
      currency_used: currency,
      status: 'FUNDED_IN_ESCROW',
      requirements: projectBrief,
    });

    setProcessingOrder(false);
    if (!error) {
      const buyerDisplay = profile?.full_name || session.user.email || 'Buyer';
      await pushNotification(
        hireModalService.seller_id,
        'New Project Funded (10% Platform Fee Applies)',
        `Buyer ${buyerDisplay} funded ${formatCurrency(gross, currency)} for "${hireModalService.title}". Your net payout after 10% platform fee is ${formatCurrency(net, currency)}.`
      );
      setHireModalService(null);
      setHireCustomPriceNgn(null);
      setProjectBrief('');
      navigateTo('escrow');
      fetchMyEscrowOrders(session.user.id);
    }
  }

  async function handleSubmitProofOfWork(e) {
    e.preventDefault();
    if (!session?.user?.id || !proofOrderId || !proofFile) return;
    setUploadingProof(true);

    try {
      const ext = proofFile.name.split('.').pop();
      const path = `${session.user.id}/${proofOrderId}_${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('proof-of-work')
        .upload(path, proofFile, { upsert: true });
      if (upErr) throw upErr;

      const { data: urlData } = supabase.storage.from('proof-of-work').getPublicUrl(path);
      const deliveredAt = new Date().toISOString();

      const { data: updatedOrder, error: updErr } = await supabase
        .from('escrow_orders')
        .update({
          status: 'DELIVERED',
          proof_image_url: urlData.publicUrl,
          proof_notes: proofNotes,
          delivered_at: deliveredAt,
          updated_at: deliveredAt,
        })
        .eq('id', proofOrderId)
        .select('buyer_id, services(title)')
        .single();

      if (updErr) throw updErr;

      await supabase
        .from('profiles')
        .update({ last_delivery_at: deliveredAt })
        .eq('id', session.user.id);

      if (updatedOrder?.buyer_id) {
        await pushNotification(
          updatedOrder.buyer_id,
          'Proof of Work Submitted',
          `Seller uploaded proof of work for "${updatedOrder.services?.title || 'your project'}".`
        );
      }

      setProofOrderId(null);
      setProofNotes('');
      setProofFile(null);
      fetchMyEscrowOrders(session.user.id);
      fetchServices();
      fetchUserProfile(session.user.id);
    } catch (err) {
      alert(`Proof upload failed: ${err.message}`);
    } finally {
      setUploadingProof(false);
    }
  }

  async function updateEscrowStatus(orderId, nextStatus, fromModerator = false, orderObj = null) {
    const nowIso = new Date().toISOString();
    const { net } = calcFeeAndPayout(orderObj?.amount_ngn);

    const payload = {
      status: nextStatus,
      updated_at: nowIso,
    };
    if (nextStatus === 'RELEASED') {
      payload.seller_payout_ngn = net;
      payload.delivered_at = nowIso;
    } else if (nextStatus === 'DELIVERED') {
      payload.delivered_at = nowIso;
    }

    await supabase.from('escrow_orders').update(payload).eq('id', orderId);

    if (nextStatus === 'RELEASED' && orderObj) {
      await pushNotification(
        orderObj.seller_id,
        'Project Payment Released (90% Net Payout)',
        `Net payout of ${formatCurrency(net, currency)} (after 10% platform fee) has been released${
          fromModerator ? ' by Moderator' : ''
        }.`
      );
    }

    if (fromModerator) {
      fetchAllEscrowForModerator();
    } else if (session?.user?.id) {
      fetchMyEscrowOrders(session.user.id);
    }
    fetchServices();
    if (session?.user?.id) {
      fetchUserProfile(session.user.id);
    }
  }

  async function handleSubmitReview(e) {
    e.preventDefault();
    if (!session?.user?.id || !reviewOrder) return;

    if (reviewedOrderIds.has(reviewOrder.id)) {
      alert('You have already submitted a rating and review for this project.');
      setReviewOrder(null);
      return;
    }

    const clampedRating = Math.min(5.0, Math.max(0.0, Number(ratingScore)));
    const isBad = clampedRating < 3.9;
    setSubmittingReview(true);

    const { error } = await supabase.from('service_reviews').insert({
      order_id: reviewOrder.id,
      service_id: reviewOrder.service_id,
      seller_id: reviewOrder.seller_id,
      buyer_id: session.user.id,
      rating: clampedRating,
      comment: reviewComment.trim(),
    });

    setSubmittingReview(false);
    if (error) {
      if (error.code === '23505') {
        alert('Only one rating and review is allowed per project.');
      } else {
        alert(`Review error: ${error.message}`);
      }
      return;
    }

    const reviewerName = profile?.full_name || session.user.email || 'A buyer';
    await pushNotification(
      reviewOrder.seller_id,
      isBad ? 'Bad Rating (< 3.9) Received' : 'New Buyer Rating Received',
      `${reviewerName} left a ${clampedRating.toFixed(1)}★ rating on "${reviewOrder.services?.title}".`
    );

    if (isBad) {
      await notifyModeratorFlag({
        offenderId: reviewOrder.seller_id,
        reporterId: session.user.id,
        reportedUserId: reviewOrder.seller_id,
        reason: `Bad Rating (${clampedRating.toFixed(1)}★ below 3.9) by ${reviewerName}`,
        preview: reviewComment.trim(),
        reportType: 'BAD_RATING',
      });
    }

    setReviewOrder(null);
    setRatingScore(4.5);
    setReviewComment('');
    fetchServices();
    fetchReviews();
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    setSettingsSavedMsg('');
    if (session?.user?.id) {
      await supabase
        .from('profiles')
        .update({
          preferred_language: lang,
          show_home_lang_flag: showHomeLangFlag,
        })
        .eq('id', session.user.id);
      await fetchUserProfile(session.user.id);
    }
    setSettingsSavedMsg('Language & homepage flag preferences saved.');
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const sellerOrders = myOrders.filter((o) => o.seller_id === session?.user?.id);
  const sellerReleasedNetNgn = sellerOrders
    .filter((o) => o.status === 'RELEASED')
    .reduce((sum, o) => sum + calcFeeAndPayout(o.amount_ngn).net, 0);
  const sellerEscrowPendingNetNgn = sellerOrders
    .filter((o) => o.status === 'FUNDED_IN_ESCROW' || o.status === 'DELIVERED')
    .reduce((sum, o) => sum + calcFeeAndPayout(o.amount_ngn).net, 0);
  const sellerReviews = allReviews.filter((r) => r.seller_id === session?.user?.id);
  const sellerAvgRating =
    sellerReviews.length > 0
      ? (
          sellerReviews.reduce((acc, r) => acc + Number(r.rating || 5), 0) / sellerReviews.length
        ).toFixed(1)
      : Number(profile?.rating || 5.0).toFixed(1);

  const filteredServices = services.filter((srv) => {
    const matchesCat = selectedCategory === 'All Services' || srv.category === selectedCategory;
    const matchesCity = selectedCity === 'All Cities' || srv.city === selectedCity;
    const matchesRating = !onlyGoodRatings || Number(srv.rating || 5) >= 3.9;
    const matchesSaved = !onlySavedSellers || savedSellerIds.has(srv.seller_id);
    const matchesSearch =
      srv.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      srv.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      srv.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (srv.service_area || '').toLowerCase().includes(searchQuery.toLowerCase());

    let matchesSellerQuery = true;
    if (canSearchSellers && sellerNameOrLinkQuery.trim()) {
      const q = sellerNameOrLinkQuery.trim().toLowerCase();
      const sellerName = (srv.profiles?.full_name || '').toLowerCase();
      const sellerId = (srv.seller_id || '').toLowerCase();
      const profileUrl = getSellerProfileUrl(srv.seller_id).toLowerCase();
      matchesSellerQuery =
        sellerName.includes(q) || sellerId.includes(q) || profileUrl.includes(q);
    }

    return (
      matchesCat &&
      matchesCity &&
      matchesRating &&
      matchesSaved &&
      matchesSearch &&
      matchesSellerQuery
    );
  });

  const currentLangObj = LANGUAGES.find((l) => l.code === lang) || LANGUAGES[0];
  const hireBreakdown = calcFeeAndPayout(hireCustomPriceNgn ?? hireModalService?.price_ngn ?? 0);

  const navItems = [
    ...(isSeller
      ? [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }]
      : [{ id: 'marketplace', label: t(lang, 'browseTalent'), icon: Store }]),
    ...(session
      ? [
          { id: 'chat', label: `Chat (${threads.length})`, icon: MessageSquareLock },
          { id: 'escrow', label: `${myProjectLabel} (${myOrders.length})`, icon: BriefcaseBusiness },
        ]
      : []),
    ...(isSeller
      ? [{ id: 'seller-studio', label: t(lang, 'sellerStudio'), icon: Plus }]
      : []),
    ...(session
      ? [{ id: 'settings', label: t(lang, 'settings'), icon: Globe }]
      : []),
    ...(isModerator
      ? [
          {
            id: 'moderator',
            label: `Moderator (${moderationFlags.filter((f) => f.status === 'OPEN').length})`,
            icon: ShieldAlert,
          },
        ]
      : []),
  ];

  return (
    <div className="min-h-dvh bg-stone-50 text-slate-900 font-sans flex flex-col overflow-x-hidden pb-20 md:pb-0">
      {/* Top Navigation */}
      <header
        className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-stone-200 shadow-2xs"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setNavDrawerOpen(true)}
              className="md:hidden p-2 rounded-lg border border-stone-200 bg-stone-50 hover:bg-stone-100 text-slate-800 shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div
              onClick={() => navigateTo(isSeller ? 'dashboard' : 'marketplace')}
              className="flex items-center gap-2 sm:gap-2.5 cursor-pointer min-w-0"
            >
              <div className="w-9 h-9 rounded-lg bg-emerald-900 text-amber-400 flex items-center justify-center font-bold tracking-tight text-sm shrink-0">
                CG
              </div>
              <div className="min-w-0">
                <span className="font-bold text-base sm:text-lg tracking-tight text-slate-900 block leading-none truncate">
                  Crowglo
                </span>
                <span className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-emerald-800 truncate block">
                  Hire verified African skills and specialists
                </span>
              </div>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-1.5 text-sm font-medium text-slate-600">
            {navItems.map((item) => {
              const IconComp = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                    isActive
                      ? 'bg-emerald-900 text-white'
                      : 'text-slate-600 hover:bg-stone-100 hover:text-slate-900'
                  }`}
                >
                  <IconComp className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}

            {isSeller && session && (
              <button
                type="button"
                onClick={() =>
                  setReportTarget({
                    mode: 'SELLER_ISSUE_TO_MOD',
                    targetUserId: session.user.id,
                    targetName: MODERATOR_EMAIL,
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-50 text-amber-950 hover:bg-amber-100 font-semibold text-xs border border-amber-200 ml-1"
              >
                <MessageSquareWarning className="w-3.5 h-3.5" /> Contact Moderator
              </button>
            )}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 relative shrink-0">
            {!isInstalled && (
              <button
                type="button"
                onClick={triggerInstall}
                className="inline-flex items-center gap-1 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold px-2.5 sm:px-3 py-1.5 rounded-lg transition whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>Get App</span>
              </button>
            )}

            <div className="flex items-center gap-1 bg-stone-100 border border-stone-200 rounded-lg px-2 py-1.5">
              <Globe className="w-3.5 h-3.5 text-slate-500 hidden sm:block" />
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>

            {session && (
              <button
                onClick={() => {
                  setShowNotifPanel(!showNotifPanel);
                  if (!showNotifPanel) markAllNotificationsRead();
                }}
                className="relative p-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-slate-700"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-800 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
            )}

            {showNotifPanel && session && (
              <div className="absolute right-0 top-12 w-72 sm:w-80 bg-white border border-stone-200 rounded-xl shadow-lg p-3 z-50">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-stone-100">
                  <span className="text-xs font-bold text-slate-900">Notifications</span>
                  <button
                    onClick={() => setShowNotifPanel(false)}
                    className="text-[11px] text-slate-400 hover:text-slate-700"
                  >
                    Close
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">No notifications yet.</p>
                ) : (
                  <div className="max-h-64 overflow-y-auto space-y-2">
                    {notifications.map((n) => (
                      <div key={n.id} className="p-2.5 rounded-lg bg-stone-50 border border-stone-100">
                        <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                        <p className="text-[11px] text-slate-600 mt-0.5">{n.body}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {session ? (
              <div className="flex items-center gap-1.5 sm:gap-2">
                {profile?.avatar_url && (
                  <button
                    type="button"
                    onClick={() => openUserProfile(profile)}
                    className="rounded-full focus:outline-none"
                    title="View your profile"
                  >
                    <img
                      src={profile.avatar_url}
                      alt={profile.full_name}
                      className="w-8 h-8 rounded-full object-cover border border-stone-300"
                    />
                  </button>
                )}
                <button
                  onClick={() => supabase.auth.signOut()}
                  className="text-xs font-medium text-slate-600 hover:text-red-700 p-1.5"
                  aria-label="Sign out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => navigateTo('auth')}
                className="bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold px-3 sm:px-4 py-2 rounded-lg transition whitespace-nowrap"
              >
                Join / Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Slide-Over Navigation Drawer */}
      {navDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex">
          <aside className="w-72 max-w-[85vw] bg-white h-full p-5 flex flex-col justify-between shadow-2xl border-r border-stone-200">
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-stone-100">
                <div>
                  <span className="font-bold text-base text-slate-900 block">Navigation</span>
                  <span className="text-[11px] text-emerald-800 font-medium">
                    Crowglo • African specialists
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setNavDrawerOpen(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-stone-100"
                  aria-label="Close navigation menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-1">
                {navItems.map((item) => {
                  const IconComp = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateTo(item.id)}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
                        isActive
                          ? 'bg-emerald-900 text-white'
                          : 'text-slate-700 hover:bg-stone-100'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <IconComp className="w-4 h-4" />
                        {item.label}
                      </span>
                      <ChevronRight className="w-4 h-4 opacity-60" />
                    </button>
                  );
                })}
              </div>

              {!isInstalled && (
                <button
                  type="button"
                  onClick={() => {
                    setNavDrawerOpen(false);
                    triggerInstall();
                  }}
                  className="w-full flex items-center justify-center gap-2 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold px-3.5 py-2.5 rounded-xl"
                >
                  <Download className="w-4 h-4" /> Get App
                </button>
              )}
            </div>

            <div className="pt-3 border-t border-stone-100 text-[11px] text-slate-500">
              {session ? (
                <button
                  type="button"
                  onClick={() => {
                    setNavDrawerOpen(false);
                    openUserProfile(profile);
                  }}
                  className="font-semibold text-slate-800 hover:underline block truncate"
                >
                  Signed in as {profile?.full_name || session.user.email}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigateTo('auth')}
                  className="font-semibold text-emerald-900 hover:underline"
                >
                  Sign in or create an account
                </button>
              )}
            </div>
          </aside>
          <div className="flex-1" onClick={() => setNavDrawerOpen(false)} />
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8">
        {profile && (profile.is_flagged || (profile.warning_count || 0) > 0) && (
          <div
            className={`mb-5 rounded-xl p-4 border text-xs flex items-start gap-2.5 ${
              profile.is_flagged
                ? 'bg-red-50 border-red-300 text-red-900'
                : 'bg-amber-50 border-amber-300 text-amber-950'
            }`}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                {profile.is_flagged
                  ? 'Account Flagged by Moderator'
                  : `Account Warning Notice (${profile.warning_count} warning${profile.warning_count > 1 ? 's' : ''})`}
              </p>
              <p className="mt-0.5">
                {profile.moderation_note || 'Please comply with Crowglo project and chat policies.'}
              </p>
            </div>
          </div>
        )}

        {/* SELLER DASHBOARD */}
        {activeTab === 'dashboard' && isSeller && profile && (
          <div className="space-y-6">
            <section className="bg-slate-900 text-white rounded-2xl p-5 sm:p-8 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => openUserProfile(profile)}
                  className="shrink-0 rounded-full focus:outline-none"
                >
                  <img
                    src={profile.avatar_url || 'https://placehold.co/80x80'}
                    alt={profile.full_name}
                    className="w-16 h-16 rounded-full object-cover border-2 border-amber-400"
                  />
                </button>
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-400 mb-1">
                    <LayoutDashboard className="w-3.5 h-3.5" /> Seller Dashboard • Crowglo
                  </div>
                  <button
                    type="button"
                    onClick={() => openUserProfile(profile)}
                    className="text-xl sm:text-2xl font-bold text-left hover:underline block"
                  >
                    {profile.full_name}
                  </button>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {profile.city} • Joined {formatJoinedSince(profile.created_at)} • Last delivery: {formatLastDelivery(profile.last_delivery_at)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => navigateTo('seller-studio')}
                  className="bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold px-4 py-2.5 rounded-lg inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" /> Publish Service
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo('escrow')}
                  className="bg-emerald-800 hover:bg-emerald-700 text-white text-xs font-semibold px-4 py-2.5 rounded-lg"
                >
                  {myProjectLabel} ({sellerOrders.length})
                </button>
              </div>
            </section>

            {/* Earnings, Rating & Account KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                  <span>Available Earnings (90% Net)</span>
                  <Wallet className="w-4 h-4 text-emerald-800" />
                </div>
                <p className="text-xl font-bold text-emerald-900">
                  {formatCurrency(sellerReleasedNetNgn, currency)}
                </p>
                <span className="text-[11px] text-slate-400">After 10% platform fee</span>
              </div>

              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                  <span>In {myProjectLabel} (Pending Release)</span>
                  <Lock className="w-4 h-4 text-amber-700" />
                </div>
                <p className="text-xl font-bold text-slate-900">
                  {formatCurrency(sellerEscrowPendingNetNgn, currency)}
                </p>
                <span className="text-[11px] text-slate-400">Net payout once released</span>
              </div>

              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                  <span>Rating & Reviews</span>
                  <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                </div>
                <p className="text-xl font-bold text-slate-900">
                  {sellerAvgRating} ★ ({sellerReviews.length})
                </p>
                <span className="text-[11px] text-slate-400">Good rating threshold: 3.9+</span>
              </div>

              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                  <span>Account & Verification</span>
                  <UserCheck className="w-4 h-4 text-emerald-800" />
                </div>
                <p className="text-sm font-bold text-slate-900 truncate">{session.user.email}</p>
                <span className="text-[11px] text-emerald-800 font-medium">
                  {profile.is_identity_verified ? 'Portrait Verified' : 'Pending Verification'}
                </span>
              </div>
            </div>

            {/* Bio & Account Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-stone-200 rounded-2xl p-5">
                <h3 className="text-base font-bold text-slate-900 mb-2">Seller Bio & Profile</h3>
                <p className="text-xs text-slate-500 mb-3">
                  Update your bio so buyers see your experience when clicking your name or photo.
                </p>
                {bioSavedMsg && (
                  <div className="mb-3 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">
                    {bioSavedMsg}
                  </div>
                )}
                <form onSubmit={handleSaveSellerBio} className="space-y-3">
                  <textarea
                    rows={4}
                    value={bioDraft}
                    onChange={(e) => setBioDraft(e.target.value)}
                    placeholder="Describe your trade, experience, turnaround time, and equipment..."
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={savingBio}
                    className="bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold px-4 py-2 rounded-lg"
                  >
                    {savingBio ? 'Saving Bio...' : 'Save Bio'}
                  </button>
                </form>
              </div>

              <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
                <h3 className="text-base font-bold text-slate-900">Account & Activity Details</h3>
                <div className="text-xs space-y-2 text-slate-700">
                  <p><strong>Full Name:</strong> {profile.full_name}</p>
                  <p><strong>Account Email:</strong> {session.user.email}</p>
                  <p><strong>City:</strong> {profile.city}</p>
                  <p><strong>Joined Since:</strong> {formatJoinedSince(profile.created_at)}</p>
                  <p><strong>Last Delivery:</strong> {formatLastDelivery(profile.last_delivery_at)}</p>
                  <p><strong>Completed Jobs:</strong> {profile.completed_jobs || 0}</p>
                </div>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => openUserProfile(profile)}
                    className="border border-stone-300 hover:bg-stone-100 text-slate-800 text-xs font-semibold px-3.5 py-2 rounded-lg"
                  >
                    Preview Public Profile Modal
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* BUYER MARKETPLACE / EXPLORE VIEW */}
        {activeTab === 'marketplace' && (
          <>
            {showHomeLangFlag && (
              <div className="mb-4 bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <Flag className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
                  <span>
                    Language Flag: <strong>{currentLangObj.flag} {currentLangObj.name}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-1 sm:pb-0">
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.code}
                      onClick={() => setLang(l.code)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border whitespace-nowrap transition ${
                        lang === l.code
                          ? 'bg-emerald-900 text-white border-emerald-900'
                          : 'bg-stone-50 text-slate-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      {l.flag} {l.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <section className="bg-slate-900 text-white rounded-2xl p-5 sm:p-8 md:p-12 mb-6 sm:mb-8 border border-slate-800">
              <div className="max-w-3xl">
                <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-amber-400 mb-2.5">
                  <ShieldCheck className="w-4 h-4 shrink-0" /> {myProjectLabel} Protection • 10% Seller Commission • Verified Local Work
                </div>
                <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight leading-tight mb-2">
                  Crowglo
                </h1>
                <p className="text-amber-300 font-semibold text-sm sm:text-base md:text-lg mb-3">
                  Hire verified African skills and specialists
                </p>
                <p className="text-slate-300 text-xs sm:text-sm md:text-base mb-5 leading-relaxed">
                  {t(lang, 'heroSubtitle')}
                </p>

                <div className="flex flex-col sm:flex-row gap-2 bg-white p-1.5 rounded-xl mb-3">
                  <div className="flex-1 flex items-center px-3 gap-2">
                    <Search className="w-4 h-4 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search laundry, barbing, plating works, plumbing, bricklaying..."
                      className="w-full py-2 text-sm text-slate-900 placeholder-slate-400 focus:outline-none"
                    />
                  </div>
                  <select
                    value={selectedCity}
                    onChange={(e) => setSelectedCity(e.target.value)}
                    className="px-3 py-2 text-sm text-slate-700 bg-stone-100 rounded-lg focus:outline-none"
                  >
                    <option value="All Cities">All Cities</option>
                    {CITIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                {canSearchSellers && (
                  <div className="flex items-center gap-2 bg-slate-800/90 border border-slate-700 rounded-xl px-3 py-2">
                    <Link2 className="w-4 h-4 text-amber-400 shrink-0" />
                    <input
                      type="text"
                      value={sellerNameOrLinkQuery}
                      onChange={(e) => setSellerNameOrLinkQuery(e.target.value)}
                      placeholder="Buyer search: find specialist by full name or paste profile link..."
                      className="w-full bg-transparent text-xs text-white placeholder-slate-400 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </section>

            {/* Category Pills + Filter Toggles */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-6">
              <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 -mx-3 px-3 sm:mx-0 sm:px-0">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition ${
                      selectedCategory === cat
                        ? 'bg-emerald-900 text-white'
                        : 'bg-white text-slate-600 border border-stone-200 hover:border-slate-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {session && !isSeller && (
                  <button
                    onClick={() => setOnlySavedSellers(!onlySavedSellers)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                      onlySavedSellers
                        ? 'bg-emerald-900 text-white border-emerald-900'
                        : 'bg-white text-slate-700 border-stone-200'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" /> Saved ({savedSellerIds.size})
                  </button>
                )}

                <button
                  onClick={() => setOnlyGoodRatings(!onlyGoodRatings)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                    onlyGoodRatings
                      ? 'bg-amber-400 text-slate-950 border-amber-500'
                      : 'bg-white text-slate-700 border-stone-200'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" /> {t(lang, 'onlyGoodRatings')}
                </button>
              </div>
            </div>

            {loadingServices ? (
              <div className="text-center py-20 text-sm text-slate-500">Loading verified specialists...</div>
            ) : filteredServices.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-xl p-10 text-center">
                <p className="text-slate-700 font-medium mb-2">No services match your filter yet.</p>
                <button
                  onClick={() => navigateTo('auth')}
                  className="bg-emerald-900 text-white text-xs font-semibold px-4 py-2 rounded-lg mt-2"
                >
                  Register as a Verified Seller
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                {filteredServices.map((srv) => {
                  const srvReviews = reviewsByService[srv.id] || [];
                  const displayRating = Number(srv.rating || 5.0).toFixed(1);
                  const isBadRating = Number(displayRating) < 3.9;
                  const isSaved = savedSellerIds.has(srv.seller_id);

                  return (
                    <article
                      key={srv.id}
                      className="bg-white border border-stone-200 rounded-xl overflow-hidden flex flex-col justify-between hover:border-emerald-800/40 transition"
                    >
                      <div>
                        <div className="aspect-video w-full bg-stone-200 overflow-hidden border-b border-stone-100">
                          {srv.cover_image_url ? (
                            <img
                              src={srv.cover_image_url}
                              alt={srv.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                              16:9 Service Preview
                            </div>
                          )}
                        </div>

                        <div className="p-4 sm:p-5">
                          <div className="flex items-center justify-between gap-2 mb-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={srv.profiles?.avatar_url}
                                alt={srv.profiles?.full_name}
                                onClick={() => openUserProfile(srv.profiles, srv)}
                                className="w-9 h-9 rounded-full object-cover border border-stone-200 bg-stone-100 cursor-pointer shrink-0"
                              />
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => openUserProfile(srv.profiles, srv)}
                                  className="flex items-center gap-1.5 text-left group"
                                >
                                  <h3 className="text-xs font-semibold text-slate-900 group-hover:underline truncate">
                                    {srv.profiles?.full_name}
                                  </h3>
                                  {srv.profiles?.is_identity_verified && (
                                    <UserCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                  )}
                                </button>
                                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                                  <span className="inline-flex items-center gap-0.5">
                                    <MapPin className="w-3 h-3" /> {srv.city}
                                  </span>
                                  <span>•</span>
                                  <span
                                    className={`inline-flex items-center gap-0.5 font-semibold ${
                                      isBadRating ? 'text-red-700' : 'text-slate-800'
                                    }`}
                                  >
                                    <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                    {displayRating} ({srvReviews.length})
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {session && session.user.id !== srv.seller_id && !isSeller && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleSaveSeller(srv.seller_id)}
                                    title={isSaved ? 'Remove Saved Seller' : 'Save Seller'}
                                    className={`p-1 rounded ${
                                      isSaved ? 'text-emerald-800 bg-emerald-50' : 'text-slate-400 hover:text-slate-700'
                                    }`}
                                  >
                                    <Bookmark className="w-3.5 h-3.5 fill-current" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setReportTarget({
                                        mode: 'BUYER_REPORT_SELLER',
                                        targetUserId: srv.seller_id,
                                        targetName: srv.profiles?.full_name || 'Seller',
                                      })
                                    }
                                    className="text-[11px] text-red-700 hover:underline font-medium"
                                  >
                                    Report
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 mb-2">
                            <span className="inline-block text-[11px] font-medium text-emerald-900 bg-emerald-50 px-2.5 py-0.5 rounded">
                              {srv.category}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 bg-stone-100 px-2 py-0.5 rounded">
                              <Truck className="w-3 h-3" /> {srv.fulfillment_mode || 'Pickup & Delivery'}
                            </span>
                          </div>

                          <h2 className="text-base font-bold text-slate-900 mb-1.5 leading-snug">
                            {srv.title}
                          </h2>
                          <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed mb-2">
                            {srv.description}
                          </p>
                          <div className="text-[11px] text-slate-400 space-y-0.5">
                            <p className="flex items-center gap-1">
                              <Briefcase className="w-3 h-3 shrink-0" /> Completed jobs: {srv.completed_jobs ?? srv.profiles?.completed_jobs ?? 0} • Area: {srv.service_area || 'Citywide'}
                            </p>
                            <p className="flex items-center gap-1">
                              <Clock className="w-3 h-3 shrink-0" /> Last delivery: {formatLastDelivery(srv.profiles?.last_delivery_at)}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="px-4 sm:px-5 py-3.5 border-t border-stone-100 flex items-center justify-between gap-2 bg-stone-50/50">
                        <div>
                          <span className="text-[11px] text-slate-400 block">Starting rate</span>
                          <span className="text-sm font-bold text-slate-900">
                            {formatCurrency(srv.price_ngn, currency)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => openNegotiationChat(srv)}
                            className="inline-flex items-center gap-1 border border-stone-300 bg-white hover:bg-stone-100 text-slate-800 text-xs font-semibold px-2.5 py-2 rounded-lg transition"
                          >
                            <MessageSquareLock className="w-3.5 h-3.5 text-emerald-800" /> Chat
                          </button>
                          <button
                            onClick={() => {
                              setHireCustomPriceNgn(null);
                              setHireModalService(srv);
                            }}
                            className="inline-flex items-center gap-1 bg-slate-900 hover:bg-emerald-900 text-white text-xs font-semibold px-3 py-2 rounded-lg transition"
                          >
                            Hire <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* CHAT VIEW */}
        {activeTab === 'chat' && session && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6 bg-white border border-stone-200 rounded-2xl overflow-hidden min-h-[520px]">
            <div className="border-b md:border-b-0 md:border-r border-stone-200 bg-stone-50 p-3 sm:p-4">
              <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-900">
                  <MessageSquareLock className="w-4 h-4" /> Conversations
                </div>
                <button
                  type="button"
                  onClick={handleRotateEncryptionKey}
                  disabled={syncingKey}
                  title="Sync / refresh encryption key for this browser"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-1 rounded-md disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${syncingKey ? 'animate-spin' : ''}`} />
                  {syncingKey ? 'Syncing...' : 'Sync Key'}
                </button>
              </div>
              {threads.length === 0 ? (
                <p className="text-xs text-slate-500">No conversations yet.</p>
              ) : (
                <div className="flex md:flex-col gap-2 overflow-x-auto md:overflow-x-visible pb-1 md:pb-0">
                  {threads.map((tItem) => {
                    const peer = tItem.buyer_id === session.user.id ? tItem.seller : tItem.buyer;
                    const selected = activeThread?.id === tItem.id;
                    return (
                      <button
                        key={tItem.id}
                        onClick={() => setActiveThread(tItem)}
                        className={`min-w-[220px] md:min-w-0 md:w-full text-left p-3 rounded-xl border transition shrink-0 ${
                          selected
                            ? 'bg-white border-emerald-800 shadow-sm'
                            : 'bg-white/60 border-stone-200 hover:bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <img
                            src={peer?.avatar_url || 'https://placehold.co/40x40'}
                            alt={peer?.full_name}
                            onClick={(e) => {
                              e.stopPropagation();
                              openUserProfile(peer);
                            }}
                            className="w-9 h-9 rounded-full object-cover border border-stone-200 shrink-0 cursor-pointer"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 truncate">{peer?.full_name}</p>
                            <p className="text-[11px] text-slate-500 truncate">
                              Buyer: {tItem.buyer?.full_name || 'Buyer'}
                            </p>
                            <p className="text-[11px] font-semibold text-emerald-800 mt-0.5">
                              Agreed: {formatCurrency(tItem.agreed_price_ngn || tItem.services?.price_ngn, currency)}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="md:col-span-2 flex flex-col justify-between">
              {!activeThread ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500">
                  <MessageSquareLock className="w-8 h-8 text-emerald-800 mb-2" />
                  <p className="text-sm font-semibold text-slate-800">Select a conversation</p>
                </div>
              ) : (
                <>
                  <div className="p-3 sm:p-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 bg-white">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] text-emerald-800 font-semibold truncate">
                        <Lock className="w-3 h-3 shrink-0" /> Protected Thread •{' '}
                        <button
                          type="button"
                          onClick={() => openUserProfile(activeThread.buyer)}
                          className="underline hover:text-emerald-950"
                        >
                          Buyer: {activeThread.buyer?.full_name}
                        </button>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 truncate">{activeThread.services?.title}</h3>
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={handleRotateEncryptionKey}
                        disabled={syncingKey}
                        className="inline-flex items-center gap-1 border border-stone-300 bg-white hover:bg-stone-100 text-slate-700 text-xs font-semibold px-2.5 py-1.5 rounded-lg"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${syncingKey ? 'animate-spin' : ''}`} />
                        Sync Key
                      </button>

                      {activeThread.buyer_id === session.user.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setReportTarget({
                                mode: 'BUYER_REPORT_SELLER',
                                targetUserId: activeThread.seller_id,
                                targetName: activeThread.seller?.full_name || 'Seller',
                              })
                            }
                            className="border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold px-2.5 py-1.5 rounded-lg"
                          >
                            Report Seller
                          </button>
                          <button
                            onClick={() => {
                              setHireCustomPriceNgn(
                                activeThread.agreed_price_ngn || activeThread.services?.price_ngn
                              );
                              setHireModalService({
                                ...activeThread.services,
                                seller_id: activeThread.seller_id,
                                city: 'Agreed via Chat',
                                profiles: activeThread.seller,
                              });
                            }}
                            className="bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold px-3 py-1.5 rounded-lg"
                          >
                            Start {myProjectLabel}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setReportTarget({
                              mode: 'SELLER_ISSUE_TO_MOD',
                              targetUserId: session.user.id,
                              targetName: MODERATOR_EMAIL,
                            })
                          }
                          className="border border-amber-300 bg-amber-50 text-amber-950 text-xs font-semibold px-2.5 py-1.5 rounded-lg"
                        >
                          Contact Moderator
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 p-3 sm:p-4 overflow-y-auto space-y-3 max-h-[340px] bg-stone-50/40">
                    {decryptedMessages.map((m) => {
                      const mine = m.sender_id === session.user.id;
                      const senderUser =
                        m.sender_id === activeThread.buyer_id
                          ? activeThread.buyer
                          : activeThread.seller;
                      const senderName =
                        m.sender_id === activeThread.buyer_id
                          ? `Buyer (${activeThread.buyer?.full_name || 'Buyer'})`
                          : activeThread.seller?.full_name || 'Seller';

                      return (
                        <div
                          key={m.id}
                          className={`flex flex-col max-w-[88%] sm:max-w-[78%] ${
                            mine ? 'ml-auto items-end' : 'mr-auto items-start'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => openUserProfile(senderUser)}
                            className="text-[10px] font-semibold text-slate-500 hover:underline mb-0.5 px-1 text-left"
                          >
                            {senderName}
                          </button>
                          <div
                            className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed break-words ${
                              mine
                                ? 'bg-emerald-900 text-white'
                                : 'bg-white border border-stone-200 text-slate-800'
                            }`}
                          >
                            <p>{m.plaintext}</p>
                            {m.proposed_price_ngn && (
                              <div
                                className={`mt-2 pt-2 border-t flex items-center justify-between gap-3 ${
                                  mine ? 'border-emerald-700' : 'border-stone-200'
                                }`}
                              >
                                <div>
                                  <span className="text-[10px] uppercase opacity-75 block">Price Proposal</span>
                                  <span className="text-sm font-bold">
                                    {formatCurrency(m.proposed_price_ngn, currency)}
                                  </span>
                                </div>
                                {m.is_offer_accepted ? (
                                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-950">
                                    ✓ Accepted by Buyer {activeThread.buyer?.full_name || ''}
                                  </span>
                                ) : (
                                  !mine && (
                                    <button
                                      type="button"
                                      onClick={() => handleAcceptPriceOffer(m)}
                                      className="bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-bold px-2.5 py-1 rounded"
                                    >
                                      Accept Price
                                    </button>
                                  )
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    <div ref={chatBottomRef} />
                  </div>

                  {policyViolation && (
                    <div className="mx-3 mt-2 p-3 rounded-xl bg-red-600 text-white text-xs space-y-2">
                      <div className="flex items-start gap-2 font-semibold">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{policyViolation.reason}</span>
                      </div>
                      <p className="text-[11px] text-red-100">
                        Sharing WhatsApp numbers, social media handles, or paying outside Crowglo {myProjectLabel} is strictly forbidden. Message sending is blocked.
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        {refusalNotified ? (
                          <span className="text-[11px] font-bold bg-red-800 px-2.5 py-1 rounded">
                            Refusal reported to Moderator ({MODERATOR_EMAIL}). Message remains blocked.
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              notifyModeratorAboutRefusal(policyViolation, policyViolation.draftText)
                            }
                            className="bg-white text-red-700 hover:bg-red-50 font-bold text-[11px] px-3 py-1.5 rounded-lg"
                          >
                            Refuse & Notify Moderator
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <form onSubmit={handleSendEncryptedMessage} className="p-2.5 sm:p-3 border-t border-stone-200 bg-white">
                    {showOfferBox && (
                      <div className="mb-2 flex items-center gap-2 bg-amber-50 border border-amber-200 p-2 rounded-lg">
                        <Handshake className="w-4 h-4 text-amber-800 shrink-0" />
                        <input
                          type="number"
                          min={500}
                          value={offerInputNgn}
                          onChange={(e) => setOfferInputNgn(e.target.value)}
                          placeholder="Propose rate in NGN (₦)..."
                          className="flex-1 bg-white border border-amber-300 rounded px-2.5 py-1 text-xs"
                        />
                      </div>
                    )}
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <button
                        type="button"
                        onClick={() => setShowOfferBox(!showOfferBox)}
                        className="px-2 py-2 rounded-lg border border-stone-300 text-xs font-semibold text-slate-700 hover:bg-stone-100 shrink-0"
                      >
                        ₦ Offer
                      </button>
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => handleChatInputChange(e.target.value)}
                        placeholder="Write a message..."
                        className={`flex-1 min-w-0 rounded-lg px-3 py-2 text-xs focus:outline-none border-2 ${
                          policyViolation
                            ? 'border-red-600 bg-red-50 text-red-900 font-medium'
                            : 'border-stone-300 text-slate-900'
                        }`}
                      />
                      <button
                        type="submit"
                        disabled={sendingMsg || Boolean(policyViolation)}
                        className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1 shrink-0 ${
                          policyViolation
                            ? 'bg-red-600 text-white opacity-60 cursor-not-allowed'
                            : 'bg-emerald-900 hover:bg-emerald-800 text-white'
                        }`}
                      >
                        <Send className="w-3.5 h-3.5" /> {policyViolation ? 'Blocked' : 'Send'}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          </div>
        )}

        {/* SELLER STUDIO */}
        {activeTab === 'seller-studio' && profile && (
          <div className="max-w-2xl mx-auto bg-white border border-stone-200 rounded-2xl p-4 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 mb-6 border-b border-stone-100">
              <div className="flex items-center gap-4">
                <img
                  src={profile.avatar_url}
                  alt={profile.full_name}
                  onClick={() => openUserProfile(profile)}
                  className="w-14 h-14 rounded-full object-cover border border-stone-300 shrink-0 cursor-pointer"
                />
                <div>
                  <button
                    type="button"
                    onClick={() => openUserProfile(profile)}
                    className="text-lg font-bold text-slate-900 hover:underline text-left block"
                  >
                    {profile.full_name}
                  </button>
                  <p className="text-xs text-emerald-800 font-medium flex items-center gap-1">
                    <FileCheck2 className="w-3.5 h-3.5 shrink-0" /> Verified Seller • {profile.city} • {profile.completed_jobs || 0} Completed Jobs
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    10% Platform Commission on Seller Orders • Last delivery: {formatLastDelivery(profile.last_delivery_at)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setReportTarget({
                    mode: 'SELLER_ISSUE_TO_MOD',
                    targetUserId: session.user.id,
                    targetName: MODERATOR_EMAIL,
                  })
                }
                className="bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-semibold px-3 py-2 rounded-lg self-start sm:self-auto"
              >
                Reach Moderator
              </button>
            </div>

            <h3 className="text-base font-bold text-slate-900 mb-4">Publish a New Service</h3>
            {serviceMsg && (
              <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">
                {serviceMsg}
              </div>
            )}

            <form onSubmit={handlePublishService} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Service Cover Image (16:9 Widescreen Required)
                </label>
                <div className="aspect-video w-full rounded-xl border-2 border-dashed border-stone-300 bg-stone-50 overflow-hidden flex flex-col items-center justify-center relative">
                  {gigImagePreview ? (
                    <img src={gigImagePreview} alt="16:9 Preview" className="w-full h-full object-cover" />
                  ) : (
                    <div className="text-center p-4">
                      <ImageIcon className="w-7 h-7 text-slate-400 mx-auto mb-1.5" />
                      <p className="text-xs font-medium text-slate-600">
                        Upload work sample (auto-framed to 16:9)
                      </p>
                    </div>
                  )}
                  <label className="absolute bottom-3 right-3 cursor-pointer bg-slate-900 hover:bg-emerald-900 text-white text-xs font-semibold px-3 py-1.5 rounded-lg">
                    {gigImagePreview ? 'Change 16:9 Image' : 'Select 16:9 Image'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleGigImageSelect}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Service Title</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                  >
                    {CATEGORIES.filter((c) => c !== 'All Services').map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Fulfillment Mode</label>
                  <select
                    value={newFulfillment}
                    onChange={(e) => setNewFulfillment(e.target.value)}
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                  >
                    {FULFILLMENT_MODES.map((fm) => (
                      <option key={fm} value={fm}>{fm}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Base Rate (NGN ₦)</label>
                  <input
                    type="number"
                    required
                    min={1000}
                    value={newPriceNgn}
                    onChange={(e) => setNewPriceNgn(e.target.value)}
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Delivery (Days)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={90}
                    value={newDays}
                    onChange={(e) => setNewDays(e.target.value)}
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Service Area / Landmark</label>
                  <input
                    type="text"
                    value={newServiceArea}
                    onChange={(e) => setNewServiceArea(e.target.value)}
                    placeholder="e.g. Ikeja / Wuse II"
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {newPriceNgn && Number(newPriceNgn) > 0 && (
                <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span>Order Rate: <strong>{formatCurrency(Number(newPriceNgn), currency)}</strong></span>
                  <span className="text-slate-600">
                    10% Platform Fee: <strong>{formatCurrency(calcFeeAndPayout(newPriceNgn).fee, currency)}</strong>
                  </span>
                  <span className="text-emerald-900">
                    Your Net Payout (90%): <strong>{formatCurrency(calcFeeAndPayout(newPriceNgn).net, currency)}</strong>
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Scope of Work</label>
                <textarea
                  rows={4}
                  required
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={publishingGig}
                className="inline-flex items-center gap-2 bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold px-5 py-2.5 rounded-lg disabled:opacity-50"
              >
                <Plus className="w-4 h-4" /> {publishingGig ? 'Publishing...' : 'Publish Service Listing'}
              </button>
            </form>
          </div>
        )}

        {/* MY PROJECT VIEW */}
        {activeTab === 'escrow' && session && (
          <div className="max-w-4xl mx-auto">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-slate-900">{myProjectLabel}</h2>
                <p className="text-xs text-slate-500">
                  Only projects attached to your account are shown here • 10% platform commission deducted from seller order total.
                </p>
              </div>
              {isSeller && (
                <button
                  type="button"
                  onClick={() =>
                    setReportTarget({
                      mode: 'SELLER_ISSUE_TO_MOD',
                      targetUserId: session.user.id,
                      targetName: MODERATOR_EMAIL,
                    })
                  }
                  className="bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-semibold px-3 py-2 rounded-lg"
                >
                  Escalate Project Issue to Moderator
                </button>
              )}
            </div>

            {myOrders.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-xl p-10 text-center text-sm text-slate-500">
                No projects in {myProjectLabel} yet.
              </div>
            ) : (
              <div className="space-y-4">
                {myOrders.map((ord) => {
                  const isBuyer = ord.buyer_id === session.user.id;
                  const isSellerOrder = ord.seller_id === session.user.id;
                  const alreadyReviewed = reviewedOrderIds.has(ord.id);
                  const { gross, fee, net } = calcFeeAndPayout(ord.amount_ngn);

                  return (
                    <div
                      key={ord.id}
                      className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5 space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <span
                              className={`text-xs font-bold uppercase px-2 py-0.5 rounded ${
                                ord.status === 'DISPUTED'
                                  ? 'bg-red-100 text-red-800'
                                  : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {ord.status.replace(/_/g, ' ')}
                            </span>
                            <button
                              type="button"
                              onClick={() => openUserProfile(ord.buyer)}
                              className="text-xs font-semibold text-slate-700 hover:underline"
                            >
                              Buyer: {ord.buyer?.full_name || 'Buyer'}
                            </button>
                            <span className="text-xs text-slate-400">•</span>
                            <button
                              type="button"
                              onClick={() => openUserProfile(ord.seller)}
                              className="text-xs text-slate-500 hover:underline"
                            >
                              Seller: {ord.seller?.full_name || 'Seller'}
                            </button>
                          </div>
                          <h3 className="text-base font-bold text-slate-900">{ord.services?.title}</h3>
                          <p className="text-xs text-slate-600 mt-1">{ord.requirements}</p>
                          <p className="text-[11px] text-slate-500 mt-1.5">
                            Project Total: <strong>{formatCurrency(gross, currency)}</strong> • 10% Platform Fee:{' '}
                            <strong>{formatCurrency(fee, currency)}</strong> • Seller Net (90%):{' '}
                            <strong className="text-emerald-900">{formatCurrency(net, currency)}</strong>
                          </p>
                          {ord.dispute_reason && (
                            <p className="text-xs text-red-700 font-medium mt-1">
                              Dispute Note: {ord.dispute_reason}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-col sm:items-end gap-2 shrink-0">
                          <span className="text-lg font-bold text-slate-900">
                            {formatCurrency(gross, currency)}
                          </span>

                          {isSellerOrder && ord.status === 'FUNDED_IN_ESCROW' && (
                            <button
                              onClick={() => setProofOrderId(ord.id)}
                              className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-emerald-900 text-white text-xs font-semibold px-3.5 py-2 rounded-lg"
                            >
                              <Upload className="w-3.5 h-3.5" /> {t(lang, 'submitProof')}
                            </button>
                          )}

                          {isBuyer && (ord.status === 'FUNDED_IN_ESCROW' || ord.status === 'DELIVERED') && (
                            <button
                              onClick={() => updateEscrowStatus(ord.id, 'RELEASED', false, ord)}
                              className="inline-flex items-center gap-1.5 bg-emerald-900 text-white text-xs font-semibold px-3.5 py-2 rounded-lg"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> {t(lang, 'releaseEscrow')}
                            </button>
                          )}

                          {(ord.status === 'FUNDED_IN_ESCROW' || ord.status === 'DELIVERED') && (
                            <button
                              type="button"
                              onClick={() =>
                                setReportTarget({
                                  mode: 'ESCROW_DISPUTE',
                                  orderId: ord.id,
                                  orderTitle: ord.services?.title || 'Project',
                                  buyerId: ord.buyer_id,
                                  sellerId: ord.seller_id,
                                  targetUserId: isBuyer ? ord.seller_id : ord.buyer_id,
                                  targetName: isBuyer ? ord.seller?.full_name : ord.buyer?.full_name,
                                })
                              }
                              className="border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold px-3 py-1.5 rounded-lg"
                            >
                              Raise Project Dispute
                            </button>
                          )}

                          {isBuyer && ord.status === 'RELEASED' && !alreadyReviewed && (
                            <button
                              onClick={() => setReviewOrder(ord)}
                              className="inline-flex items-center gap-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold px-3.5 py-2 rounded-lg"
                            >
                              <Star className="w-3.5 h-3.5" /> Rate & Review (1x Per Project)
                            </button>
                          )}

                          {isBuyer && ord.status === 'RELEASED' && alreadyReviewed && (
                            <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded">
                              ✓ Reviewed for this project
                            </span>
                          )}
                        </div>
                      </div>

                      {ord.proof_image_url && (
                        <div className="pt-3 border-t border-stone-100 flex flex-col sm:flex-row gap-4 items-start">
                          <img
                            src={ord.proof_image_url}
                            alt="Proof of Work"
                            className="w-36 h-24 object-cover rounded-lg border border-stone-200"
                          />
                          <div>
                            <span className="text-[11px] font-bold uppercase text-emerald-900 block">
                              Submitted Proof of Work • {formatLastDelivery(ord.delivered_at)}
                            </span>
                            <p className="text-xs text-slate-700 mt-1">{ord.proof_notes}</p>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* MODERATOR ESCROW, BAD RATINGS & REPORTS DESK */}
        {activeTab === 'moderator' && isModerator && (
          <div className="max-w-5xl mx-auto space-y-8">
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
              <h2 className="text-lg font-bold text-amber-950 flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-amber-800" /> Moderator Desk
              </h2>
              <p className="text-xs text-amber-900">
                Authorized Moderator: <strong>{MODERATOR_EMAIL}</strong>. Review bad ratings (&lt; 3.9), buyer reports, seller issue escalations, disputes, and release project funds (10% platform fee / 90% seller net).
              </p>
            </div>

            <section>
              <h3 className="text-base font-bold text-slate-900 mb-3">
                Alerts, Disputes, Bad Ratings (&lt; 3.9) & Reports ({moderationFlags.length})
              </h3>
              {moderationFlags.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-xl p-6 text-xs text-slate-500">
                  No flags or reports yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {moderationFlags.map((fl) => (
                    <div
                      key={fl.id}
                      className="bg-white border border-red-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-red-100 text-red-800">
                            {fl.report_type || 'FLAG'} • {fl.status}
                          </span>
                          <span className="text-xs font-bold text-slate-900">
                            Target: {fl.offender?.full_name} ({fl.offender?.email})
                          </span>
                          {fl.reporter && (
                            <span className="text-[11px] text-slate-500">
                              By: {fl.reporter.full_name} ({fl.reporter.role})
                            </span>
                          )}
                          <span className="text-[11px] text-slate-500">
                            Warnings: {fl.offender?.warning_count || 0} • Flagged: {fl.offender?.is_flagged ? 'Yes' : 'No'}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-red-700">{fl.reason}</p>
                        <p className="text-xs text-slate-600">Details: “{fl.attempted_preview}”</p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleModeratorActionOnUser(fl, 'WARN')}
                          className="bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold px-3 py-2 rounded-lg"
                        >
                          Warn User
                        </button>
                        <button
                          onClick={() => handleModeratorActionOnUser(fl, 'FLAG')}
                          className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold px-3 py-2 rounded-lg"
                        >
                          Flag Account
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section>
              <h3 className="text-base font-bold text-slate-900 mb-3">{myProjectLabel} Contracts</h3>
              <div className="space-y-3">
                {moderatorOrders.map((ord) => {
                  const { gross, fee, net } = calcFeeAndPayout(ord.amount_ngn);
                  return (
                    <div
                      key={ord.id}
                      className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="text-xs font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                            {ord.status.replace(/_/g, ' ')}
                          </span>
                          <span className="text-xs text-slate-500">
                            Buyer: {ord.buyer?.full_name} ({ord.buyer?.email}) → Seller: {ord.seller?.full_name} ({ord.seller?.email})
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-slate-900">{ord.services?.title}</h3>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Gross: {formatCurrency(gross, currency)} • 10% Fee: {formatCurrency(fee, currency)} • Seller Net: {formatCurrency(net, currency)}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-base font-bold text-slate-900">
                          {formatCurrency(gross, currency)}
                        </span>
                        {ord.status !== 'RELEASED' && (
                          <button
                            onClick={() => updateEscrowStatus(ord.id, 'RELEASED', true, ord)}
                            className="bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold px-3.5 py-2 rounded-lg"
                          >
                            Release (Net {formatCurrency(net, currency)})
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* SETTINGS VIEW */}
        {activeTab === 'settings' && session && (
          <div className="max-w-lg mx-auto bg-white border border-stone-200 rounded-2xl p-5 sm:p-8">
            <h2 className="text-lg font-bold text-slate-900 mb-1">{t(lang, 'settings')}</h2>
            <p className="text-xs text-slate-500 mb-6">
              Choose from 9 languages and control whether the language flag strip appears on the homepage.
            </p>

            {settingsSavedMsg && (
              <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">
                {settingsSavedMsg}
              </div>
            )}

            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Platform Language (9 Languages)
                </label>
                <select
                  value={lang}
                  onChange={(e) => setLang(e.target.value)}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.flag} {l.name}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-medium text-slate-800 pt-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showHomeLangFlag}
                  onChange={(e) => setShowHomeLangFlag(e.target.checked)}
                  className="rounded border-stone-300 text-emerald-900"
                />
                Show language flag selector on homepage (hidden by default after registration)
              </label>

              <button
                type="submit"
                className="bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold px-4 py-2.5 rounded-lg"
              >
                Save Preferences
              </button>
            </form>
          </div>
        )}

        {/* AUTH & PORTRAIT VERIFICATION */}
        {activeTab === 'auth' && (
          <div className="max-w-md mx-auto bg-white border border-stone-200 rounded-2xl p-5 sm:p-8">
            <div className="flex gap-2 mb-6 bg-stone-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setAuthMode('signin')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md ${
                  authMode === 'signin' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('signup')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md ${
                  authMode === 'signup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                }`}
              >
                Create Account
              </button>
            </div>

            {authError && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {authMode === 'signup' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Account Role</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setRole('seller')}
                        className={`py-2 px-3 rounded-lg border text-xs font-semibold ${
                          role === 'seller'
                            ? 'border-emerald-900 bg-emerald-50 text-emerald-900'
                            : 'border-stone-200 text-slate-600'
                        }`}
                      >
                        Offer Services (Seller)
                      </button>
                      <button
                        type="button"
                        onClick={() => setRole('buyer')}
                        className={`py-2 px-3 rounded-lg border text-xs font-semibold ${
                          role === 'buyer'
                            ? 'border-emerald-900 bg-emerald-50 text-emerald-900'
                            : 'border-stone-200 text-slate-600'
                        }`}
                      >
                        Hire Specialists (Buyer)
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Full Legal Name</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Primary City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  {role === 'seller' && (
                    <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200">
                      <label className="block text-xs font-semibold text-slate-800 mb-1">
                        Seller Identity Verification Portrait (Required)
                      </label>
                      <div className="flex items-center gap-3 mt-2">
                        {photoPreview ? (
                          <img
                            src={photoPreview}
                            alt="Verification preview"
                            className="w-14 h-14 rounded-full object-cover border border-emerald-700"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-full bg-stone-200 flex items-center justify-center text-slate-500">
                            <Camera className="w-5 h-5" />
                          </div>
                        )}
                        <label className="cursor-pointer bg-white border border-stone-300 hover:bg-stone-100 text-xs font-semibold px-3 py-2 rounded-lg">
                          Select Portrait Photo
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={handlePhotoSelect}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold py-2.5 rounded-lg transition disabled:opacity-50"
              >
                {authLoading
                  ? 'Verifying & Saving...'
                  : authMode === 'signup'
                  ? 'Complete Registration'
                  : 'Sign In to Crowglo'}
              </button>
            </form>
          </div>
        )}
      </main>

      {/* ANY-USER PROFILE MODAL */}
      {inspectedUser && (() => {
        const u = inspectedUser.user;
        const userReviews = allReviews.filter((r) => r.seller_id === u.id);
        const goodCount = userReviews.filter((r) => Number(r.rating) >= 3.9).length;
        const badCount = userReviews.filter((r) => Number(r.rating) < 3.9).length;
        const avgRating =
          userReviews.length > 0
            ? (
                userReviews.reduce((acc, r) => acc + Number(r.rating || 5), 0) / userReviews.length
              ).toFixed(1)
            : Number(inspectedUser.service?.rating || u.rating || 5.0).toFixed(1);

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 border border-stone-200 space-y-4 max-h-[90dvh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src={u.avatar_url || 'https://placehold.co/64x64'}
                    alt={u.full_name}
                    className="w-14 h-14 rounded-full object-cover border border-stone-200 shrink-0"
                  />
                  <div>
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                      {u.full_name}
                      {u.is_identity_verified && (
                        <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                      )}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {u.city || 'Africa'} • Rating: <strong>{avgRating} ★</strong>
                    </p>
                    <p className="text-xs text-slate-600 flex items-center gap-1 mt-0.5">
                      <Calendar className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
                      Joined since: <strong>{formatJoinedSince(u.created_at)}</strong>
                    </p>
                    <p className="text-xs text-emerald-800 font-medium mt-0.5">
                      Last delivery: {formatLastDelivery(u.last_delivery_at)}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setInspectedUser(null)}
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {u.bio && (
                <div className="bg-stone-50 border border-stone-100 rounded-xl p-3 text-xs text-slate-700 leading-relaxed">
                  <span className="font-bold text-slate-900 block mb-0.5">Bio</span>
                  {u.bio}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-center bg-stone-50 p-2.5 rounded-xl border border-stone-100 text-xs">
                <div>
                  <span className="text-slate-500 block text-[11px]">Good Ratings (3.9–5.0)</span>
                  <strong className="text-emerald-900">{goodCount}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Below 3.9 Ratings</span>
                  <strong className="text-red-700">{badCount}</strong>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2 text-[11px]">
                <span className="truncate text-slate-600">{getSellerProfileUrl(u.id)}</span>
                <button
                  type="button"
                  onClick={() => handleCopySellerProfileLink(u.id)}
                  className="font-bold text-emerald-900 shrink-0"
                >
                  {copiedProfileId === u.id ? 'Copied!' : 'Copy Link'}
                </button>
              </div>

              <div className="border-t border-stone-100 pt-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Ratings & Reviews ({userReviews.length})
                </h4>
                {userReviews.length === 0 ? (
                  <p className="text-xs text-slate-500">No reviews recorded yet (5.0 ★ default).</p>
                ) : (
                  <div className="space-y-2 max-h-44 overflow-y-auto">
                    {userReviews.map((rev) => (
                      <div key={rev.id} className="p-2.5 rounded-lg bg-stone-50 border border-stone-100">
                        <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                          <button
                            type="button"
                            onClick={() => rev.buyer && openUserProfile(rev.buyer)}
                            className="hover:underline text-left"
                          >
                            {rev.buyer?.full_name || 'Verified Buyer'}
                          </button>
                          <span className={Number(rev.rating) < 3.9 ? 'text-red-700' : 'text-emerald-900'}>
                            {Number(rev.rating).toFixed(1)} ★ {Number(rev.rating) < 3.9 ? '(Bad)' : '(Good)'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1">{rev.comment}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {session && session.user.id !== u.id && !isSeller && (
                <div className="pt-2 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => handleToggleSaveSeller(u.id)}
                    className="text-xs font-bold text-emerald-900 hover:underline"
                  >
                    {savedSellerIds.has(u.id) ? '✓ Saved Seller' : '+ Save Seller'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInspectedUser(null);
                      setReportTarget({
                        mode: 'BUYER_REPORT_SELLER',
                        targetUserId: u.id,
                        targetName: u.full_name || 'User',
                      });
                    }}
                    className="text-xs font-bold text-red-700 hover:underline"
                  >
                    Report to Moderator
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* PWA INSTALL GUIDE & DIAGNOSTICS MODAL */}
      {showInstallGuide && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 border border-stone-200 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                <Smartphone className="w-4 h-4" /> Get Crowglo App
              </div>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {installStatusMsg && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 font-medium">
                {installStatusMsg}
              </div>
            )}

            <p className="text-xs text-slate-600 leading-relaxed">
              {canPromptNative
                ? 'Your browser supports instant installation. Tap Install Now or use your browser menu below.'
                : 'Your browser held back the automatic install popup. Follow the steps below to install Crowglo:'}
            </p>

            <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 text-[11px] text-slate-600 space-y-1">
              <p>
                <strong>Service Worker (/sw.js):</strong>{' '}
                {swReady ? 'Active' : 'Not active yet — ensure /sw.js is deployed on HTTPS with 192x192 & 512x512 icons in /public/icons/'}
              </p>
            </div>

            <div className="bg-stone-50 border border-stone-200 rounded-xl p-3.5 text-xs space-y-2 text-slate-700">
              <p><strong>Android / Chrome / Edge:</strong> Tap browser menu (<strong>⋮</strong>) → <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
              <p><strong>iPhone / iPad (Safari):</strong> Tap <strong>Share</strong> → <strong>Add to Home Screen</strong>.</p>
            </div>

            <div className="flex justify-end gap-2">
              {canPromptNative && (
                <button
                  type="button"
                  onClick={triggerInstall}
                  className="bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold px-4 py-2 rounded-lg"
                >
                  Install Now
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="bg-emerald-900 text-white text-xs font-semibold px-4 py-2 rounded-lg"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BUYER REPORT SELLER / SELLER ISSUE / ESCROW DISPUTE MODAL */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 border border-stone-200">
            <h3 className="text-base font-bold text-slate-900 mb-1">
              {reportTarget.mode === 'ESCROW_DISPUTE'
                ? `Dispute ${myProjectLabel}: ${reportTarget.orderTitle}`
                : reportTarget.mode === 'SELLER_ISSUE_TO_MOD'
                ? 'Escalate Issue to Moderator'
                : `Report Seller: ${reportTarget.targetName}`}
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Sent directly to Moderator ({MODERATOR_EMAIL}).
            </p>
            <form onSubmit={handleSubmitReportOrIssue} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Topic / Reason</label>
                <input
                  type="text"
                  required
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Details</label>
                <textarea
                  rows={3}
                  required
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportTarget(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReport}
                  className="bg-emerald-900 text-white text-xs font-semibold px-4 py-2 rounded-lg"
                >
                  {submittingReport ? 'Sending...' : 'Send to Moderator'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PROJECT / ESCROW CHECKOUT MODAL */}
      {hireModalService && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 border border-stone-200">
            <div className="flex items-center gap-2 text-emerald-900 text-xs font-bold uppercase tracking-wider mb-2">
              <Lock className="w-3.5 h-3.5" /> Protected {myProjectLabel}
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-1">{hireModalService.title}</h3>
            <p className="text-xs text-slate-500 mb-4">
              Buyer: {profile?.full_name || session?.user?.email} • Specialist: {hireModalService.profiles?.full_name}
            </p>

            <form onSubmit={handleCreateEscrowOrder} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Project Brief & Location Details
                </label>
                <textarea
                  required
                  rows={3}
                  value={projectBrief}
                  onChange={(e) => setProjectBrief(e.target.value)}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div className="bg-stone-50 p-3.5 rounded-xl border border-stone-200 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Project Amount ({currency})</span>
                  <span className="text-sm font-bold text-slate-900">
                    {formatCurrency(hireBreakdown.gross, currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Percent className="w-3 h-3" /> Platform Fee (10% of Seller Order)
                  </span>
                  <span>{formatCurrency(hireBreakdown.fee, currency)}</span>
                </div>
                <div className="flex items-center justify-between text-emerald-900 font-semibold pt-1 border-t border-stone-200">
                  <span>Seller Net Payout (90%)</span>
                  <span>{formatCurrency(hireBreakdown.net, currency)}</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setHireModalService(null);
                    setHireCustomPriceNgn(null);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processingOrder}
                  className="bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold px-4 py-2.5 rounded-lg"
                >
                  {processingOrder ? 'Locking Funds...' : `Fund ${myProjectLabel} & Start`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PROOF OF WORK UPLOAD MODAL */}
      {proofOrderId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 border border-stone-200">
            <h3 className="text-base font-bold text-slate-900 mb-1">Submit Proof of Work</h3>
            <p className="text-xs text-slate-500 mb-4">
              Upload visual proof of completed work and notes. This records your time of delivery.
            </p>
            <form onSubmit={handleSubmitProofOfWork} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Proof Image (Required)</label>
                <input
                  type="file"
                  required
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                  className="w-full text-xs border border-stone-300 rounded-lg p-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Delivery Notes</label>
                <textarea
                  rows={3}
                  required
                  value={proofNotes}
                  onChange={(e) => setProofNotes(e.target.value)}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProofOrderId(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploadingProof}
                  className="bg-emerald-900 text-white text-xs font-semibold px-4 py-2 rounded-lg"
                >
                  {uploadingProof ? 'Uploading...' : 'Submit Proof & Mark Delivered'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BUYER REVIEW & RATING MODAL */}
      {reviewOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 border border-stone-200">
            <h3 className="text-base font-bold text-slate-900 mb-1">Leave Rating & Review (Once Per Project)</h3>
            <p className="text-xs text-slate-500 mb-4">
              Good ratings start at <strong>3.9</strong> (up to <strong>5.0</strong>). Ratings below <strong>3.9</strong> count as a bad rating and notify the moderator.
            </p>
            <form onSubmit={handleSubmitReview} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Rating (0.0 – 5.0):{' '}
                  <strong className={Number(ratingScore) < 3.9 ? 'text-red-700' : 'text-emerald-900'}>
                    {Number(ratingScore).toFixed(1)} ★ ({Number(ratingScore) < 3.9 ? 'Bad Rating' : 'Good Rating'})
                  </strong>
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.0"
                  max="5.0"
                  required
                  value={ratingScore}
                  onChange={(e) => setRatingScore(e.target.value)}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Your Review</label>
                <textarea
                  rows={3}
                  required
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewOrder(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="bg-emerald-900 text-white text-xs font-semibold px-4 py-2 rounded-lg"
                >
                  {submittingReview ? 'Submitting...' : 'Submit Review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="bg-white border-t border-stone-200 mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="text-xl font-extrabold tracking-tight text-slate-800">
              Crowglo<span className="text-emerald-600">.</span>
            </span>
            <span className="text-xs text-slate-500">
              Hire verified African skills and specialists • © Crowglo 2026
            </span>
          </div>
          <p className="text-xs text-slate-400 text-center sm:text-right">
            10% Seller {myProjectLabel} Fee • 19 Currencies • 9 Languages • PWA Ready
          </p>
        </div>
      </footer>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-stone-200"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="grid grid-cols-4 h-14 text-[11px] font-semibold">
          {isSeller ? (
            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className={`flex flex-col items-center justify-center gap-0.5 ${
                activeTab === 'dashboard' ? 'text-emerald-900' : 'text-slate-500'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>Dashboard</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigateTo('marketplace')}
              className={`flex flex-col items-center justify-center gap-0.5 ${
                activeTab === 'marketplace' ? 'text-emerald-900' : 'text-slate-500'
              }`}
            >
              <Store className="w-4 h-4" />
              <span>Explore</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => navigateTo(session ? 'chat' : 'auth')}
            className={`flex flex-col items-center justify-center gap-0.5 ${
              activeTab === 'chat' ? 'text-emerald-900' : 'text-slate-500'
            }`}
          >
            <MessageSquareLock className="w-4 h-4" />
            <span>Chat</span>
          </button>

          <button
            type="button"
            onClick={() => navigateTo(session ? 'escrow' : 'auth')}
            className={`flex flex-col items-center justify-center gap-0.5 ${
              activeTab === 'escrow' ? 'text-emerald-900' : 'text-slate-500'
            }`}
          >
            <BriefcaseBusiness className="w-4 h-4" />
            <span>{myProjectLabel}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!session) return navigateTo('auth');
              navigateTo(isSeller ? 'seller-studio' : 'settings');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 ${
              activeTab === 'seller-studio' || activeTab === 'settings'
                ? 'text-emerald-900'
                : 'text-slate-500'
            }`}
          >
            {isSeller ? <Plus className="w-4 h-4" /> : <Globe className="w-4 h-4" />}
            <span>{isSeller ? 'Studio' : 'Settings'}</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
